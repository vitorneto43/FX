import { adminPool } from "./db.js";
import type { Company } from "./companies.js";

/**
 * Lê a chave da Stripe. O nome certo é STRIPE_SECRET_KEY, mas aceita outra
 * variável com "stripe" no nome, e ignora espaços e aspas colados sem querer.
 */
function readKey() {
  const names = Object.keys(process.env).filter(n => /stripe/i.test(n));
  names.sort((a, b) => Number(b === "STRIPE_SECRET_KEY") - Number(a === "STRIPE_SECRET_KEY") || a.localeCompare(b));
  const values = names.map(n => (process.env[n] ?? "").trim().replace(/^["']|["']$/g, "").trim()).filter(Boolean);
  return { key: values.find(v => /^(sk|rk)_(live|test)_\w+$/.test(v)), filled: values.length > 0 };
}
export const stripeEnabled = () => Boolean(readKey().key);
/** Situação da chave, sem mostrar nada dela: ligada, ausente ou de tipo que não cobra (pk_, mk_...). */
export function stripeStatus() {
  const { key, filled } = readKey();
  return key ? "ligada" : filled ? "chave_do_tipo_errado" : "ausente";
}

/** Chamada direta à API da Stripe, sem biblioteca extra. */
export async function stripe(method: "GET" | "POST", path: string, body: Record<string, string> = {}, idempotencyKey?: string) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${readKey().key}`,
      "Stripe-Version": "2024-06-20",
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
    },
    ...(method === "POST" ? { body: new URLSearchParams(body).toString() } : {})
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Stripe", path, data?.error?.type, data?.error?.code, data?.error?.message);
    throw Object.assign(new Error("Não foi possível falar com o sistema de pagamento. Tente de novo em instantes."), { status: 502 });
  }
  return data;
}

function toStatus(s: string) {
  if (s === "active" || s === "trialing") return "active";
  if (s === "past_due" || s === "unpaid" || s === "incomplete") return "past_due";
  return "canceled";
}

/** Busca a situação real da assinatura na Stripe e grava na vidraçaria. */
export async function syncCompany(c: Company): Promise<Company> {
  if (!stripeEnabled()) return c;
  await adminPool.query("UPDATE companies SET billing_checked_at=NOW() WHERE id=$1", [c.id]);

  let subscriptionId = c.stripe_subscription_id;
  let customerId = c.stripe_customer_id;
  if (c.stripe_checkout_id) {
    const s = await stripe("GET", `/checkout/sessions/${encodeURIComponent(c.stripe_checkout_id)}`);
    if (s.client_reference_id === c.id && s.status === "complete" && s.subscription) {
      subscriptionId = String(s.subscription);
      customerId = s.customer ? String(s.customer) : customerId;
    } else if (s.status === "expired") {
      await adminPool.query("UPDATE companies SET stripe_checkout_id=NULL WHERE id=$1 AND stripe_checkout_id=$2", [c.id, c.stripe_checkout_id]);
    }
  }
  if (!subscriptionId) return c;

  const sub = await stripe("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}`);
  if (sub.metadata?.company_id !== c.id) return c;
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  const paidCheckout = subscriptionId !== c.stripe_subscription_id;
  const r = await adminPool.query(
    `UPDATE companies SET
       stripe_subscription_id=$2, stripe_customer_id=$3,
       stripe_checkout_id=CASE WHEN $8 THEN NULL ELSE stripe_checkout_id END,
       plan_id=COALESCE((SELECT id FROM saas_plans WHERE id=$4),plan_id),
       status=CASE WHEN status='blocked' AND NOT $8 THEN status ELSE $5 END,
       period_ends_at=$6, cancel_at_period_end=$7
     WHERE id=$1 RETURNING *`,
    [c.id, subscriptionId, customerId, sub.metadata?.plan_id || null, toStatus(sub.status),
     end ? new Date(end * 1000) : null, Boolean(sub.cancel_at_period_end), paidCheckout]);
  return r.rows[0];
}

/**
 * Substitui o webhook: a cada acesso da vidraçaria, confere na Stripe se há um
 * pagamento aberto que pode ter sido concluído (no máximo 1 vez por minuto) ou
 * se o período pago venceu (no máximo a cada 10 minutos).
 */
export async function refreshIfDue(c: Company): Promise<Company> {
  if (!stripeEnabled()) return c;
  const now = Date.now();
  const since = c.billing_checked_at ? now - new Date(c.billing_checked_at).getTime() : Infinity;
  const checkoutOpen = Boolean(c.stripe_checkout_id) && since > 60_000;
  const expired = Boolean(c.stripe_subscription_id) && since > 600_000 && (c.status === "past_due" ||
    (c.status !== "canceled" && !!c.period_ends_at && new Date(c.period_ends_at).getTime() < now));
  if (!checkoutOpen && !expired) return c;
  return syncCompany(c).catch(e => { console.error(e); return c; });
}

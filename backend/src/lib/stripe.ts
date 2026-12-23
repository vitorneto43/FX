import { createPrivateKey, createPublicKey, hkdfSync, sign } from "node:crypto";
import { adminPool } from "./db.js";
import { SITE_URL, type Company } from "./companies.js";

/**
 * A chave da Stripe fica no projeto do domínio (frontend/api/stripe.js). O servidor
 * manda para lá cada pedido assinado; a chave da assinatura nasce do JWT_SECRET,
 * então não há mais nada para configurar.
 */
const PAYMENT_URL = `${SITE_URL}/api/stripe`;

function signingKey() {
  const seed = Buffer.from(hkdfSync("sha256", process.env.JWT_SECRET!, "fx", "pagamento", 32));
  return createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
}
/** Parte pública da assinatura: pode ser vista por qualquer um, só serve para conferir. */
export const paymentPublicKey = () =>
  createPublicKey(signingKey()).export({ format: "der", type: "spki" }).toString("base64");

async function askSite(order: Record<string, unknown>) {
  const payload = JSON.stringify({ ...order, at: Date.now() });
  return fetch(PAYMENT_URL, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ payload, signature: sign(null, Buffer.from(payload), signingKey()).toString("base64") })
  });
}

let status = { value: "", until: 0 };
/** ligada, ausente, chave_do_tipo_errado, conta_errada ou sem_resposta. */
export async function stripeStatus(): Promise<string> {
  if (status.until > Date.now()) return status.value;
  let value = "sem_resposta";
  try {
    const r = await fetch(PAYMENT_URL, { signal: AbortSignal.timeout(6_000) });
    const d: any = r.ok ? await r.json() : {};
    if (typeof d.pagamento === "string") value = d.pagamento;
  } catch (e) { console.error("Pagamento", e); }
  status = { value, until: Date.now() + (value === "ligada" ? 300_000 : 10_000) };
  return value;
}
export const stripeEnabled = async () => (await stripeStatus()) === "ligada";

let admins = { list: [] as string[], until: 0 };
/** E-mails do dono do FX, aceitos dos dois projetos. */
export async function isPlatformAdmin(email: string) {
  if (admins.until <= Date.now()) {
    let extra = "", ok = false;
    try {
      const r = await askSite({ ask: "platform_admins" });
      if (r.ok) { extra = String(((await r.json()) as any).emails ?? ""); ok = true; }
    } catch (e) { console.error("Administradores", e); }
    const list = `${process.env.PLATFORM_ADMIN_EMAILS ?? ""},${extra}`.toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
    admins = { list, until: Date.now() + (ok ? 60_000 : 10_000) };
  }
  return admins.list.includes(email.toLowerCase());
}

/** Pedido à Stripe, feito pelo projeto do domínio. */
export async function stripe(method: "GET" | "POST", path: string, body: Record<string, string> = {}) {
  let res: Response | undefined, data: any = {};
  try { res = await askSite({ method, path, body }); data = await res.json().catch(() => ({})); }
  catch (e) { console.error("Pagamento", e); }
  if (!res?.ok) {
    console.error("Stripe", path, res?.status, data?.error?.type, data?.error?.code, data?.error?.message ?? data?.message);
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
  if (!(await stripeEnabled())) return c;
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
  if (!c.stripe_checkout_id && !c.stripe_subscription_id) return c;
  const now = Date.now();
  const since = c.billing_checked_at ? now - new Date(c.billing_checked_at).getTime() : Infinity;
  const checkoutOpen = Boolean(c.stripe_checkout_id) && since > 60_000;
  const expired = Boolean(c.stripe_subscription_id) && since > 600_000 && (c.status === "past_due" ||
    (c.status !== "canceled" && !!c.period_ends_at && new Date(c.period_ends_at).getTime() < now));
  if (!checkoutOpen && !expired) return c;
  return syncCompany(c).catch(e => { console.error(e); return c; });
}

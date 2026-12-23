import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { Router } from "express";
import { adminPool } from "../lib/db.js";
import type { Company } from "../lib/companies.js";
import { findCustomers, type Contact } from "../lib/partnerMatch.js";
import { stripe, syncCompany } from "../lib/stripe.js";

/**
 * Programa de parceria da Veiga Softwares. O painel da Veiga pergunta, com assinatura,
 * se as empresas indicadas viraram clientes e pagaram. Só responde sobre as indicadas.
 */
const KEY_URL = "https://www.clientprospect.online/api/parceria?chave";
export const partnersRouter = Router();

let cached: { at: number; key: KeyObject } | null = null;
async function veigaKey() {
  if (cached && Date.now() - cached.at < 600_000) return cached.key;
  const r = await fetch(KEY_URL, { signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new Error("sem a chave pública da Veiga");
  const { key } = (await r.json()) as { key: string };
  cached = { at: Date.now(), key: createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }) };
  return cached.key;
}

type Payment = { ref: string; cents: number; currency: string; paid_at: string; refunded: boolean };
/** Faturas pagas na Stripe. O valor já vem com desconto e troca de plano. */
async function payments(c: Company): Promise<Payment[]> {
  if (!c.stripe_subscription_id) return [];
  const sub = encodeURIComponent(c.stripe_subscription_id), path = `/invoices?subscription=${sub}&status=paid&limit=100`;
  const list = await stripe("GET", `${path}&expand[]=data.charge`).catch(() => stripe("GET", path))
    .catch(() => { throw Object.assign(new Error("a chave da Stripe do FX não tem permissão para ler faturas (Invoices: Read)"), { status: 502 }); });
  return list.data.filter((i: any) => i.amount_paid > 0).map((i: any) => ({
    ref: i.id, cents: i.amount_paid, currency: i.currency, refunded: i.charge?.refunded === true,
    paid_at: new Date((i.status_transitions?.paid_at ?? i.created) * 1000).toISOString()
  }));
}

partnersRouter.post("/", async (req, res) => {
  let contacts: Contact[];
  try {
    const { payload, signature } = req.body ?? {};
    if (typeof payload !== "string" || typeof signature !== "string") throw new Error("pedido incompleto");
    if (!verify(null, Buffer.from(payload), await veigaKey(), Buffer.from(signature, "base64"))) throw new Error("assinatura inválida");
    const order = JSON.parse(payload);
    if (order.para !== "fx" || !(Math.abs(Date.now() - order.at) < 120_000) || !Array.isArray(order.contacts)) throw new Error("pedido vencido ou de outro sistema");
    contacts = order.contacts.slice(0, 300);
  } catch (e: any) {
    console.error("Parceria recusada:", e.message);
    cached = null;
    return res.status(403).json({ message: "Pedido não autorizado." });
  }
  const rows = (await adminPool.query(
    `SELECT c.*,(SELECT string_agg(u.email,' ') FROM users u WHERE u.tenant_id=c.id AND u.role='admin') AS emails FROM companies c`)).rows;
  const found = findCustomers(contacts, rows.map((c: any) => ({
    ref: c.id as string, name: c.name as string, since: c.created_at as Date, emails: String(c.emails ?? "").split(" "), phones: [c.phone ?? ""], doc: c.document as string | null, row: c as Company
  })));
  const matches = [];
  for (const m of found) {
    // Quem acabou de pagar pode ainda não estar gravado: pergunta à Stripe antes.
    const company = m.customer.row.stripe_checkout_id ? await syncCompany(m.customer.row) : m.customer.row;
    matches.push({ id: m.id, by: m.by, self: m.self, customer: { ref: m.customer.ref, name: m.customer.name, since: m.customer.since }, payments: await payments(company) });
  }
  res.json({ matches });
});

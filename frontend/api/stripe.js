import { createPublicKey, verify } from "node:crypto";

/**
 * Pagamento do FX. A chave da Stripe fica neste projeto (o do domínio) e nunca sai daqui:
 * o servidor manda o pedido assinado, esta função confere a assinatura e fala com a Stripe.
 */
const SERVER = "https://fx-kyhj.vercel.app";

/** Só o que o FX usa. Qualquer outra operação é recusada, mesmo assinada. */
const ALLOWED = [
  ["POST", /^\/checkout\/sessions$/],
  ["GET", /^\/checkout\/sessions\/cs_\w+$/],
  ["POST", /^\/checkout\/sessions\/cs_\w+\/expire$/],
  ["GET", /^\/subscriptions\/sub_\w+(\?expand\[\]=latest_invoice)?$/],
  ["POST", /^\/subscriptions\/sub_\w+$/],
  ["GET", /^\/invoices\?subscription=sub_\w+&status=paid&limit=100(&expand\[\]=data\.charge)?$/],
];

function readKey() {
  const names = Object.keys(process.env).filter(n => /stripe/i.test(n))
    .sort((a, b) => Number(b === "STRIPE_SECRET_KEY") - Number(a === "STRIPE_SECRET_KEY") || a.localeCompare(b));
  const values = names.map(n => (process.env[n] ?? "").trim().replace(/^["']|["']$/g, "").trim()).filter(Boolean);
  const key = values.find(v => /^(sk|rk)_(live|test)_\w+$/.test(v));
  if (!key) return { status: values.length ? "chave_do_tipo_errado" : "ausente" };
  // Conta do Search to Sold: o dinheiro do FX cairia no lugar errado.
  if (key.includes("51UoPX25zO")) return { status: "conta_errada" };
  return { key, status: "ligada" };
}

let cached = null;
async function serverKey() {
  if (cached && Date.now() - cached.at < 600_000) return cached.key;
  const r = await fetch(`${SERVER}/api/payment-key`);
  if (!r.ok) throw new Error("servidor sem chave pública");
  const { key } = await r.json();
  cached = { at: Date.now(), key: createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }) };
  return cached.key;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const { key, status } = readKey();
  if (req.method === "GET") return res.status(200).json({ pagamento: status });
  if (req.method !== "POST") return res.status(405).json({ message: "Método não aceito." });

  let order;
  try {
    const { payload, signature } = req.body ?? {};
    if (typeof payload !== "string" || typeof signature !== "string") throw new Error("pedido incompleto");
    if (!verify(null, Buffer.from(payload), await serverKey(), Buffer.from(signature, "base64"))) throw new Error("assinatura inválida");
    order = JSON.parse(payload);
    if (!(Math.abs(Date.now() - order.at) < 120_000)) throw new Error("pedido vencido");
  } catch (e) {
    console.error("Pagamento recusado:", e.message);
    cached = null;
    return res.status(403).json({ message: "Pedido não autorizado." });
  }

  if (order.ask === "platform_admins") return res.status(200).json({ emails: process.env.PLATFORM_ADMIN_EMAILS ?? "" });
  if (!key) return res.status(409).json({ message: "Pagamento desligado.", pagamento: status });
  if (!ALLOWED.some(([m, p]) => m === order.method && p.test(order.path))) return res.status(403).json({ message: "Operação não permitida." });

  const post = order.method === "POST";
  const r = await fetch(`https://api.stripe.com/v1${order.path}`, {
    method: order.method,
    headers: {
      Authorization: `Bearer ${key}`, "Stripe-Version": "2024-06-20",
      ...(post ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(post ? { body: new URLSearchParams(order.body ?? {}).toString() } : {}),
  });
  return res.status(r.status).json(await r.json().catch(() => ({})));
}

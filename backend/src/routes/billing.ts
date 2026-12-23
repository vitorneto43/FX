import { Router, type Request } from "express";
import { adminPool } from "../lib/db.js";
import { publicCompany, usage, type Company } from "../lib/companies.js";
import { stripe, stripeEnabled, syncCompany } from "../lib/stripe.js";
import { authForAccount, requireRole, type AuthRequest } from "../middleware/auth.js";

const PLAN_COLUMNS = "id,name,description,price_cents,max_users,max_projects";
const visiblePlans = async () =>
  (await adminPool.query(`SELECT ${PLAN_COLUMNS} FROM saas_plans WHERE active ORDER BY position,name`)).rows;

/** Planos mostrados na tela de entrada, sem login. */
export const plansRouter = Router();
plansRouter.get("/", async (_req, res) => { res.json(await visiblePlans()); });

export const billingRouter = Router();
billingRouter.use(authForAccount, requireRole("admin"));

function appUrl(req: Request) {
  const allowed = (process.env.CORS_ORIGIN || "").split(",").map(x => x.trim()).filter(Boolean);
  const origin = String(req.headers.origin || "");
  if (origin && allowed.includes(origin)) return origin;
  return (process.env.APP_URL || allowed[0] || origin).replace(/\/$/, "");
}

async function overview(c: Company) {
  const [plans, used] = await Promise.all([visiblePlans(), usage(c.id)]);
  const current = (await adminPool.query(`SELECT ${PLAN_COLUMNS} FROM saas_plans WHERE id=$1`, [c.plan_id])).rows[0];
  return {
    company: publicCompany(c), plan: current, plans, usage: used,
    payments_enabled: stripeEnabled(), has_subscription: Boolean(c.stripe_subscription_id) && c.status !== "canceled"
  };
}

billingRouter.get("/", async (req: AuthRequest, res) => { res.json(await overview(req.company!)); });

billingRouter.put("/company", async (req: AuthRequest, res) => {
  const b = req.body ?? {}, name = String(b.name ?? "").trim();
  if (!name) return res.status(400).json({ message: "O nome da vidraçaria é obrigatório." });
  const r = await adminPool.query("UPDATE companies SET name=$2,document=$3,phone=$4 WHERE id=$1 RETURNING *",
    [req.company!.id, name.slice(0, 160), String(b.document ?? "").trim().slice(0, 30) || null, String(b.phone ?? "").trim().slice(0, 40) || null]);
  res.json(await overview(r.rows[0]));
});

billingRouter.post("/checkout", async (req: AuthRequest, res) => {
  if (!stripeEnabled()) return res.status(409).json({ message: "O pagamento pelo site ainda não está ligado." });
  let c = req.company!;
  const plan = (await adminPool.query("SELECT * FROM saas_plans WHERE id=$1 AND active", [String(req.body?.plan_id ?? "")])).rows[0];
  if (!plan) return res.status(404).json({ message: "Plano não encontrado." });
  if (!plan.price_cents) return res.status(409).json({ message: "Este plano é combinado direto com a gente." });

  // Se a pessoa acabou de pagar em outra aba, não abre uma segunda cobrança.
  if (c.stripe_checkout_id) c = await syncCompany(c);

  const price = {
    currency: "brl", unit_amount: String(plan.price_cents), "recurring][interval": "month"
  };
  if (c.stripe_subscription_id && c.status !== "canceled") {
    if (c.plan_id === plan.id && !c.cancel_at_period_end) return res.status(409).json({ message: "Você já está neste plano." });
    const sub = await stripe("GET", `/subscriptions/${encodeURIComponent(c.stripe_subscription_id)}`);
    const item = sub.items.data[0];
    const body: Record<string, string> = {
      "items[0][id]": item.id, "items[0][price_data][product]": String(item.price.product),
      "metadata[company_id]": c.id, "metadata[plan_id]": plan.id,
      cancel_at_period_end: "false", proration_behavior: "create_prorations", payment_behavior: "error_if_incomplete"
    };
    for (const [k, v] of Object.entries(price)) body[`items[0][price_data][${k}]`] = v;
    await stripe("POST", `/subscriptions/${encodeURIComponent(c.stripe_subscription_id)}`, body);
    return res.json({ changed: true, ...(await overview(await syncCompany(c))) });
  }

  const back = appUrl(req);
  const body: Record<string, string> = {
    mode: "subscription", locale: "pt-BR", client_reference_id: c.id,
    success_url: `${back}/#/my_plan?pago=1`, cancel_url: `${back}/#/my_plan`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][product_data][name]": `FX ${plan.name}`,
    "subscription_data[metadata][company_id]": c.id, "subscription_data[metadata][plan_id]": plan.id
  };
  for (const [k, v] of Object.entries(price)) body[`line_items[0][price_data][${k}]`] = v;
  if (c.stripe_customer_id) body.customer = c.stripe_customer_id;
  else body.customer_email = req.user!.email;
  const s = await stripe("POST", "/checkout/sessions", body);
  // Só uma página de pagamento fica aberta por vez.
  if (c.stripe_checkout_id) await stripe("POST", `/checkout/sessions/${encodeURIComponent(c.stripe_checkout_id)}/expire`).catch(() => {});
  await adminPool.query("UPDATE companies SET stripe_checkout_id=$2 WHERE id=$1", [c.id, s.id]);
  res.json({ url: s.url });
});

/** Chamado na volta do pagamento: pergunta à Stripe se foi pago mesmo. */
billingRouter.post("/sync", async (req: AuthRequest, res) => { res.json(await overview(await syncCompany(req.company!))); });

billingRouter.post("/cancel", async (req: AuthRequest, res) => {
  const c = req.company!;
  if (!stripeEnabled() || !c.stripe_subscription_id || c.status === "canceled") {
    return res.status(409).json({ message: "Não há assinatura para cancelar." });
  }
  await stripe("POST", `/subscriptions/${encodeURIComponent(c.stripe_subscription_id)}`, { cancel_at_period_end: "true" });
  res.json(await overview(await syncCompany(c)));
});

/** Página da Stripe para pagar a fatura que falhou. */
billingRouter.post("/open-invoice", async (req: AuthRequest, res) => {
  const c = req.company!;
  if (!stripeEnabled() || !c.stripe_subscription_id) return res.status(409).json({ message: "Não há fatura em aberto." });
  const sub = await stripe("GET", `/subscriptions/${encodeURIComponent(c.stripe_subscription_id)}?expand[]=latest_invoice`);
  const url = sub.latest_invoice?.status === "open" ? sub.latest_invoice.hosted_invoice_url : null;
  if (!url) return res.status(404).json({ message: "Não há fatura em aberto." });
  res.json({ url });
});

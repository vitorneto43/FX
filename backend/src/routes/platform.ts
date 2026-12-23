import { Router } from "express";
import { adminPool } from "../lib/db.js";
import { stripeEnabled } from "../lib/stripe.js";
import { authForAccount, platformOnly } from "../middleware/auth.js";

/** Painel do dono do FX: vidraçarias, planos e preços. Não mostra dados internos de nenhuma. */
export const platformRouter = Router();
platformRouter.use(authForAccount, platformOnly);

platformRouter.get("/", async (_req, res) => {
  const [companies, plans] = await Promise.all([
    adminPool.query(
      `SELECT c.id,c.name,c.phone,c.plan_id,c.status,c.trial_ends_at,c.period_ends_at,c.created_at,
              (c.stripe_subscription_id IS NOT NULL) AS has_subscription,
              (SELECT u.email FROM users u WHERE u.tenant_id=c.id AND u.role='admin' ORDER BY u.created_at LIMIT 1) AS admin_email,
              (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id=c.id AND u.active) AS users,
              (SELECT COUNT(*)::int FROM works w WHERE w.tenant_id=c.id) AS projects
       FROM companies c ORDER BY c.created_at DESC`),
    adminPool.query("SELECT * FROM saas_plans ORDER BY position,name")
  ]);
  res.json({ companies: companies.rows, plans: plans.rows, payments_enabled: await stripeEnabled() });
});

platformRouter.patch("/companies/:id", async (req, res) => {
  const { plan_id, status, trial_days } = req.body ?? {};
  if (status !== undefined && !["trial", "active", "blocked"].includes(status)) {
    return res.status(400).json({ message: "Situação inválida." });
  }
  const days = trial_days === undefined ? 14 : Math.min(Math.max(Math.trunc(Number(trial_days)) || 0, 1), 365);
  const r = await adminPool.query(
    `UPDATE companies SET plan_id=COALESCE($2,plan_id),status=COALESCE($3,status),
       trial_ends_at=CASE WHEN $3='trial' THEN NOW()+($4||' days')::interval ELSE trial_ends_at END
     WHERE id=$1 RETURNING id`, [req.params.id, plan_id || null, status || null, String(days)]);
  if (!r.rowCount) return res.status(404).json({ message: "Vidraçaria não encontrada." });
  res.json({ ok: true });
});

const limit = (v: unknown) => v === null || v === "" || v === undefined ? null : Math.trunc(Number(v));

platformRouter.put("/plans/:id", async (req, res) => {
  const b = req.body ?? {}, id = String(req.params.id);
  const name = String(b.name ?? "").trim();
  const cents = b.price === null || b.price === "" || b.price === undefined ? null : Math.round(Number(b.price) * 100);
  const users = limit(b.max_users), projects = limit(b.max_projects);
  if (!/^[a-z0-9-]{2,40}$/.test(id) || !name) return res.status(400).json({ message: "Nome do plano inválido." });
  if (cents !== null && !(cents >= 100)) return res.status(400).json({ message: "Preço inválido." });
  if ([users, projects].some(v => v !== null && !(v > 0))) return res.status(400).json({ message: "Limite inválido." });
  const r = await adminPool.query(
    `INSERT INTO saas_plans(id,name,description,price_cents,max_users,max_projects,active,position)
     VALUES($1,$2,$3,$4,$5,$6,$7,(SELECT COALESCE(MAX(position),0)+10 FROM saas_plans))
     ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,price_cents=EXCLUDED.price_cents,
       max_users=EXCLUDED.max_users,max_projects=EXCLUDED.max_projects,active=EXCLUDED.active
     RETURNING *`,
    [id, name.slice(0, 80), String(b.description ?? "").trim() || null, cents, users, projects, b.active !== false]);
  res.json(r.rows[0]);
});

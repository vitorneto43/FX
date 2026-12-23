import { adminPool } from "./db.js";

export const TRIAL_DAYS = 14;
/** Dias de tolerância depois do vencimento, enquanto o pagamento é refeito. */
export const GRACE_DAYS = 5;

export type Company = {
  id: string; name: string; document: string | null; phone: string | null; plan_id: string;
  status: "trial" | "active" | "past_due" | "blocked" | "canceled";
  trial_ends_at: string | null; period_ends_at: string | null; cancel_at_period_end: boolean;
  stripe_customer_id: string | null; stripe_subscription_id: string | null; stripe_checkout_id: string | null;
  billing_checked_at: string | null;
};

/** Pode gravar? Quem não pode continua vendo os próprios dados. */
export function canWrite(c: Company) {
  const day = 86_400_000, now = Date.now();
  if (c.status === "active") return true;
  if (c.status === "trial") return !!c.trial_ends_at && new Date(c.trial_ends_at).getTime() > now;
  if (c.status === "past_due") return !!c.period_ends_at && new Date(c.period_ends_at).getTime() + GRACE_DAYS * day > now;
  if (c.status === "canceled") return !!c.period_ends_at && new Date(c.period_ends_at).getTime() > now;
  return false;
}

export function publicCompany(c: Company) {
  return {
    id: c.id, name: c.name, document: c.document, phone: c.phone, plan_id: c.plan_id, status: c.status,
    trial_ends_at: c.trial_ends_at, period_ends_at: c.period_ends_at,
    cancel_at_period_end: c.cancel_at_period_end, can_write: canWrite(c)
  };
}

export function isPlatformAdmin(email: string) {
  return (process.env.PLATFORM_ADMIN_EMAILS || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean)
    .includes(email.toLowerCase());
}

const OPEN_PROJECT = "flow_stage<>'completed' AND status NOT IN ('finished','cancelled')";

export async function usage(companyId: string) {
  const r = await adminPool.query(
    `SELECT (SELECT COUNT(*)::int FROM users WHERE tenant_id=$1 AND active) AS users,
            (SELECT COUNT(*)::int FROM works WHERE tenant_id=$1 AND ${OPEN_PROJECT}) AS projects`, [companyId]);
  return r.rows[0] as { users: number; projects: number };
}

/** Mensagem quando o plano não comporta mais um, ou null se cabe. */
export async function limitReached(companyId: string, kind: "users" | "projects") {
  const p = (await adminPool.query(
    "SELECT p.name,p.max_users,p.max_projects FROM companies c JOIN saas_plans p ON p.id=c.plan_id WHERE c.id=$1", [companyId])).rows[0];
  const max = kind === "users" ? p?.max_users : p?.max_projects;
  if (max == null || (await usage(companyId))[kind] < max) return null;
  return kind === "users"
    ? `O plano ${p.name} permite ${max} usuários ativos. Mude de plano ou desative alguém.`
    : `O plano ${p.name} permite ${max} projetos em aberto. Finalize um projeto ou mude de plano.`;
}

/** Endereços oficiais do FX, aceitos além dos que estiverem em CORS_ORIGIN. */
export const SITE_URL = "https://www.fxvidracarias.com";
export function allowedOrigins() {
  const extra = (process.env.CORS_ORIGIN || "").split(",").map(x => x.trim()).filter(Boolean);
  return { list: [SITE_URL, "https://fxvidracarias.com", ...extra], open: !extra.length };
}

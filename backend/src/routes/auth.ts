import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { adminPool } from "../lib/db.js";
import { publicCompany, TRIAL_DAYS, type Company } from "../lib/companies.js";
import { isPlatformAdmin } from "../lib/stripe.js";
import { authForAccount, type AuthRequest, type AuthUser } from "../middleware/auth.js";

export const authRouter = Router();

async function session(user: AuthUser, company: Company, expiresIn: "12h" | "30d" = "12h") {
  const payload = { id: user.id, name: user.name, email: user.email, role: user.role };
  return {
    token: jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn }),
    user: { ...payload, company: publicCompany(company), platform_admin: await isPlatformAdmin(user.email) }
  };
}

/** Cadastro público: cria uma vidraçaria nova e a primeira pessoa dela, como administradora. */
authRouter.post("/register", async (req: Request, res) => {
  const b = req.body ?? {};
  const name = String(b.name ?? "").trim(), email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? ""), companyName = String(b.company_name ?? "").trim();
  if (!companyName || !name || !email || password.length < 8) {
    return res.status(400).json({ message: "Nome da vidraçaria, seu nome, e-mail e senha com no mínimo 8 caracteres são obrigatórios." });
  }
  if (companyName.length > 160 || name.length > 120 || email.length > 180 || String(b.phone ?? "").length > 40) {
    return res.status(400).json({ message: "Algum campo está longo demais." });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const client = await adminPool.connect();
  try {
    await client.query("BEGIN");
    const company = (await client.query(
      `INSERT INTO companies(name,phone,plan_id,status,trial_ends_at)
       VALUES($1,$2,'pro','trial',NOW()+($3||' days')::interval) RETURNING *`,
      [companyName, String(b.phone ?? "").trim() || null, String(TRIAL_DAYS)])).rows[0];
    const user = (await client.query(
      `INSERT INTO users(tenant_id,name,email,password_hash,role)
       VALUES($1,$2,$3,$4,'admin') RETURNING id,name,email,role`,
      [company.id, name, email, passwordHash])).rows[0];
    if ((await client.query("SELECT to_regclass('operational_indicator_settings_v14') t")).rows[0].t) {
      await client.query("INSERT INTO operational_indicator_settings_v14(id,tenant_id) VALUES(1,$1)", [company.id]);
    }
    await client.query("COMMIT");
    return res.status(201).json(await session(user, company));
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error?.code === "23505") {
      return res.status(409).json({ message: "E-mail já cadastrado. Entre com a sua senha." });
    }
    throw error;
  } finally {
    client.release();
  }
});

authRouter.post("/login", async (req: Request, res) => {
  const { email, password, app } = req.body ?? {};
  const user = (await adminPool.query(
    "SELECT id,name,email,role,password_hash,active,tenant_id FROM users WHERE email=LOWER($1)",
    [String(email ?? "").trim()])).rows[0];

  if (!user || !user.active || !(await bcrypt.compare(String(password ?? ""), user.password_hash))) {
    return res.status(401).json({ message: "E-mail ou senha inválidos." });
  }
  const company = (await adminPool.query("SELECT * FROM companies WHERE id=$1", [user.tenant_id])).rows[0];
  // O conector do ANT fica ligado por mais tempo. O acesso é conferido no banco a cada pedido.
  return res.json(await session(user, company, app === "ant" ? "30d" : "12h"));
});

authRouter.get("/me", authForAccount, async (req: AuthRequest, res) => {
  res.json({ user: { ...req.user!, company: publicCompany(req.company!), platform_admin: await isPlatformAdmin(req.user!.email) } });
});

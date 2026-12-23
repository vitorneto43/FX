import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../lib/db.js";
import { limitReached } from "../lib/companies.js";
import { authRequired, requireRole, type AuthRequest } from "../middleware/auth.js";

export const usersRouter = Router();
usersRouter.use(authRequired, requireRole("admin"));

const ROLES = ["admin", "manager", "operator"];

usersRouter.get("/", async (_req, res) => {
  const result = await pool.query("SELECT id,name,email,role,active,created_at FROM users ORDER BY name");
  res.json(result.rows);
});

usersRouter.post("/", async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const name = String(b.name ?? "").trim(), email = String(b.email ?? "").trim().toLowerCase(), password = String(b.password ?? "");
  if (!name || !email || password.length < 8 || !ROLES.includes(b.role)) {
    return res.status(400).json({ message: "Nome, e-mail, papel e senha com no mínimo 8 caracteres são obrigatórios." });
  }
  const limit = await limitReached(req.company!.id, "users");
  if (limit) return res.status(402).json({ message: limit });
  try {
    const r = await pool.query(
      "INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id,name,email,role,active",
      [name, email, await bcrypt.hash(password, 12), b.role]);
    res.status(201).json(r.rows[0]);
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ message: "Este e-mail já tem conta no FX." });
    throw e;
  }
});

usersRouter.patch("/:id", async (req: AuthRequest, res) => {
  const { role, active, password } = req.body ?? {};
  if (!ROLES.includes(role) || typeof active !== "boolean") {
    return res.status(400).json({ message: "Papel ou situação inválida." });
  }
  if (password !== undefined && String(password).length < 8) {
    return res.status(400).json({ message: "A senha precisa ter no mínimo 8 caracteres." });
  }
  const current = (await pool.query("SELECT role,active FROM users WHERE id=$1", [req.params.id])).rows[0];
  if (!current) return res.status(404).json({ message: "Usuário não encontrado." });

  if (current.role === "admin" && current.active && (role !== "admin" || !active)) {
    const others = await pool.query("SELECT 1 FROM users WHERE role='admin' AND active AND id<>$1 LIMIT 1", [req.params.id]);
    if (!others.rowCount) return res.status(409).json({ message: "A vidraçaria precisa ter pelo menos um administrador ativo." });
  }
  if (active && !current.active) {
    const limit = await limitReached(req.company!.id, "users");
    if (limit) return res.status(402).json({ message: limit });
  }
  const result = await pool.query(
    `UPDATE users SET role=$1,active=$2,password_hash=COALESCE($3,password_hash)
     WHERE id=$4 RETURNING id,name,email,role,active`,
    [role, active, password === undefined ? null : await bcrypt.hash(String(password), 12), req.params.id]);
  res.json(result.rows[0]);
});

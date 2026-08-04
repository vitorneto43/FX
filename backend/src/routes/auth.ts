import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (!name || !email || !password || String(password).length < 8) {
    return res.status(400).json({ message: "Nome, e-mail e senha com no mínimo 8 caracteres são obrigatórios." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const countResult = await client.query("SELECT COUNT(*)::int AS total FROM users");
    const role = countResult.rows[0].total === 0 ? "admin" : "operator";
    const passwordHash = await bcrypt.hash(String(password), 12);

    const result = await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, LOWER($2), $3, $4)
       RETURNING id, name, email, role`,
      [String(name).trim(), String(email).trim(), passwordHash, role]
    );
    await client.query("COMMIT");

    const user = result.rows[0];
    const token = jwt.sign(user, process.env.JWT_SECRET!, { expiresIn: "12h" });
    return res.status(201).json({ token, user });
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error?.code === "23505") {
      return res.status(409).json({ message: "E-mail já cadastrado." });
    }
    console.error(error);
    return res.status(500).json({ message: "Erro ao criar usuário." });
  } finally {
    client.release();
  }
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  const result = await pool.query(
    `SELECT id, name, email, role, password_hash, active
     FROM users WHERE email = LOWER($1)`,
    [String(email ?? "").trim()]
  );
  const user = result.rows[0];

  if (!user || !user.active || !(await bcrypt.compare(String(password ?? ""), user.password_hash))) {
    return res.status(401).json({ message: "E-mail ou senha inválidos." });
  }

  const payload = { id: user.id, name: user.name, email: user.email, role: user.role };
  const token = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: "12h" });
  return res.json({ token, user: payload });
});

authRouter.get("/me", authRequired, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

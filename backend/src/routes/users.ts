import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, requireRole } from "../middleware/auth.js";

export const usersRouter = Router();
usersRouter.use(authRequired, requireRole("admin"));

usersRouter.get("/", async (_req, res) => {
  const result = await pool.query("SELECT id,name,email,role,active,created_at FROM users ORDER BY name");
  res.json(result.rows);
});

usersRouter.patch("/:id", async (req, res) => {
  const { role, active } = req.body ?? {};
  if (!["admin","manager","operator"].includes(role) || typeof active !== "boolean") {
    return res.status(400).json({ message: "Papel ou situação inválida." });
  }
  const result = await pool.query(
    "UPDATE users SET role=$1, active=$2 WHERE id=$3 RETURNING id,name,email,role,active",
    [role, active, req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ message: "Usuário não encontrado." });
  res.json(result.rows[0]);
});

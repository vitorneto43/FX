import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, requireRole } from "../middleware/auth.js";

export const clientsRouter = Router();
clientsRouter.use(authRequired);

clientsRouter.get("/", async (_req, res) => {
  const result = await pool.query("SELECT * FROM clients ORDER BY name");
  res.json(result.rows);
});

clientsRouter.post("/", async (req, res) => {
  const { name, document, phone, email, address, notes } = req.body ?? {};
  if (!name) return res.status(400).json({ message: "Nome é obrigatório." });
  const result = await pool.query(
    `INSERT INTO clients (name, document, phone, email, address, notes)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [name, document || null, phone || null, email || null, address || null, notes || null]
  );
  res.status(201).json(result.rows[0]);
});

clientsRouter.put("/:id", async (req, res) => {
  const { name, document, phone, email, address, notes } = req.body ?? {};
  const result = await pool.query(
    `UPDATE clients SET name=$1, document=$2, phone=$3, email=$4, address=$5, notes=$6
     WHERE id=$7 RETURNING *`,
    [name, document || null, phone || null, email || null, address || null, notes || null, req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ message: "Cliente não encontrado." });
  res.json(result.rows[0]);
});

clientsRouter.delete("/:id", requireRole("admin", "manager"), async (req, res) => {
  const result = await pool.query("DELETE FROM clients WHERE id=$1 RETURNING id", [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ message: "Cliente não encontrado." });
  res.status(204).end();
});

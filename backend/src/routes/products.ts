import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, requireRole } from "../middleware/auth.js";

export const productsRouter = Router();
productsRouter.use(authRequired);

productsRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT *, (quantity <= minimum_stock) AS low_stock,
      (quantity * average_cost)::numeric(14,2) AS stock_value
     FROM products WHERE active=TRUE ORDER BY name`
  );
  res.json(result.rows);
});

productsRouter.post("/", async (req, res) => {
  const { sku, name, unit, minimum_stock = 0 } = req.body ?? {};
  if (!name || !unit) return res.status(400).json({ message: "Nome e unidade são obrigatórios." });
  try {
    const result = await pool.query(
      `INSERT INTO products (sku, name, unit, minimum_stock)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [sku || null, name, unit, Number(minimum_stock)]
    );
    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    if (error?.code === "23505") return res.status(409).json({ message: "SKU já cadastrado." });
    throw error;
  }
});

productsRouter.put("/:id", async (req, res) => {
  const { sku, name, unit, minimum_stock } = req.body ?? {};
  const result = await pool.query(
    `UPDATE products SET sku=$1, name=$2, unit=$3, minimum_stock=$4
     WHERE id=$5 AND active=TRUE RETURNING *`,
    [sku || null, name, unit, Number(minimum_stock), req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ message: "Produto não encontrado." });
  res.json(result.rows[0]);
});

productsRouter.delete("/:id", requireRole("admin", "manager"), async (req, res) => {
  const result = await pool.query(
    "UPDATE products SET active=FALSE WHERE id=$1 AND active=TRUE RETURNING id",
    [req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ message: "Produto não encontrado." });
  res.status(204).end();
});

import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const stockRouter = Router();
stockRouter.use(authRequired);

stockRouter.get("/movements", async (_req, res) => {
  const result = await pool.query(
    `SELECT sm.*, p.name AS product_name, p.unit, w.name AS work_name, u.name AS user_name
     FROM stock_movements sm
     JOIN products p ON p.id=sm.product_id
     LEFT JOIN works w ON w.id=sm.work_id
     LEFT JOIN users u ON u.id=sm.created_by
     ORDER BY sm.created_at DESC LIMIT 500`
  );
  res.json(result.rows);
});

stockRouter.post("/movements", async (req: AuthRequest, res) => {
  const { product_id, type, quantity, unit_cost = 0, note } = req.body ?? {};
  const qty = Number(quantity);
  if (!product_id || !["entry","exit","adjustment_in","adjustment_out","return"].includes(type) || qty <= 0) {
    return res.status(400).json({ message: "Produto, tipo e quantidade válida são obrigatórios." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const productResult = await client.query(
      "SELECT * FROM products WHERE id=$1 AND active=TRUE FOR UPDATE",
      [product_id]
    );
    if (!productResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Produto não encontrado." });
    }

    const product = productResult.rows[0];
    const isIn = ["entry", "adjustment_in", "return"].includes(type);
    const oldQty = Number(product.quantity);
    const oldAvg = Number(product.average_cost);
    let newQty = isIn ? oldQty + qty : oldQty - qty;

    if (newQty < 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "Estoque insuficiente." });
    }

    let newAvg = oldAvg;
    if (isIn && Number(unit_cost) > 0 && newQty > 0) {
      newAvg = ((oldQty * oldAvg) + (qty * Number(unit_cost))) / newQty;
    }

    await client.query(
      "UPDATE products SET quantity=$1, average_cost=$2 WHERE id=$3",
      [newQty, newAvg, product_id]
    );

    const movement = await client.query(
      `INSERT INTO stock_movements
       (product_id, type, quantity, unit_cost, note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [product_id, type, qty, Number(unit_cost), note || null, req.user!.id]
    );

    await client.query("COMMIT");
    res.status(201).json(movement.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    res.status(500).json({ message: "Erro ao registrar movimentação." });
  } finally {
    client.release();
  }
});

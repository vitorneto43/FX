import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const purchasesRouter = Router();
purchasesRouter.use(authRequired);

purchasesRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT p.*, s.name AS supplier_name,
      COALESCE(SUM(pi.quantity*pi.unit_cost),0)::numeric(14,2) AS total
     FROM purchases p
     LEFT JOIN suppliers s ON s.id=p.supplier_id
     LEFT JOIN purchase_items pi ON pi.purchase_id=p.id
     GROUP BY p.id, s.name
     ORDER BY p.purchase_date DESC, p.created_at DESC`
  );
  res.json(result.rows);
});

purchasesRouter.get("/:id", async (req, res) => {
  const purchase = await pool.query(
    `SELECT p.*, s.name AS supplier_name
     FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id
     WHERE p.id=$1`,
    [req.params.id]
  );
  if (!purchase.rowCount) return res.status(404).json({ message: "Compra não encontrada." });

  const items = await pool.query(
    `SELECT pi.*, pr.name AS product_name, pr.unit
     FROM purchase_items pi JOIN products pr ON pr.id=pi.product_id
     WHERE pi.purchase_id=$1 ORDER BY pr.name`,
    [req.params.id]
  );
  res.json({ ...purchase.rows[0], items: items.rows });
});

purchasesRouter.post("/", async (req: AuthRequest, res) => {
  const { supplier_id, invoice_number, purchase_date, notes, items } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "A compra precisa ter pelo menos um item." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const purchase = await client.query(
      `INSERT INTO purchases (supplier_id, invoice_number, purchase_date, notes, created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [supplier_id || null, invoice_number || null, purchase_date || new Date().toISOString().slice(0,10), notes || null, req.user!.id]
    );

    for (const item of items) {
      const quantity = Number(item.quantity);
      const unitCost = Number(item.unit_cost);
      if (!item.product_id || quantity <= 0 || unitCost < 0) throw new Error("Item inválido.");
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost)
         VALUES ($1,$2,$3,$4)`,
        [purchase.rows[0].id, item.product_id, quantity, unitCost]
      );
    }

    await client.query("COMMIT");
    res.status(201).json(purchase.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    res.status(400).json({ message: "Não foi possível criar a compra." });
  } finally {
    client.release();
  }
});

purchasesRouter.post("/:id/post", async (req: AuthRequest, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const purchaseResult = await client.query(
      "SELECT * FROM purchases WHERE id=$1 FOR UPDATE",
      [req.params.id]
    );
    if (!purchaseResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Compra não encontrada." });
    }
    if (purchaseResult.rows[0].status !== "draft") {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "Somente compras em rascunho podem ser lançadas." });
    }

    const items = await client.query("SELECT * FROM purchase_items WHERE purchase_id=$1", [req.params.id]);
    for (const item of items.rows) {
      const productResult = await client.query(
        "SELECT quantity, average_cost FROM products WHERE id=$1 FOR UPDATE",
        [item.product_id]
      );
      const product = productResult.rows[0];
      const oldQty = Number(product.quantity);
      const qty = Number(item.quantity);
      const newQty = oldQty + qty;
      const newAvg = newQty > 0
        ? ((oldQty * Number(product.average_cost)) + (qty * Number(item.unit_cost))) / newQty
        : Number(item.unit_cost);

      await client.query(
        "UPDATE products SET quantity=$1, average_cost=$2 WHERE id=$3",
        [newQty, newAvg, item.product_id]
      );
      await client.query(
        `INSERT INTO stock_movements
         (product_id, purchase_id, type, quantity, unit_cost, note, created_by)
         VALUES ($1,$2,'entry',$3,$4,'Entrada por compra',$5)`,
        [item.product_id, req.params.id, qty, Number(item.unit_cost), req.user!.id]
      );
    }

    await client.query("UPDATE purchases SET status='posted' WHERE id=$1", [req.params.id]);
    await client.query("COMMIT");
    res.json({ message: "Compra lançada no estoque." });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    res.status(500).json({ message: "Erro ao lançar compra." });
  } finally {
    client.release();
  }
});

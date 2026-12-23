import { Router } from "express";
import { pool } from "../lib/db.js";
import { limitReached } from "../lib/companies.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const worksRouter = Router();
worksRouter.use(authRequired);

worksRouter.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT w.*, c.name AS client_name,
      COALESCE(SUM(wm.planned_quantity * wm.planned_unit_cost),0)::numeric(14,2) AS planned_cost,
      COALESCE(SUM(wm.actual_cost),0)::numeric(14,2) AS actual_cost
     FROM works w
     LEFT JOIN clients c ON c.id=w.client_id
     LEFT JOIN work_materials wm ON wm.work_id=w.id
     GROUP BY w.id, c.name
     ORDER BY w.created_at DESC`
  );
  res.json(result.rows);
});

worksRouter.get("/:id", async (req, res) => {
  const work = await pool.query(
    `SELECT w.*, c.name AS client_name
     FROM works w LEFT JOIN clients c ON c.id=w.client_id
     WHERE w.id=$1`,
    [req.params.id]
  );
  if (!work.rowCount) return res.status(404).json({ message: "Obra não encontrada." });

  const materials = await pool.query(
    `SELECT wm.*, p.name AS product_name, p.unit, p.quantity AS stock_quantity
     FROM work_materials wm JOIN products p ON p.id=wm.product_id
     WHERE wm.work_id=$1 ORDER BY p.name`,
    [req.params.id]
  );

  res.json({ ...work.rows[0], materials: materials.rows });
});

worksRouter.post("/", async (req: AuthRequest, res) => {
  const { client_id, name, description, status = "budget", contracted_value = 0, start_date, end_date } = req.body ?? {};
  if (!name) return res.status(400).json({ message: "Nome da obra é obrigatório." });
  const limit = await limitReached(req.company!.id, "projects");
  if (limit) return res.status(402).json({ message: limit });
  const result = await pool.query(
    `INSERT INTO works (client_id,name,description,status,contracted_value,start_date,end_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [client_id || null, name, description || null, status, Number(contracted_value), start_date || null, end_date || null]
  );
  res.status(201).json(result.rows[0]);
});

worksRouter.put("/:id", async (req, res) => {
  const { client_id, name, description, status, contracted_value, start_date, end_date } = req.body ?? {};
  const result = await pool.query(
    `UPDATE works SET client_id=$1,name=$2,description=$3,status=$4,contracted_value=$5,start_date=$6,end_date=$7
     WHERE id=$8 RETURNING *`,
    [client_id || null, name, description || null, status, Number(contracted_value), start_date || null, end_date || null, req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ message: "Obra não encontrada." });
  res.json(result.rows[0]);
});

worksRouter.post("/:id/materials", async (req, res) => {
  const { product_id, planned_quantity, planned_unit_cost } = req.body ?? {};
  if (!product_id || Number(planned_quantity) < 0) {
    return res.status(400).json({ message: "Material e quantidade planejada são obrigatórios." });
  }

  const result = await pool.query(
    `INSERT INTO work_materials (work_id, product_id, planned_quantity, planned_unit_cost)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (work_id, product_id)
     DO UPDATE SET planned_quantity=EXCLUDED.planned_quantity,
                   planned_unit_cost=EXCLUDED.planned_unit_cost
     RETURNING *`,
    [req.params.id, product_id, Number(planned_quantity), Number(planned_unit_cost || 0)]
  );
  res.status(201).json(result.rows[0]);
});

worksRouter.post("/:id/use-material", async (req: AuthRequest, res) => {
  const { product_id, quantity, note } = req.body ?? {};
  const qty = Number(quantity);
  if (!product_id || qty <= 0) return res.status(400).json({ message: "Material e quantidade são obrigatórios." });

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
    if (Number(product.quantity) < qty) {
      await client.query("ROLLBACK");
      return res.status(409).json({ message: "Estoque insuficiente." });
    }

    const cost = qty * Number(product.average_cost);
    await client.query("UPDATE products SET quantity=quantity-$1 WHERE id=$2", [qty, product_id]);

    await client.query(
      `INSERT INTO work_materials
       (work_id, product_id, planned_quantity, planned_unit_cost, actual_quantity, actual_cost)
       VALUES ($1,$2,0,0,$3,$4)
       ON CONFLICT (work_id, product_id)
       DO UPDATE SET actual_quantity=work_materials.actual_quantity+EXCLUDED.actual_quantity,
                     actual_cost=work_materials.actual_cost+EXCLUDED.actual_cost`,
      [req.params.id, product_id, qty, cost]
    );

    await client.query(
      `INSERT INTO stock_movements
       (product_id, work_id, type, quantity, unit_cost, note, created_by)
       VALUES ($1,$2,'exit',$3,$4,$5,$6)`,
      [product_id, req.params.id, qty, Number(product.average_cost), note || "Consumo em obra", req.user!.id]
    );

    await client.query("COMMIT");
    res.status(201).json({ message: "Material lançado na obra." });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    res.status(500).json({ message: "Erro ao lançar material." });
  } finally {
    client.release();
  }
});

import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired } from "../middleware/auth.js";

export const dashboardRouter = Router();
dashboardRouter.use(authRequired);

dashboardRouter.get("/", async (_req, res) => {
  const [products, stock, low, works, purchases, recent] = await Promise.all([
    pool.query("SELECT COUNT(*)::int AS total FROM products WHERE active=TRUE"),
    pool.query("SELECT COALESCE(SUM(quantity*average_cost),0)::numeric(14,2) AS total FROM products WHERE active=TRUE"),
    pool.query("SELECT COUNT(*)::int AS total FROM products WHERE active=TRUE AND quantity<=minimum_stock"),
    pool.query("SELECT COUNT(*)::int AS total FROM works WHERE status IN ('approved','in_progress')"),
    pool.query("SELECT COALESCE(SUM(pi.quantity*pi.unit_cost),0)::numeric(14,2) AS total FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id WHERE p.status='posted' AND p.purchase_date >= date_trunc('month', CURRENT_DATE)"),
    pool.query(`SELECT sm.created_at, sm.type, sm.quantity, p.name AS product_name, p.unit
                FROM stock_movements sm JOIN products p ON p.id=sm.product_id
                ORDER BY sm.created_at DESC LIMIT 8`)
  ]);

  res.json({
    products: products.rows[0].total,
    stock_value: stock.rows[0].total,
    low_stock: low.rows[0].total,
    active_works: works.rows[0].total,
    purchases_month: purchases.rows[0].total,
    recent_movements: recent.rows
  });
});

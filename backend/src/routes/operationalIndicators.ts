import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const operationalIndicatorsRouter=Router();
operationalIndicatorsRouter.use(authRequired);

operationalIndicatorsRouter.get("/dashboard", async(req,res)=>{
  const periodDays=Math.min(Math.max(Number(req.query.days||30),7),365);
  const [settings,summary,stages,waiting,stalled,purchases,stock,schedule,cycle]=await Promise.all([
    pool.query(`SELECT * FROM operational_indicator_settings_v14 WHERE id=1`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE flow_stage<>'completed')::int open_works,
        COUNT(*) FILTER (WHERE flow_stage='completed' AND completed_at>=NOW()-($1||' days')::interval)::int completed_period,
        COUNT(*) FILTER (WHERE flow_stage<>'completed' AND planned_date IS NOT NULL AND planned_date<NOW())::int overdue_works,
        COUNT(*) FILTER (WHERE flow_stage<>'completed' AND waiting_reason IS NOT NULL AND BTRIM(waiting_reason)<>'')::int waiting_works,
        COUNT(*) FILTER (WHERE flow_stage='execution')::int executing_works,
        COUNT(*) FILTER (WHERE flow_stage='scheduling')::int scheduling_works
      FROM works`,[periodDays]),
    pool.query(`
      SELECT flow_stage stage,COUNT(*)::int total
      FROM works
      WHERE flow_stage<>'completed'
      GROUP BY flow_stage
      ORDER BY COUNT(*) DESC`),
    pool.query(`
      SELECT COALESCE(NULLIF(BTRIM(waiting_reason),''),'Sem motivo informado') reason,
             COUNT(*)::int total,
             ROUND(AVG(EXTRACT(EPOCH FROM (NOW()-COALESCE(waiting_since,updated_at)))/86400)::numeric,1) avg_days
      FROM works
      WHERE flow_stage<>'completed' AND waiting_reason IS NOT NULL AND BTRIM(waiting_reason)<>''
      GROUP BY 1 ORDER BY total DESC,avg_days DESC`),
    pool.query(`
      WITH cfg AS (SELECT stalled_days_target FROM operational_indicator_settings_v14 WHERE id=1),
      last_move AS (
        SELECT w.id,
               COALESCE(MAX(h.created_at),w.updated_at,w.created_at) last_activity
        FROM works w
        LEFT JOIN work_stage_history h ON h.work_id=w.id
        WHERE w.flow_stage<>'completed'
        GROUP BY w.id
      )
      SELECT w.id,w.work_number,w.name,c.name client_name,w.flow_stage,w.waiting_reason,
             l.last_activity,
             FLOOR(EXTRACT(EPOCH FROM (NOW()-l.last_activity))/86400)::int stalled_days
      FROM last_move l
      JOIN works w ON w.id=l.id
      LEFT JOIN clients c ON c.id=w.client_id
      CROSS JOIN cfg
      WHERE l.last_activity < NOW()-(cfg.stalled_days_target||' days')::interval
      ORDER BY stalled_days DESC,w.work_number
      LIMIT 30`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status NOT IN ('received','cancelled'))::int open_purchases,
        COUNT(*) FILTER (WHERE status NOT IN ('received','cancelled') AND expected_at IS NOT NULL AND expected_at<NOW())::int late_purchases,
        COALESCE(SUM(total) FILTER (WHERE status NOT IN ('received','cancelled')),0)::numeric(14,2) open_purchase_value
      FROM work_purchase_summary_v12`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE active=TRUE AND available<min_stock)::int below_min_items,
        COUNT(*) FILTER (WHERE active=TRUE AND available<0)::int negative_available_items,
        COALESCE((SELECT COUNT(DISTINCT work_id) FROM work_stock_summary_v11 WHERE missing_quantity>0),0)::int works_with_missing_material
      FROM inventory_balance_v11`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status<>'cancelled' AND start_at>=NOW() AND start_at<NOW()+INTERVAL '7 days')::int next_7_days,
        COUNT(*) FILTER (WHERE status='confirmed' AND start_at>=NOW() AND start_at<NOW()+INTERVAL '7 days')::int confirmed_next_7_days,
        COUNT(*) FILTER (WHERE status='planned' AND start_at<NOW())::int overdue_schedule_events,
        COUNT(*) FILTER (WHERE status='done' AND start_at>=NOW()-($1||' days')::interval)::int completed_events_period
      FROM work_schedule_events_v13`,[periodDays]),
    pool.query(`
      SELECT
        ROUND(AVG(EXTRACT(EPOCH FROM (completed_at-created_at))/86400)::numeric,1) avg_cycle_days,
        ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at-created_at))/86400)::numeric,1) median_cycle_days
      FROM works
      WHERE completed_at IS NOT NULL
        AND completed_at>=NOW()-($1||' days')::interval`,[periodDays])
  ]);
  res.json({
    period_days:periodDays,
    settings:settings.rows[0],
    summary:summary.rows[0],
    stages:stages.rows,
    waiting:waiting.rows,
    stalled:stalled.rows,
    purchases:purchases.rows[0],
    stock:stock.rows[0],
    schedule:schedule.rows[0],
    cycle:cycle.rows[0]
  });
});

operationalIndicatorsRouter.get("/stage-times",async(req,res)=>{
  const r=await pool.query(`
    WITH ordered AS (
      SELECT work_id,to_stage stage,created_at,
             LEAD(created_at) OVER(PARTITION BY work_id ORDER BY created_at) next_at
      FROM work_stage_history
    )
    SELECT stage,
           COUNT(*) FILTER(WHERE next_at IS NOT NULL)::int transitions,
           ROUND(AVG(EXTRACT(EPOCH FROM (next_at-created_at))/86400) FILTER(WHERE next_at IS NOT NULL)::numeric,1) avg_days,
           ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (next_at-created_at))/86400)
             FILTER(WHERE next_at IS NOT NULL)::numeric,1) median_days
    FROM ordered
    GROUP BY stage
    ORDER BY avg_days DESC NULLS LAST`);
  res.json(r.rows);
});

operationalIndicatorsRouter.put("/settings",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const stalled=Math.max(1,Number(b.stalled_days_target||3));
  const purchase=Math.max(0,Number(b.purchase_delay_days_target||1));
  const horizon=Math.min(Math.max(Number(b.schedule_horizon_days||14),1),90);
  const r=await pool.query(`UPDATE operational_indicator_settings_v14
    SET stalled_days_target=$1,purchase_delay_days_target=$2,schedule_horizon_days=$3,updated_by=$4,updated_at=NOW()
    WHERE id=1 RETURNING *`,[stalled,purchase,horizon,req.user?.id||null]);
  res.json(r.rows[0]);
});

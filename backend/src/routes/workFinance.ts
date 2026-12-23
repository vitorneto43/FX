import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const workFinanceRouter=Router();
workFinanceRouter.use(authRequired);

async function history(workId:string,userId:string|undefined,title:string,details?:string){
  try{
    await pool.query(`INSERT INTO work_history(work_id,user_id,action,details)
      VALUES($1,$2,$3,$4)`,[workId,userId||null,title,details||null]);
  }catch{}
}

workFinanceRouter.get("/dashboard",async(req,res)=>{
  const days=Math.min(Math.max(Number(req.query.days||30),7),365);
  const [summary,works,overdue]=await Promise.all([
    pool.query(`
      SELECT
        COALESCE(SUM(contract_value),0)::numeric(14,2) contracted,
        COALESCE(SUM(revenue_received),0)::numeric(14,2) received,
        COALESCE(SUM(receivable_balance),0)::numeric(14,2) receivable,
        COALESCE(SUM(total_cost_committed),0)::numeric(14,2) committed_cost,
        COALESCE(SUM(total_cost_paid),0)::numeric(14,2) paid_cost,
        COALESCE(SUM(projected_result),0)::numeric(14,2) projected_result,
        COALESCE(SUM(cash_result),0)::numeric(14,2) cash_result,
        COUNT(*) FILTER(WHERE contract_value>0)::int priced_works,
        COUNT(*) FILTER(WHERE receivable_balance>0)::int works_with_balance,
        COUNT(*) FILTER(WHERE projected_result<0)::int negative_margin_works
      FROM work_financial_summary_v15
      WHERE flow_stage<>'completed' OR finance_updated_at>=NOW()-($1||' days')::interval`,[days]),
    pool.query(`
      SELECT * FROM work_financial_summary_v15
      WHERE contract_value>0 OR total_cost_committed>0 OR revenue_received>0
      ORDER BY
        CASE WHEN projected_result<0 THEN 0 WHEN overdue_entries>0 THEN 1 ELSE 2 END,
        projected_margin_percent ASC NULLS LAST,
        work_number
      LIMIT 100`),
    pool.query(`
      SELECT e.id,e.work_id,w.work_number,w.name work_name,c.name client_name,
             e.entry_type,e.category,e.description,e.amount,e.due_at
      FROM work_financial_entries_v15 e
      JOIN works w ON w.id=e.work_id
      LEFT JOIN clients c ON c.id=w.client_id
      WHERE e.status='planned' AND e.due_at<CURRENT_DATE
      ORDER BY e.due_at ASC LIMIT 30`)
  ]);
  res.json({period_days:days,summary:summary.rows[0],works:works.rows,overdue:overdue.rows});
});

workFinanceRouter.get("/works/:workId",async(req,res)=>{
  const workId=String(req.params.workId);
  const [summary,entries,purchases]=await Promise.all([
    pool.query(`SELECT * FROM work_financial_summary_v15 WHERE work_id=$1`,[workId]),
    pool.query(`SELECT * FROM work_financial_entries_v15 WHERE work_id=$1 ORDER BY COALESCE(due_at,created_at::date),created_at`,[workId]),
    pool.query(`SELECT id,request_number,status,supplier_name,total,expected_at,received_at
      FROM work_purchase_summary_v12 WHERE work_id=$1 ORDER BY created_at DESC`,[workId])
  ]);
  if(!summary.rows[0])return res.status(404).json({message:"Obra não encontrada"});
  res.json({summary:summary.rows[0],entries:entries.rows,purchases:purchases.rows});
});

workFinanceRouter.put("/works/:workId/profile",async(req:AuthRequest,res)=>{
  const workId=String(req.params.workId),b=req.body??{};
  const contract=Math.max(0,Number(b.contract_value||0));
  const expected=Math.max(0,Number(b.expected_cost||0));
  const r=await pool.query(`INSERT INTO work_financial_profiles_v15(work_id,contract_value,expected_cost,notes,updated_by)
    VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(work_id) DO UPDATE SET contract_value=EXCLUDED.contract_value,
      expected_cost=EXCLUDED.expected_cost,notes=EXCLUDED.notes,updated_by=EXCLUDED.updated_by,updated_at=NOW()
    RETURNING *`,[workId,contract,expected,b.notes||null,req.user?.id||null]);
  await history(workId,req.user?.id,"Financeiro da obra atualizado",`Valor contratado: ${contract.toFixed(2)}`);
  res.json(r.rows[0]);
});

workFinanceRouter.post("/works/:workId/entries",async(req:AuthRequest,res)=>{
  const workId=String(req.params.workId),b=req.body??{};
  if(!["revenue","expense"].includes(b.entry_type))return res.status(400).json({message:"Tipo inválido"});
  if(!b.description||Number(b.amount)<=0)return res.status(400).json({message:"Descrição e valor são obrigatórios"});
  const r=await pool.query(`INSERT INTO work_financial_entries_v15
    (work_id,entry_type,category,description,amount,status,due_at,paid_at,payment_method,reference,notes,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [workId,b.entry_type,b.category||"other",b.description,Number(b.amount),b.status||"planned",
     b.due_at||null,b.paid_at||null,b.payment_method||null,b.reference||null,b.notes||null,req.user?.id||null]);
  await history(workId,req.user?.id,b.entry_type==="revenue"?"Receita financeira registrada":"Despesa financeira registrada",
    `${b.description} — R$ ${Number(b.amount).toFixed(2)}`);
  res.status(201).json(r.rows[0]);
});

workFinanceRouter.patch("/entries/:id",async(req:AuthRequest,res)=>{
  const id=String(req.params.id),b=req.body??{};
  const current=await pool.query(`SELECT * FROM work_financial_entries_v15 WHERE id=$1`,[id]);
  if(!current.rows[0])return res.status(404).json({message:"Lançamento não encontrado"});
  const old=current.rows[0];
  const status=b.status??old.status;
  const paidAt=status==="paid"?(b.paid_at||old.paid_at||new Date().toISOString().slice(0,10)):null;
  const r=await pool.query(`UPDATE work_financial_entries_v15 SET
    category=$2,description=$3,amount=$4,status=$5,due_at=$6,paid_at=$7,
    payment_method=$8,reference=$9,notes=$10,updated_at=NOW()
    WHERE id=$1 RETURNING *`,[
      id,b.category??old.category,b.description??old.description,
      Number(b.amount??old.amount),status,b.due_at??old.due_at,paidAt,
      b.payment_method??old.payment_method,b.reference??old.reference,b.notes??old.notes
    ]);
  await history(String(old.work_id),req.user?.id,"Lançamento financeiro atualizado",
    `${r.rows[0].description} — ${status}`);
  res.json(r.rows[0]);
});

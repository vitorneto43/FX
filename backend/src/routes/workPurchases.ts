import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const workPurchasesRouter=Router();
workPurchasesRouter.use(authRequired);
const p=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:(v||"");
const num=(v:any)=>Number(v||0);

async function history(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(`INSERT INTO work_history(work_id,user_id,action,details) VALUES($1,$2,$3,$4)`,[workId,userId||null,action,details||null]);
}

workPurchasesRouter.get("/works",async(_req,res)=>{
  const r=await pool.query(`SELECT w.id,COALESCE(w.work_number,w.name) work_number,w.name,c.name client_name,w.flow_stage,w.waiting_reason,
    COALESCE((SELECT COUNT(*) FROM work_stock_summary_v11 s WHERE s.work_id=w.id AND s.missing_quantity>0),0)::int missing_item_count,
    COALESCE((SELECT COUNT(*) FROM work_purchase_requests_v12 p WHERE p.work_id=w.id AND p.status NOT IN ('received','cancelled')),0)::int open_purchase_count
    FROM works w LEFT JOIN clients c ON c.id=w.client_id
    ORDER BY COALESCE(w.completed_at,w.scheduled_date,w.planned_date,w.created_at) DESC`);
  res.json(r.rows);
});

workPurchasesRouter.get("/suppliers",async(_req,res)=>{
  const r=await pool.query(`SELECT id,name FROM suppliers ORDER BY name`); res.json(r.rows);
});

workPurchasesRouter.get("/work/:workId",async(req,res)=>{
  const workId=p(req.params.workId);
  const [work,missing,purchases,suppliers]=await Promise.all([
    pool.query(`SELECT w.*,c.name client_name FROM works w LEFT JOIN clients c ON c.id=w.client_id WHERE w.id=$1`,[workId]),
    pool.query(`SELECT * FROM work_stock_summary_v11 WHERE work_id=$1 AND missing_quantity>0 ORDER BY missing_quantity DESC,name`,[workId]),
    pool.query(`SELECT * FROM work_purchase_summary_v12 WHERE work_id=$1 ORDER BY created_at DESC`,[workId]),
    pool.query(`SELECT id,name FROM suppliers ORDER BY name`)
  ]);
  if(!work.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  res.json({work:work.rows[0],missing:missing.rows,purchases:purchases.rows,suppliers:suppliers.rows});
});

workPurchasesRouter.post("/work/:workId/from-missing",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId),b=req.body??{};
  const missing=await pool.query(`SELECT * FROM work_stock_summary_v11 WHERE work_id=$1 AND missing_quantity>0 ORDER BY name`,[workId]);
  if(!missing.rowCount)return res.status(409).json({message:"Esta obra não possui falta de material no estoque."});
  const c=await pool.connect();
  try{
    await c.query("BEGIN");
    const pr=await c.query(`INSERT INTO work_purchase_requests_v12(work_id,supplier_id,status,requested_by,requested_at,expected_at,notes)
      VALUES($1,$2,'requested',$3,NOW(),$4,$5) RETURNING *`,[workId,b.supplier_id||null,req.user?.id||null,b.expected_at||null,b.notes||null]);
    for(const m of missing.rows){
      await c.query(`INSERT INTO work_purchase_items_v12(purchase_request_id,inventory_item_id,reservation_id,description,quantity)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(purchase_request_id,inventory_item_id) DO NOTHING`,
        [pr.rows[0].id,m.inventory_item_id,m.id,m.name,m.missing_quantity]);
    }
    await c.query("COMMIT");
    await history(workId,req.user?.id,"Solicitação de compra criada a partir das faltas",`${missing.rowCount} item(ns)`);
    res.status(201).json(pr.rows[0]);
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
});

workPurchasesRouter.post("/work/:workId",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId),b=req.body??{};
  const r=await pool.query(`INSERT INTO work_purchase_requests_v12(work_id,supplier_id,status,requested_by,requested_at,expected_at,notes)
    VALUES($1,$2,'draft',$3,NULL,$4,$5) RETURNING *`,[workId,b.supplier_id||null,req.user?.id||null,b.expected_at||null,b.notes||null]);
  await history(workId,req.user?.id,"Compra criada","Rascunho de compra iniciado"); res.status(201).json(r.rows[0]);
});

workPurchasesRouter.get("/:purchaseId",async(req,res)=>{
  const id=p(req.params.purchaseId);
  const [purchase,items,receipts,catalog,suppliers]=await Promise.all([
    pool.query(`SELECT p.*,w.work_number,w.name work_name,c.name client_name,s.name supplier_name FROM work_purchase_requests_v12 p JOIN works w ON w.id=p.work_id LEFT JOIN clients c ON c.id=w.client_id LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=$1`,[id]),
    pool.query(`SELECT * FROM work_purchase_item_summary_v12 WHERE purchase_request_id=$1 ORDER BY inventory_name`,[id]),
    pool.query(`SELECT r.*,i.inventory_item_id,inv.name inventory_name,inv.unit,u.name received_by_name FROM work_purchase_receipts_v12 r JOIN work_purchase_items_v12 i ON i.id=r.purchase_item_id JOIN inventory_items_v11 inv ON inv.id=i.inventory_item_id LEFT JOIN users u ON u.id=r.received_by WHERE r.purchase_request_id=$1 ORDER BY r.received_at DESC`,[id]),
    pool.query(`SELECT * FROM inventory_balance_v11 WHERE active=TRUE ORDER BY name`),
    pool.query(`SELECT id,name FROM suppliers ORDER BY name`)
  ]);
  if(!purchase.rowCount)return res.status(404).json({message:"Compra não encontrada."});
  res.json({purchase:purchase.rows[0],items:items.rows,receipts:receipts.rows,catalog:catalog.rows,suppliers:suppliers.rows});
});

workPurchasesRouter.put("/:purchaseId",async(req:AuthRequest,res)=>{
  const id=p(req.params.purchaseId),b=req.body??{};
  const r=await pool.query(`UPDATE work_purchase_requests_v12 SET
    supplier_id=COALESCE($2,supplier_id),expected_at=COALESCE($3,expected_at),supplier_reference=COALESCE($4,supplier_reference),
    freight=COALESCE($5,freight),discount=COALESCE($6,discount),notes=COALESCE($7,notes),updated_at=NOW()
    WHERE id=$1 RETURNING *`,[id,b.supplier_id||null,b.expected_at||null,b.supplier_reference||null,b.freight===undefined?null:num(b.freight),b.discount===undefined?null:num(b.discount),b.notes===undefined?null:b.notes]);
  if(!r.rowCount)return res.status(404).json({message:"Compra não encontrada."}); res.json(r.rows[0]);
});

workPurchasesRouter.post("/:purchaseId/items",async(req:AuthRequest,res)=>{
  const id=p(req.params.purchaseId),b=req.body??{},quantity=num(b.quantity);
  if(!b.inventory_item_id||quantity<=0)return res.status(400).json({message:"Material e quantidade são obrigatórios."});
  const r=await pool.query(`INSERT INTO work_purchase_items_v12(purchase_request_id,inventory_item_id,description,quantity,unit_price,notes)
    VALUES($1,$2,$3,$4,$5,$6)
    ON CONFLICT(purchase_request_id,inventory_item_id) DO UPDATE SET quantity=EXCLUDED.quantity,unit_price=EXCLUDED.unit_price,notes=EXCLUDED.notes,updated_at=NOW()
    RETURNING *`,[id,b.inventory_item_id,b.description||null,quantity,num(b.unit_price),b.notes||null]);
  res.status(201).json(r.rows[0]);
});

workPurchasesRouter.put("/:purchaseId/items/:itemId",async(req,res)=>{
  const purchaseId=p(req.params.purchaseId),itemId=p(req.params.itemId),b=req.body??{};
  const r=await pool.query(`UPDATE work_purchase_items_v12 SET quantity=COALESCE($3,quantity),unit_price=COALESCE($4,unit_price),notes=COALESCE($5,notes),updated_at=NOW() WHERE purchase_request_id=$1 AND id=$2 RETURNING *`,
    [purchaseId,itemId,b.quantity===undefined?null:num(b.quantity),b.unit_price===undefined?null:num(b.unit_price),b.notes===undefined?null:b.notes]);
  if(!r.rowCount)return res.status(404).json({message:"Item não encontrado."}); res.json(r.rows[0]);
});

workPurchasesRouter.post("/:purchaseId/status",async(req:AuthRequest,res)=>{
  const id=p(req.params.purchaseId),status=String(req.body?.status||"");
  const allowed=["draft","requested","quoted","ordered","cancelled"];
  if(!allowed.includes(status))return res.status(400).json({message:"Status inválido para alteração manual."});
  const r=await pool.query(`UPDATE work_purchase_requests_v12 SET status=$2::text,
    requested_at=CASE WHEN $2::text='requested' THEN COALESCE(requested_at,NOW()) ELSE requested_at END,
    approved_by=CASE WHEN $2::text IN ('quoted','ordered') THEN COALESCE(approved_by,$3) ELSE approved_by END,
    approved_at=CASE WHEN $2::text IN ('quoted','ordered') THEN COALESCE(approved_at,NOW()) ELSE approved_at END,
    ordered_at=CASE WHEN $2::text='ordered' THEN COALESCE(ordered_at,NOW()) ELSE ordered_at END,
    updated_at=NOW() WHERE id=$1 RETURNING *`,[id,status,req.user?.id||null]);
  if(!r.rowCount)return res.status(404).json({message:"Compra não encontrada."});
  await history(r.rows[0].work_id,req.user?.id,"Status da compra atualizado",status); res.json(r.rows[0]);
});

workPurchasesRouter.post("/:purchaseId/items/:itemId/receive",async(req:AuthRequest,res)=>{
  const purchaseId=p(req.params.purchaseId),itemId=p(req.params.itemId),b=req.body??{},quantity=num(b.quantity);
  if(quantity<=0)return res.status(400).json({message:"Quantidade recebida deve ser maior que zero."});
  const c=await pool.connect();
  try{
    await c.query("BEGIN");
    const ir=await c.query(`SELECT i.*,p.work_id,p.status,inv.name,inv.unit FROM work_purchase_items_v12 i JOIN work_purchase_requests_v12 p ON p.id=i.purchase_request_id JOIN inventory_items_v11 inv ON inv.id=i.inventory_item_id WHERE i.purchase_request_id=$1 AND i.id=$2 FOR UPDATE OF i,p`,[purchaseId,itemId]);
    if(!ir.rowCount){await c.query("ROLLBACK");return res.status(404).json({message:"Item não encontrado."});}
    const row=ir.rows[0],pending=Number(row.quantity)-Number(row.received_quantity);
    if(quantity>pending){await c.query("ROLLBACK");return res.status(409).json({message:`Quantidade maior que o saldo pendente (${pending} ${row.unit}).`});}
    const unitCost=b.unit_cost===undefined?Number(row.unit_price||0):num(b.unit_cost);
    await c.query(`UPDATE work_purchase_items_v12 SET received_quantity=received_quantity+$3,updated_at=NOW() WHERE purchase_request_id=$1 AND id=$2`,[purchaseId,itemId,quantity]);
    await c.query(`INSERT INTO work_purchase_receipts_v12(purchase_request_id,purchase_item_id,quantity,unit_cost,reference,notes,received_by) VALUES($1,$2,$3,$4,$5,$6,$7)`,[purchaseId,itemId,quantity,unitCost,b.reference||null,b.notes||null,req.user?.id||null]);
    await c.query(`INSERT INTO inventory_movements_v11(inventory_item_id,work_id,movement_type,quantity,unit_cost,reference,notes,created_by) VALUES($1,$2,'entry',$3,$4,$5,$6,$7)`,[row.inventory_item_id,row.work_id,quantity,unitCost,b.reference||null,`Recebimento compra #${purchaseId}${b.notes?` — ${b.notes}`:""}`,req.user?.id||null]);
    const pendingR=await c.query(`SELECT COALESCE(SUM(quantity-received_quantity),0) pending FROM work_purchase_items_v12 WHERE purchase_request_id=$1`,[purchaseId]);
    const remaining=Number(pendingR.rows[0].pending||0);
    await c.query(`UPDATE work_purchase_requests_v12 SET status=$2::text,received_at=CASE WHEN $2::text='received' THEN NOW() ELSE received_at END,updated_at=NOW() WHERE id=$1`,[purchaseId,remaining<=0?'received':'partial']);
    await c.query("COMMIT");
    await history(row.work_id,req.user?.id,"Material recebido de compra",`${row.name}: ${quantity} ${row.unit}`);
    res.json({ok:true,status:remaining<=0?'received':'partial'});
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
});

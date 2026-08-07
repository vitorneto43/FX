import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const workStockRouter=Router();
workStockRouter.use(authRequired);
const p=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:(v||"");
const q=(v:any)=>Number(v||0);

async function history(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(`INSERT INTO work_history(work_id,user_id,action,details) VALUES($1,$2,$3,$4)`,[workId,userId||null,action,details||null]);
}

workStockRouter.get("/works",async(_req,res)=>{
  const r=await pool.query(`SELECT w.id,COALESCE(w.work_number,w.name) work_number,w.name,c.name client_name,w.address,w.flow_stage,w.waiting_reason,
    COUNT(sr.id)::int stock_item_count,
    COUNT(sr.id) FILTER(WHERE sr.required_quantity>sr.reserved_quantity+sr.consumed_quantity)::int missing_item_count
    FROM works w LEFT JOIN clients c ON c.id=w.client_id LEFT JOIN work_stock_reservations sr ON sr.work_id=w.id
    GROUP BY w.id,c.name ORDER BY COALESCE(w.completed_at,w.scheduled_date,w.planned_date,w.created_at) DESC`);
  res.json(r.rows);
});

workStockRouter.get("/catalog",async(_req,res)=>{
  const r=await pool.query(`SELECT * FROM inventory_balance_v11 ORDER BY active DESC,name`);
  res.json(r.rows);
});

workStockRouter.post("/catalog",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!String(b.name||"").trim())return res.status(400).json({message:"Nome do material é obrigatório."});
  const r=await pool.query(`INSERT INTO inventory_items_v11(product_id,name,unit,min_stock,location,created_by)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[b.product_id||null,String(b.name).trim(),b.unit||"un",q(b.min_stock),b.location||null,req.user?.id||null]);
  res.status(201).json(r.rows[0]);
});

workStockRouter.put("/catalog/:itemId",async(req:AuthRequest,res)=>{
  const itemId=p(req.params.itemId),b=req.body??{};
  const r=await pool.query(`UPDATE inventory_items_v11 SET name=COALESCE($2,name),unit=COALESCE($3,unit),min_stock=COALESCE($4,min_stock),location=COALESCE($5,location),active=COALESCE($6,active),updated_at=NOW() WHERE id=$1 RETURNING *`,
    [itemId,b.name||null,b.unit||null,b.min_stock===undefined?null:q(b.min_stock),b.location===undefined?null:b.location,typeof b.active==="boolean"?b.active:null]);
  if(!r.rowCount)return res.status(404).json({message:"Material não encontrado."}); res.json(r.rows[0]);
});

workStockRouter.post("/catalog/:itemId/entry",async(req:AuthRequest,res)=>{
  const itemId=p(req.params.itemId),b=req.body??{},quantity=q(b.quantity);
  if(quantity<=0)return res.status(400).json({message:"Quantidade deve ser maior que zero."});
  const r=await pool.query(`INSERT INTO inventory_movements_v11(inventory_item_id,movement_type,quantity,unit_cost,reference,notes,created_by)
    VALUES($1,'entry',$2,$3,$4,$5,$6) RETURNING *`,[itemId,quantity,b.unit_cost?Number(b.unit_cost):null,b.reference||null,b.notes||null,req.user?.id||null]);
  res.status(201).json(r.rows[0]);
});

workStockRouter.get("/work/:workId",async(req,res)=>{
  const workId=p(req.params.workId);
  const [work,items,catalog,movements]=await Promise.all([
    pool.query(`SELECT w.*,c.name client_name FROM works w LEFT JOIN clients c ON c.id=w.client_id WHERE w.id=$1`,[workId]),
    pool.query(`SELECT * FROM work_stock_summary_v11 WHERE work_id=$1 ORDER BY missing_quantity DESC,name`,[workId]),
    pool.query(`SELECT * FROM inventory_balance_v11 WHERE active=TRUE ORDER BY name`),
    pool.query(`SELECT m.*,i.name,i.unit,u.name created_by_name FROM inventory_movements_v11 m JOIN inventory_items_v11 i ON i.id=m.inventory_item_id LEFT JOIN users u ON u.id=m.created_by WHERE m.work_id=$1 ORDER BY m.created_at DESC LIMIT 100`,[workId])
  ]);
  if(!work.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  res.json({work:work.rows[0],items:items.rows,catalog:catalog.rows,movements:movements.rows});
});

workStockRouter.post("/work/:workId/materials",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId),b=req.body??{},required=q(b.required_quantity);
  if(!b.inventory_item_id)return res.status(400).json({message:"Selecione um material."});
  if(required<0)return res.status(400).json({message:"Quantidade inválida."});
  const r=await pool.query(`INSERT INTO work_stock_reservations(work_id,inventory_item_id,required_quantity,notes,created_by,updated_by)
    VALUES($1,$2,$3,$4,$5,$5)
    ON CONFLICT(work_id,inventory_item_id) DO UPDATE SET required_quantity=EXCLUDED.required_quantity,notes=EXCLUDED.notes,updated_by=EXCLUDED.updated_by,updated_at=NOW()
    RETURNING *`,[workId,b.inventory_item_id,required,b.notes||null,req.user?.id||null]);
  await history(workId,req.user?.id,"Material vinculado ao estoque da obra",`Necessário: ${required}`); res.status(201).json(r.rows[0]);
});

workStockRouter.put("/reservations/:reservationId",async(req:AuthRequest,res)=>{
  const id=p(req.params.reservationId),b=req.body??{};
  const r=await pool.query(`UPDATE work_stock_reservations SET required_quantity=COALESCE($2,required_quantity),notes=COALESCE($3,notes),updated_by=$4,updated_at=NOW() WHERE id=$1 RETURNING *`,
    [id,b.required_quantity===undefined?null:q(b.required_quantity),b.notes===undefined?null:b.notes,req.user?.id||null]);
  if(!r.rowCount)return res.status(404).json({message:"Reserva não encontrada."}); res.json(r.rows[0]);
});

workStockRouter.post("/reservations/:reservationId/reserve",async(req:AuthRequest,res)=>{
  const id=p(req.params.reservationId),quantity=q(req.body?.quantity); if(quantity<=0)return res.status(400).json({message:"Quantidade inválida."});
  const c=await pool.connect(); try{
    await c.query("BEGIN");
    const rr=await c.query(`SELECT r.*,b.available,i.name FROM work_stock_reservations r JOIN inventory_balance_v11 b ON b.id=r.inventory_item_id JOIN inventory_items_v11 i ON i.id=r.inventory_item_id WHERE r.id=$1 FOR UPDATE OF r`,[id]);
    if(!rr.rowCount){await c.query("ROLLBACK");return res.status(404).json({message:"Reserva não encontrada."});}
    const row=rr.rows[0]; if(Number(row.available)<quantity){await c.query("ROLLBACK");return res.status(409).json({message:`Saldo disponível insuficiente. Disponível: ${row.available}.`});}
    const u=await c.query(`UPDATE work_stock_reservations SET reserved_quantity=reserved_quantity+$2,updated_by=$3,updated_at=NOW() WHERE id=$1 RETURNING *`,[id,quantity,req.user?.id||null]);
    await c.query("COMMIT"); await history(row.work_id,req.user?.id,"Material reservado para a obra",`${row.name}: ${quantity}`); res.json(u.rows[0]);
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
});

workStockRouter.post("/reservations/:reservationId/release",async(req:AuthRequest,res)=>{
  const id=p(req.params.reservationId),quantity=q(req.body?.quantity); if(quantity<=0)return res.status(400).json({message:"Quantidade inválida."});
  const r=await pool.query(`UPDATE work_stock_reservations SET reserved_quantity=reserved_quantity-$2,updated_by=$3,updated_at=NOW() WHERE id=$1 AND reserved_quantity >= $2 RETURNING *`,[id,quantity,req.user?.id||null]);
  if(!r.rowCount)return res.status(409).json({message:"Quantidade maior que a reserva atual."}); await history(r.rows[0].work_id,req.user?.id,"Reserva de material liberada",String(quantity)); res.json(r.rows[0]);
});

workStockRouter.post("/reservations/:reservationId/consume",async(req:AuthRequest,res)=>{
  const id=p(req.params.reservationId),quantity=q(req.body?.quantity); if(quantity<=0)return res.status(400).json({message:"Quantidade inválida."});
  const c=await pool.connect(); try{
    await c.query("BEGIN");
    const rr=await c.query(`SELECT r.*,i.name FROM work_stock_reservations r JOIN inventory_items_v11 i ON i.id=r.inventory_item_id WHERE r.id=$1 FOR UPDATE`,[id]);
    if(!rr.rowCount){await c.query("ROLLBACK");return res.status(404).json({message:"Reserva não encontrada."});}
    const row=rr.rows[0]; if(Number(row.reserved_quantity)<quantity){await c.query("ROLLBACK");return res.status(409).json({message:"Consumo não pode ser maior que a quantidade reservada."});}
    const u=await c.query(`UPDATE work_stock_reservations SET reserved_quantity=reserved_quantity-$2,consumed_quantity=consumed_quantity+$2,updated_by=$3,updated_at=NOW() WHERE id=$1 RETURNING *`,[id,quantity,req.user?.id||null]);
    await c.query(`INSERT INTO inventory_movements_v11(inventory_item_id,work_id,reservation_id,movement_type,quantity,notes,created_by) VALUES($1,$2,$3,'consume',$4,$5,$6)`,[row.inventory_item_id,row.work_id,id,quantity,req.body?.notes||null,req.user?.id||null]);
    await c.query("COMMIT"); await history(row.work_id,req.user?.id,"Material consumido na obra",`${row.name}: ${quantity}`); res.json(u.rows[0]);
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
});

workStockRouter.post("/reservations/:reservationId/return",async(req:AuthRequest,res)=>{
  const id=p(req.params.reservationId),quantity=q(req.body?.quantity); if(quantity<=0)return res.status(400).json({message:"Quantidade inválida."});
  const c=await pool.connect(); try{
    await c.query("BEGIN");
    const rr=await c.query(`SELECT r.*,i.name FROM work_stock_reservations r JOIN inventory_items_v11 i ON i.id=r.inventory_item_id WHERE r.id=$1 FOR UPDATE`,[id]);
    if(!rr.rowCount){await c.query("ROLLBACK");return res.status(404).json({message:"Reserva não encontrada."});}
    const row=rr.rows[0]; if(Number(row.consumed_quantity)<quantity){await c.query("ROLLBACK");return res.status(409).json({message:"Devolução maior que o consumo registrado."});}
    const u=await c.query(`UPDATE work_stock_reservations SET consumed_quantity=consumed_quantity-$2,updated_by=$3,updated_at=NOW() WHERE id=$1 RETURNING *`,[id,quantity,req.user?.id||null]);
    await c.query(`INSERT INTO inventory_movements_v11(inventory_item_id,work_id,reservation_id,movement_type,quantity,notes,created_by) VALUES($1,$2,$3,'return',$4,$5,$6)`,[row.inventory_item_id,row.work_id,id,quantity,req.body?.notes||null,req.user?.id||null]);
    await c.query("COMMIT"); await history(row.work_id,req.user?.id,"Material devolvido ao estoque",`${row.name}: ${quantity}`); res.json(u.rows[0]);
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
});

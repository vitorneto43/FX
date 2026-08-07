import {Router} from 'express';
import {pool} from '../lib/db.js';
import {authRequired,type AuthRequest} from '../middleware/auth.js';
import {audit} from '../lib/audit.js';
export const planningRouter=Router(); planningRouter.use(authRequired);
planningRouter.get('/supply-position',async(_q,res)=>res.json((await pool.query('SELECT * FROM product_supply_position ORDER BY name')).rows));
planningRouter.get('/works/:id/requirements',async(req,res)=>{
 const w=await pool.query('SELECT technical_margin_percent FROM works WHERE id=$1',[String(req.params.id)]);
 if(!w.rowCount)return res.status(404).json({message:'Projeto não encontrado.'}); const m=Number(w.rows[0].technical_margin_percent);
 const r=await pool.query(`SELECT wm.product_id,p.name product_name,p.unit,wm.planned_quantity,wm.reserved_quantity,wm.actual_quantity,
 pos.physical_stock,pos.reserved_stock,pos.free_stock,ROUND((wm.planned_quantity*$2/100.0)::numeric,3) margin_quantity,
 GREATEST(wm.planned_quantity+(wm.planned_quantity*$2/100.0)-pos.free_stock-wm.reserved_quantity,0)::numeric(14,3) purchase_quantity
 FROM work_materials wm JOIN products p ON p.id=wm.product_id JOIN product_supply_position pos ON pos.id=p.id
 WHERE wm.work_id=$1 ORDER BY p.name`,[String(req.params.id),m]); res.json(r.rows);
});
planningRouter.post('/works/:id/reservations',async(req:AuthRequest,res)=>{
 const {product_id,quantity,note}=req.body??{}; const q=Number(quantity); if(!product_id||q<=0)return res.status(400).json({message:'Dados inválidos.'});
 const c=await pool.connect(); try{await c.query('BEGIN'); const p=await c.query('SELECT * FROM product_supply_position WHERE id=$1',[product_id]);
 if(!p.rowCount||Number(p.rows[0].free_stock)<q){await c.query('ROLLBACK');return res.status(409).json({message:'Estoque livre insuficiente.'});}
 const r=await c.query(`INSERT INTO stock_reservations(work_id,product_id,quantity,note,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *`,[String(req.params.id),product_id,q,note||null,req.user!.id]);
 await c.query('UPDATE work_materials SET reserved_quantity=reserved_quantity+$1 WHERE work_id=$2 AND product_id=$3',[q,String(req.params.id),product_id]);
 await c.query('COMMIT'); await audit(req.user!.id,'reserve_stock','work',String(req.params.id),{product_id,quantity:q}); res.status(201).json(r.rows[0]);
 }catch(e){await c.query('ROLLBACK');console.error(e);res.status(500).json({message:'Erro ao reservar.'});}finally{c.release();}
});
planningRouter.post('/works/:id/generate-request',async(req:AuthRequest,res)=>{
 const c=await pool.connect(); try{await c.query('BEGIN'); const w=await c.query('SELECT technical_margin_percent FROM works WHERE id=$1',[String(req.params.id)]);
 if(!w.rowCount){await c.query('ROLLBACK');return res.status(404).json({message:'Projeto não encontrado.'});} const m=Number(w.rows[0].technical_margin_percent);
 const n=await c.query(`SELECT wm.product_id,wm.planned_quantity,wm.reserved_quantity,pos.free_stock,pos.reserved_stock,p.average_cost,
 ROUND((wm.planned_quantity*$2/100.0)::numeric,3) margin_quantity,
 GREATEST(wm.planned_quantity+(wm.planned_quantity*$2/100.0)-pos.free_stock-wm.reserved_quantity,0)::numeric(14,3) purchase_quantity
 FROM work_materials wm JOIN products p ON p.id=wm.product_id JOIN product_supply_position pos ON pos.id=p.id WHERE wm.work_id=$1`,[String(req.params.id),m]);
 const pr=await c.query(`INSERT INTO procurement_requests(work_id,requested_by) VALUES($1,$2) RETURNING *`,[String(req.params.id),req.user!.id]);
 for(const x of n.rows.filter(x=>Number(x.purchase_quantity)>0))await c.query(`INSERT INTO procurement_request_items(request_id,product_id,required_quantity,stock_available,reserved_elsewhere,margin_quantity,purchase_quantity,estimated_unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[pr.rows[0].id,x.product_id,x.planned_quantity,x.free_stock,x.reserved_stock,x.margin_quantity,x.purchase_quantity,x.average_cost]);
 await c.query('COMMIT');res.status(201).json(pr.rows[0]);}catch(e){await c.query('ROLLBACK');console.error(e);res.status(500).json({message:'Erro ao gerar solicitação.'});}finally{c.release();}
});
planningRouter.get('/requests',async(_q,res)=>res.json((await pool.query(`SELECT pr.*,w.name work_name,COUNT(i.id)::int item_count,COALESCE(SUM(i.purchase_quantity*i.estimated_unit_cost),0)::numeric(14,2) estimated_total FROM procurement_requests pr JOIN works w ON w.id=pr.work_id LEFT JOIN procurement_request_items i ON i.request_id=pr.id GROUP BY pr.id,w.name ORDER BY pr.created_at DESC`)).rows));

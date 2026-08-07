import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const operationsRouter = Router();
operationsRouter.use(authRequired);

async function addHistory(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(
    `INSERT INTO work_history(work_id,user_id,action,details)
     VALUES($1,$2,$3,$4)`,
    [workId,userId||null,action,details||null]
  );
}

operationsRouter.get("/dashboard", async (_req,res)=>{
  const counts=await pool.query("SELECT * FROM operational_dashboard_counts");
  const board=await pool.query(
    `SELECT * FROM operational_work_board
     ORDER BY COALESCE(scheduled_date,planned_date) NULLS LAST, work_number`
  );
  res.json({counts:counts.rows[0]||{},board:board.rows});
});

operationsRouter.get("/clients/:clientId/locations",async(req,res)=>{
  const r=await pool.query("SELECT * FROM client_locations WHERE client_id=$1 ORDER BY name",[String(req.params.clientId)]);
  res.json(r.rows);
});

operationsRouter.post("/clients/:clientId/locations",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `INSERT INTO client_locations
     (client_id,name,address,number,complement,condominium,block,apartment,neighborhood,city,state,
      postal_code,access_instructions,parking_available,allowed_hours,local_contact,condominium_restrictions)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
    [String(req.params.clientId),b.name,b.address,b.number||null,b.complement||null,b.condominium||null,b.block||null,
     b.apartment||null,b.neighborhood||null,b.city||null,b.state||null,b.postal_code||null,
     b.access_instructions||null,Boolean(b.parking_available),b.allowed_hours||null,b.local_contact||null,
     b.condominium_restrictions||null]
  );
  res.status(201).json(r.rows[0]);
});

operationsRouter.get("/locations/:locationId/installations",async(req,res)=>{
  const r=await pool.query("SELECT * FROM technical_installations WHERE location_id=$1 ORDER BY name",[String(req.params.locationId)]);
  res.json(r.rows);
});

operationsRouter.post("/locations/:locationId/installations",async(req,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `INSERT INTO technical_installations
     (location_id,name,category,system_name,manufacturer,approximate_installation_date,installer_company,
      openings_count,leaves_count,profile_color,glass_thickness,glass_color,parking_side,opening_direction,
      approximate_height,total_width,protection_net,curtain,closing_type,roller_type,lock_model,parking_type,technical_notes)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING *`,
    [String(req.params.locationId),b.name,b.category,b.system_name||null,b.manufacturer||null,b.approximate_installation_date||null,
     b.installer_company||null,b.openings_count||null,b.leaves_count||null,b.profile_color||null,b.glass_thickness||null,
     b.glass_color||null,b.parking_side||null,b.opening_direction||null,b.approximate_height||null,b.total_width||null,
     Boolean(b.protection_net),Boolean(b.curtain),b.closing_type||null,b.roller_type||null,b.lock_model||null,
     b.parking_type||null,b.technical_notes||null]
  );
  res.status(201).json(r.rows[0]);
});

operationsRouter.get("/works",async(req,res)=>{
  const stage=req.query.stage;
  const params:any[]=[];
  let where="";
  if(stage){params.push(stage);where="WHERE w.operational_stage=$1";}
  const r=await pool.query(
    `SELECT b.*,w.release_status,w.seller_name,w.planner_name,w.reviewer_name
     FROM operational_work_board b JOIN works w ON w.id=b.id
     ${where} ORDER BY COALESCE(b.scheduled_date,b.planned_date) NULLS LAST,b.work_number`,
    params
  );
  res.json(r.rows);
});

operationsRouter.get("/works/:id",async(req,res)=>{
  const work=await pool.query(
    `SELECT w.*,c.name client_name,l.name location_name,i.name installation_name
     FROM works w
     LEFT JOIN clients c ON c.id=w.client_id
     LEFT JOIN client_locations l ON l.id=w.location_id
     LEFT JOIN technical_installations i ON i.id=w.installation_id
     WHERE w.id=$1`,[String(req.params.id)]
  );
  if(!work.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  const [scope,plan,glass,materials,history]=await Promise.all([
    pool.query("SELECT * FROM work_sales_scope WHERE work_id=$1",[String(req.params.id)]),
    pool.query("SELECT * FROM technical_plans WHERE work_id=$1",[String(req.params.id)]),
    pool.query("SELECT * FROM glass_items WHERE work_id=$1 ORDER BY created_at",[String(req.params.id)]),
    pool.query("SELECT * FROM work_operational_materials WHERE work_id=$1 ORDER BY created_at",[String(req.params.id)]),
    pool.query("SELECT h.*,u.name user_name FROM work_history h LEFT JOIN users u ON u.id=h.user_id WHERE h.work_id=$1 ORDER BY h.created_at DESC",[String(req.params.id)])
  ]);
  res.json({work:work.rows[0],scope:scope.rows[0]||null,plan:plan.rows[0]||null,glass:glass.rows,materials:materials.rows,history:history.rows});
});

operationsRouter.put("/works/:id/stage",async(req:AuthRequest,res)=>{
  const {stage,release_status,has_open_pending}=req.body??{};
  const r=await pool.query(
    `UPDATE works SET operational_stage=COALESCE($1,operational_stage),
      release_status=COALESCE($2,release_status),
      has_open_pending=COALESCE($3,has_open_pending)
     WHERE id=$4 RETURNING *`,
    [stage||null,release_status||null,typeof has_open_pending==="boolean"?has_open_pending:null,String(req.params.id)]
  );
  if(!r.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  await addHistory(String(req.params.id),req.user?.id,"Etapa da obra atualizada",JSON.stringify(req.body));
  res.json(r.rows[0]);
});

operationsRouter.put("/works/:id/scope",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `INSERT INTO work_sales_scope
     (work_id,proposal_description,sold_services,mentioned_materials,special_conditions,exclusions,payment_terms,informed_deadline,proposal_version,seller_notes)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT(work_id) DO UPDATE SET
      proposal_description=EXCLUDED.proposal_description,sold_services=EXCLUDED.sold_services,
      mentioned_materials=EXCLUDED.mentioned_materials,special_conditions=EXCLUDED.special_conditions,
      exclusions=EXCLUDED.exclusions,payment_terms=EXCLUDED.payment_terms,informed_deadline=EXCLUDED.informed_deadline,
      proposal_version=EXCLUDED.proposal_version,seller_notes=EXCLUDED.seller_notes
     RETURNING *`,
    [String(req.params.id),b.proposal_description||null,b.sold_services||null,b.mentioned_materials||null,b.special_conditions||null,
     b.exclusions||null,b.payment_terms||null,b.informed_deadline||null,b.proposal_version||null,b.seller_notes||null]
  );
  await addHistory(String(req.params.id),req.user?.id,"Escopo vendido atualizado");
  res.json(r.rows[0]);
});

operationsRouter.put("/works/:id/plan",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `INSERT INTO technical_plans
     (work_id,environment,system_name,color,leaves_count,height,total_width,openings_count,parking_side,opening_direction,
      current_condition,work_needs,execution_safety,service_specific,technical_summary,review_status,review_notes,updated_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15,$16,$17,$18)
     ON CONFLICT(work_id) DO UPDATE SET
      environment=EXCLUDED.environment,system_name=EXCLUDED.system_name,color=EXCLUDED.color,
      leaves_count=EXCLUDED.leaves_count,height=EXCLUDED.height,total_width=EXCLUDED.total_width,
      openings_count=EXCLUDED.openings_count,parking_side=EXCLUDED.parking_side,
      opening_direction=EXCLUDED.opening_direction,current_condition=EXCLUDED.current_condition,
      work_needs=EXCLUDED.work_needs,execution_safety=EXCLUDED.execution_safety,
      service_specific=EXCLUDED.service_specific,technical_summary=EXCLUDED.technical_summary,
      review_status=EXCLUDED.review_status,review_notes=EXCLUDED.review_notes,updated_by=EXCLUDED.updated_by,
      updated_at=NOW()
     RETURNING *`,
    [String(req.params.id),b.environment||null,b.system_name||null,b.color||null,b.leaves_count||null,b.height||null,
     b.total_width||null,b.openings_count||null,b.parking_side||null,b.opening_direction||null,
     JSON.stringify(b.current_condition||{}),JSON.stringify(b.work_needs||{}),JSON.stringify(b.execution_safety||{}),
     JSON.stringify(b.service_specific||{}),b.technical_summary||null,b.review_status||"draft",b.review_notes||null,req.user?.id]
  );
  await addHistory(String(req.params.id),req.user?.id,"Planejamento técnico atualizado",b.review_status||"draft");
  res.json(r.rows[0]);
});

operationsRouter.post("/works/:id/glass",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `INSERT INTO glass_items
     (work_id,environment,identification,glass_type,thickness,color,width,height,quantity,processing,drawing_notes,
      drilling,cutout,side,tempered,polished,supplier_id,request_date,order_number,expected_date,received,checked,divergence,checked_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING *`,
    [String(req.params.id),b.environment||null,b.identification||null,b.glass_type||null,b.thickness||null,b.color||null,
     b.width||null,b.height||null,Number(b.quantity||1),b.processing||null,b.drawing_notes||null,b.drilling||null,
     b.cutout||null,b.side||null,b.tempered!==false,Boolean(b.polished),b.supplier_id||null,b.request_date||null,
     b.order_number||null,b.expected_date||null,Boolean(b.received),Boolean(b.checked),b.divergence||null,b.checked_by||null]
  );
  await addHistory(String(req.params.id),req.user?.id,"Vidro adicionado",b.identification||"");
  res.status(201).json(r.rows[0]);
});

operationsRouter.post("/works/:id/materials",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `INSERT INTO work_operational_materials
     (work_id,product_id,free_text_name,category,model,system_name,color,measurement,required_quantity,origin,status,responsible_name,notes)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [String(req.params.id),b.product_id||null,b.free_text_name||null,b.category||null,b.model||null,b.system_name||null,
     b.color||null,b.measurement||null,Number(b.required_quantity||0),b.origin||"buy",b.status||"to_define",
     b.responsible_name||null,b.notes||null]
  );
  await addHistory(String(req.params.id),req.user?.id,"Material adicionado",b.free_text_name||b.product_id||"");
  res.status(201).json(r.rows[0]);
});

operationsRouter.put("/materials/:id/status",async(req:AuthRequest,res)=>{
  const r=await pool.query(
    "UPDATE work_operational_materials SET status=$1 WHERE id=$2 RETURNING *",
    [req.body?.status,String(req.params.id)]
  );
  if(!r.rowCount)return res.status(404).json({message:"Material não encontrado."});
  await addHistory(r.rows[0].work_id,req.user?.id,"Status do material atualizado",req.body?.status);
  res.json(r.rows[0]);
});

operationsRouter.get("/purchases",async(req,res)=>{
  const r=await pool.query(
    `SELECT pr.*,s.name supplier_name,COUNT(pi.id)::int item_count
     FROM operational_purchase_requests pr
     LEFT JOIN suppliers s ON s.id=pr.supplier_id
     LEFT JOIN operational_purchase_items pi ON pi.request_id=pr.id
     GROUP BY pr.id,s.name ORDER BY pr.created_at DESC`
  );
  res.json(r.rows);
});

operationsRouter.post("/purchases",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const r=await client.query(
      `INSERT INTO operational_purchase_requests
       (request_number,supplier_id,requester_name,buyer_name,status,amount,freight,expected_date,payment_terms,receipt_document,supplier_order_number,notes)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [b.request_number||null,b.supplier_id||null,b.requester_name||null,b.buyer_name||null,b.status||"open",
       Number(b.amount||0),Number(b.freight||0),b.expected_date||null,b.payment_terms||null,b.receipt_document||null,
       b.supplier_order_number||null,b.notes||null]
    );
    for(const item of b.items||[]){
      await client.query(
        `INSERT INTO operational_purchase_items
         (request_id,work_id,material_id,description,quantity,unit_cost)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [r.rows[0].id,item.work_id,item.material_id||null,item.description,Number(item.quantity),Number(item.unit_cost||0)]
      );
      await addHistory(item.work_id,req.user?.id,"Solicitação de compra criada",b.request_number||r.rows[0].id);
    }
    await client.query("COMMIT");
    res.status(201).json(r.rows[0]);
  }catch(e){
    await client.query("ROLLBACK");
    console.error(e);
    res.status(500).json({message:"Erro ao criar solicitação de compra."});
  }finally{client.release();}
});

operationsRouter.get("/receiving-separation",async(_req,res)=>{
  const purchases=await pool.query(
    `SELECT pi.*,pr.request_number,pr.status purchase_status,w.work_number,w.name work_name,
            rc.result,rc.divergence_description
     FROM operational_purchase_items pi
     JOIN operational_purchase_requests pr ON pr.id=pi.request_id
     JOIN works w ON w.id=pi.work_id
     LEFT JOIN receiving_checks rc ON rc.purchase_item_id=pi.id
     ORDER BY pr.expected_date NULLS LAST,pr.created_at`
  );
  const separation=await pool.query(
    `SELECT wom.*,w.work_number,w.name work_name,sc.checked,sc.separated,sc.loaded
     FROM work_operational_materials wom
     JOIN works w ON w.id=wom.work_id
     LEFT JOIN separation_checks sc ON sc.material_id=wom.id
     ORDER BY COALESCE(w.scheduled_date,w.planned_date) NULLS LAST,w.work_number`
  );
  res.json({purchases:purchases.rows,separation:separation.rows});
});

operationsRouter.put("/separation/:materialId",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const material=await pool.query("SELECT work_id FROM work_operational_materials WHERE id=$1",[String(req.params.materialId)]);
  if(!material.rowCount)return res.status(404).json({message:"Material não encontrado."});
  const r=await pool.query(
    `INSERT INTO separation_checks(work_id,material_id,checked,separated,loaded,notes)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(work_id,material_id) DO UPDATE SET
      checked=EXCLUDED.checked,separated=EXCLUDED.separated,loaded=EXCLUDED.loaded,
      notes=EXCLUDED.notes,updated_at=NOW()
     RETURNING *`,
    [material.rows[0].work_id,String(req.params.materialId),Boolean(b.checked),Boolean(b.separated),Boolean(b.loaded),b.notes||null]
  );
  await addHistory(material.rows[0].work_id,req.user?.id,"Conferência/separação atualizada",JSON.stringify(b));
  res.json(r.rows[0]);
});

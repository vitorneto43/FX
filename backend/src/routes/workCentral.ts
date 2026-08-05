import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const workCentralRouter = Router();
workCentralRouter.use(authRequired);

async function addHistory(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(
    `INSERT INTO work_history(work_id,user_id,action,details)
     VALUES($1,$2,$3,$4)`,
    [workId,userId||null,action,details||null]
  );
}

async function syncWorkTasks(workId:string){
  const work=await pool.query(
    `SELECT * FROM work_central_summary WHERE id=$1`,
    [workId]
  );
  if(!work.rowCount)return;

  const w=work.rows[0];

  const rules=[
    {
      key:"no_services",
      enabled:Number(w.service_count)===0,
      type:"services",
      title:"Adicionar serviços à obra",
      description:"A obra ainda não possui serviços cadastrados.",
      origin_module:"services",
      priority:"high"
    },
    {
      key:"planning_incomplete",
      enabled:w.operational_stage==="planning",
      type:"planning",
      title:"Concluir planejamento técnico",
      description:"A obra ainda está na etapa de planejamento.",
      origin_module:"planning",
      priority:"high"
    },
    {
      key:"glass_to_order",
      enabled:Number(w.glass_to_order_count)>0,
      type:"glass",
      title:"Pedir vidros",
      description:`${w.glass_to_order_count} vidro(s) ainda não foram pedidos.`,
      origin_module:"materials",
      priority:"high"
    },
    {
      key:"materials_incomplete",
      enabled:Number(w.incomplete_material_count)>0,
      type:"materials",
      title:"Resolver materiais pendentes",
      description:`${w.incomplete_material_count} material(is) ainda precisam de ação.`,
      origin_module:"materials",
      priority:"high"
    },
    {
      key:"purchase_pending",
      enabled:Number(w.pending_purchase_count)>0,
      type:"purchases",
      title:"Concluir solicitações de compra",
      description:`${w.pending_purchase_count} solicitação(ões) de compra estão pendentes.`,
      origin_module:"purchases",
      priority:"normal"
    }
  ];

  for(const rule of rules){
    if(rule.enabled){
      await pool.query(
        `INSERT INTO operational_tasks
          (work_id,task_type,title,description,responsible_name,due_date,
           priority,status,source,source_key,origin_module)
         VALUES($1,$2,$3,$4,$5,$6,$7,'open','automatic',$8,$9)
         ON CONFLICT(work_id,source_key) DO UPDATE SET
          description=EXCLUDED.description,
          responsible_name=EXCLUDED.responsible_name,
          due_date=EXCLUDED.due_date,
          priority=EXCLUDED.priority,
          status=CASE
            WHEN operational_tasks.status='resolved' THEN 'open'
            ELSE operational_tasks.status
          END,
          updated_at=NOW()`,
        [
          workId,
          rule.type,
          rule.title,
          rule.description,
          w.responsible_name||null,
          w.scheduled_date||w.planned_date||null,
          rule.priority,
          rule.key,
          rule.origin_module
        ]
      );
    }else{
      await pool.query(
        `UPDATE operational_tasks
         SET status='resolved',resolved_at=NOW(),updated_at=NOW()
         WHERE work_id=$1 AND source='automatic' AND source_key=$2
           AND status<>'resolved'`,
        [workId,rule.key]
      );
    }
  }
}

workCentralRouter.get("/",async(_req,res)=>{
  const works=await pool.query(
    `SELECT * FROM work_central_summary
     ORDER BY COALESCE(scheduled_date,planned_date) NULLS LAST,work_number`
  );
  res.json(works.rows);
});

workCentralRouter.get("/:workId",async(req,res)=>{
  await syncWorkTasks(req.params.workId);

  const work=await pool.query(
    `SELECT * FROM work_central_summary WHERE id=$1`,
    [req.params.workId]
  );
  if(!work.rowCount){
    return res.status(404).json({message:"Obra não encontrada."});
  }

  const [services,tasks,materials,glass,purchases,documents,history]=await Promise.all([
    pool.query(
      `SELECT * FROM work_service_summary
       WHERE work_id=$1 ORDER BY created_at`,
      [req.params.workId]
    ),
    pool.query(
      `SELECT t.*,s.service_type,s.environment
       FROM operational_tasks t
       LEFT JOIN work_services s ON s.id=t.service_id
       WHERE t.work_id=$1
       ORDER BY
         CASE t.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
         t.due_date NULLS LAST,t.created_at`,
      [req.params.workId]
    ),
    pool.query(
      `SELECT m.*,s.service_type,s.environment
       FROM work_operational_materials m
       LEFT JOIN work_services s ON s.id=m.service_id
       WHERE m.work_id=$1 ORDER BY m.created_at`,
      [req.params.workId]
    ),
    pool.query(
      `SELECT g.*,s.service_type
       FROM glass_items g
       LEFT JOIN work_services s ON s.id=g.service_id
       WHERE g.work_id=$1 ORDER BY g.created_at`,
      [req.params.workId]
    ),
    pool.query(
      `SELECT * FROM procurement_requests
       WHERE work_id=$1 ORDER BY created_at DESC`,
      [req.params.workId]
    ),
    pool.query(
      `SELECT id,title,category,original_name,version,created_at
       FROM project_documents
       WHERE work_id=$1 ORDER BY created_at DESC`,
      [req.params.workId]
    ),
    pool.query(
      `SELECT h.*,u.name user_name
       FROM work_history h
       LEFT JOIN users u ON u.id=h.user_id
       WHERE h.work_id=$1 ORDER BY h.created_at DESC`,
      [req.params.workId]
    )
  ]);

  res.json({
    work:work.rows[0],
    services:services.rows,
    tasks:tasks.rows,
    materials:materials.rows,
    glass:glass.rows,
    purchases:purchases.rows,
    documents:documents.rows,
    history:history.rows
  });
});

workCentralRouter.post("/:workId/services",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.service_type||!b.environment){
    return res.status(400).json({message:"Tipo de serviço e ambiente são obrigatórios."});
  }

  const r=await pool.query(
    `INSERT INTO work_services
      (work_id,service_type,environment,description,technical_responsible,status,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [
      req.params.workId,
      b.service_type,
      b.environment,
      b.description||null,
      b.technical_responsible||null,
      b.status||"awaiting_planning",
      req.user?.id
    ]
  );

  await addHistory(
    req.params.workId,
    req.user?.id,
    "Serviço adicionado",
    `${b.service_type} — ${b.environment}`
  );

  await syncWorkTasks(req.params.workId);
  res.status(201).json(r.rows[0]);
});

workCentralRouter.put("/services/:serviceId",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `UPDATE work_services SET
      service_type=COALESCE($1,service_type),
      environment=COALESCE($2,environment),
      description=COALESCE($3,description),
      technical_responsible=COALESCE($4,technical_responsible),
      status=COALESCE($5,status),
      updated_at=NOW()
     WHERE id=$6
     RETURNING *`,
    [
      b.service_type||null,
      b.environment||null,
      b.description||null,
      b.technical_responsible||null,
      b.status||null,
      req.params.serviceId
    ]
  );

  if(!r.rowCount){
    return res.status(404).json({message:"Serviço não encontrado."});
  }

  await addHistory(
    r.rows[0].work_id,
    req.user?.id,
    "Serviço atualizado",
    `${r.rows[0].service_type} — ${r.rows[0].environment}`
  );

  await syncWorkTasks(r.rows[0].work_id);
  res.json(r.rows[0]);
});

workCentralRouter.post("/:workId/tasks",async(req:AuthRequest,res)=>{
  const b=req.body??{};

  if(!b.task_type||!b.title){
    return res.status(400).json({message:"Tipo e título são obrigatórios."});
  }

  const r=await pool.query(
    `INSERT INTO operational_tasks
      (work_id,service_id,task_type,title,description,responsible_name,due_date,
       priority,status,source,origin_module,origin_record_id,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual',$10,$11,$12)
     RETURNING *`,
    [
      req.params.workId,
      b.service_id||null,
      b.task_type,
      b.title,
      b.description||null,
      b.responsible_name||null,
      b.due_date||null,
      b.priority||"normal",
      b.status||"open",
      b.origin_module||null,
      b.origin_record_id||null,
      req.user?.id
    ]
  );

  await addHistory(
    req.params.workId,
    req.user?.id,
    "Pendência criada",
    b.title
  );

  res.status(201).json(r.rows[0]);
});

workCentralRouter.put("/tasks/:taskId",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `UPDATE operational_tasks SET
      title=COALESCE($1,title),
      description=COALESCE($2,description),
      responsible_name=COALESCE($3,responsible_name),
      due_date=COALESCE($4,due_date),
      priority=COALESCE($5,priority),
      status=COALESCE($6,status),
      resolved_by=CASE WHEN $6='resolved' THEN $7 ELSE resolved_by END,
      resolved_at=CASE WHEN $6='resolved' THEN NOW() ELSE resolved_at END,
      updated_at=NOW()
     WHERE id=$8
     RETURNING *`,
    [
      b.title||null,
      b.description||null,
      b.responsible_name||null,
      b.due_date||null,
      b.priority||null,
      b.status||null,
      req.user?.id,
      req.params.taskId
    ]
  );

  if(!r.rowCount){
    return res.status(404).json({message:"Pendência não encontrada."});
  }

  await addHistory(
    r.rows[0].work_id,
    req.user?.id,
    "Pendência atualizada",
    `${r.rows[0].title} — ${r.rows[0].status}`
  );

  res.json(r.rows[0]);
});

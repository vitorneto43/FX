import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const operationalPanelRouter = Router();
operationalPanelRouter.use(authRequired);

const stageOrder=[
  "planning","review","purchases","awaiting_delivery","conference",
  "separation","ready_to_schedule","scheduled","execution","completed"
];

async function syncAutomaticTasks(){
  await pool.query(`
    INSERT INTO operational_tasks
      (work_id,task_type,title,description,responsible_name,due_date,priority,status,source,source_key)
    SELECT id,'planning','Concluir planejamento técnico',
      'A obra ainda não possui planejamento técnico preenchido.',
      responsible_name,COALESCE(scheduled_date,planned_date),
      CASE
        WHEN COALESCE(scheduled_date,planned_date)<=CURRENT_DATE+2 THEN 'critical'
        WHEN COALESCE(scheduled_date,planned_date)<=CURRENT_DATE+5 THEN 'high'
        ELSE 'normal'
      END,
      'open','automatic','missing_plan'
    FROM operational_panel_works
    WHERE operational_stage='planning' AND plan_exists=FALSE
    ON CONFLICT(work_id,source_key) DO UPDATE SET
      due_date=EXCLUDED.due_date,
      priority=EXCLUDED.priority,
      status=CASE WHEN operational_tasks.status='resolved' THEN 'open' ELSE operational_tasks.status END,
      updated_at=NOW()
  `);

  await pool.query(`
    INSERT INTO operational_tasks
      (work_id,task_type,title,description,responsible_name,due_date,priority,status,source,source_key)
    SELECT id,'review','Revisar planejamento técnico',
      'O planejamento existe, mas ainda não está aprovado.',
      responsible_name,COALESCE(scheduled_date,planned_date),
      CASE
        WHEN COALESCE(scheduled_date,planned_date)<=CURRENT_DATE+2 THEN 'critical'
        WHEN COALESCE(scheduled_date,planned_date)<=CURRENT_DATE+5 THEN 'high'
        ELSE 'normal'
      END,
      'open','automatic','plan_not_approved'
    FROM operational_panel_works
    WHERE operational_stage='review' AND plan_approved=FALSE
    ON CONFLICT(work_id,source_key) DO UPDATE SET
      due_date=EXCLUDED.due_date,priority=EXCLUDED.priority,updated_at=NOW()
  `);

  await pool.query(`
    INSERT INTO operational_tasks
      (work_id,task_type,title,description,responsible_name,due_date,priority,status,source,source_key)
    SELECT id,'materials','Resolver pendências de materiais',
      open_tasks||' pendência(s) operacional(is) aberta(s).',
      responsible_name,COALESCE(scheduled_date,planned_date),
      CASE WHEN critical_tasks>0 THEN 'critical'
           WHEN COALESCE(scheduled_date,planned_date)<=CURRENT_DATE+5 THEN 'high'
           ELSE 'normal' END,
      'open','automatic','open_operational_pending'
    FROM operational_panel_works
    WHERE has_open_pending=TRUE
    ON CONFLICT(work_id,source_key) DO UPDATE SET
      description=EXCLUDED.description,due_date=EXCLUDED.due_date,
      priority=EXCLUDED.priority,updated_at=NOW()
  `);

  await pool.query(`
    UPDATE operational_tasks t SET status='resolved',resolved_at=NOW(),updated_at=NOW()
    WHERE t.source='automatic' AND t.status<>'resolved' AND (
      (t.source_key='missing_plan' AND EXISTS(
        SELECT 1 FROM operational_panel_works w WHERE w.id=t.work_id AND w.plan_exists=TRUE
      ))
      OR
      (t.source_key='plan_not_approved' AND EXISTS(
        SELECT 1 FROM operational_panel_works w WHERE w.id=t.work_id AND w.plan_approved=TRUE
      ))
      OR
      (t.source_key='open_operational_pending' AND EXISTS(
        SELECT 1 FROM operational_panel_works w WHERE w.id=t.work_id AND w.has_open_pending=FALSE
      ))
    )
  `);
}

function getBlockReasons(work:any,toStage:string){
  const reasons:string[]=[];
  if(toStage==="review" && !work.plan_exists) reasons.push("Planejamento técnico não preenchido.");
  if(toStage==="purchases" && !work.plan_approved) reasons.push("Planejamento técnico ainda não aprovado.");
  if(toStage==="awaiting_delivery" && !work.purchase_created) reasons.push("Nenhum pedido de compra foi criado.");
  if(toStage==="conference" && !work.materials_received) reasons.push("Existem materiais ainda não recebidos.");
  if(toStage==="separation" && !work.materials_checked) reasons.push("Existem materiais ainda não conferidos.");
  if(toStage==="ready_to_schedule" && !work.materials_separated) reasons.push("Existem materiais ainda não separados.");
  if(toStage==="scheduled" && !work.scheduled_date) reasons.push("A obra não possui data agendada.");
  if(toStage==="execution" && work.release_status!=="released") reasons.push("A obra ainda não foi liberada.");
  if(toStage==="completed" && (work.has_open_pending || Number(work.open_tasks)>0)) reasons.push("Existem pendências abertas.");
  return reasons;
}

operationalPanelRouter.get("/",async(req,res)=>{
  await syncAutomaticTasks();

  const {stage,responsible,priority,status,due_until}=req.query;
  const params:any[]=[];
  const filters:string[]=[];
  if(stage){params.push(stage);filters.push(`w.operational_stage=$${params.length}`);}
  if(responsible){params.push(`%${responsible}%`);filters.push(`COALESCE(t.responsible_name,w.responsible_name,'') ILIKE $${params.length}`);}
  if(priority){params.push(priority);filters.push(`t.priority=$${params.length}`);}
  if(status){params.push(status);filters.push(`t.status=$${params.length}`);}
  if(due_until){params.push(due_until);filters.push(`t.due_date<=$${params.length}`);}
  const where=filters.length?`WHERE ${filters.join(" AND ")}`:"";

  const counts=await pool.query(`
    SELECT
      COUNT(*) FILTER(WHERE status='open')::int AS open,
      COUNT(*) FILTER(WHERE status='in_progress')::int AS in_progress,
      COUNT(*) FILTER(WHERE status='blocked')::int AS blocked,
      COUNT(*) FILTER(WHERE priority='critical' AND status IN('open','in_progress','blocked'))::int AS critical,
      COUNT(*) FILTER(WHERE due_date<CURRENT_DATE AND status IN('open','in_progress','blocked'))::int AS overdue
    FROM operational_tasks
  `);

  const tasks=await pool.query(`
    SELECT t.*,w.work_number,w.name work_name,c.name client_name,w.operational_stage
    FROM operational_tasks t
    JOIN works w ON w.id=t.work_id
    LEFT JOIN clients c ON c.id=w.client_id
    ${where}
    ORDER BY
      CASE t.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
      t.due_date NULLS LAST,t.created_at
  `,params);

  const works=await pool.query(`
    SELECT * FROM operational_panel_works
    ORDER BY COALESCE(scheduled_date,planned_date) NULLS LAST,work_number
  `);

  const upcoming=await pool.query(`
    SELECT * FROM operational_panel_works
    WHERE COALESCE(scheduled_date,planned_date) IS NOT NULL
      AND COALESCE(scheduled_date,planned_date)>=CURRENT_DATE
    ORDER BY COALESCE(scheduled_date,planned_date)
    LIMIT 15
  `);

  res.json({counts:counts.rows[0],tasks:tasks.rows,works:works.rows,upcoming:upcoming.rows});
});

operationalPanelRouter.post("/tasks",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.work_id||!b.task_type||!b.title){
    return res.status(400).json({message:"Obra, tipo e título são obrigatórios."});
  }
  const r=await pool.query(`
    INSERT INTO operational_tasks
      (work_id,task_type,title,description,responsible_name,due_date,priority,status,source,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,'manual',$9)
    RETURNING *
  `,[b.work_id,b.task_type,b.title,b.description||null,b.responsible_name||null,
     b.due_date||null,b.priority||"normal",b.status||"open",req.user?.id]);
  res.status(201).json(r.rows[0]);
});

operationalPanelRouter.put("/tasks/:id",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(`
    UPDATE operational_tasks SET
      title=COALESCE($1,title),
      description=COALESCE($2,description),
      responsible_name=COALESCE($3,responsible_name),
      due_date=COALESCE($4,due_date),
      priority=COALESCE($5,priority),
      status=COALESCE($6,status),
      resolved_by=CASE WHEN $6='resolved' THEN $7 ELSE resolved_by END,
      resolved_at=CASE WHEN $6='resolved' THEN NOW() ELSE resolved_at END,
      updated_at=NOW()
    WHERE id=$8 RETURNING *
  `,[b.title||null,b.description||null,b.responsible_name||null,b.due_date||null,
     b.priority||null,b.status||null,req.user?.id,req.params.id]);
  if(!r.rowCount)return res.status(404).json({message:"Pendência não encontrada."});
  res.json(r.rows[0]);
});

operationalPanelRouter.post("/works/:id/move",async(req:AuthRequest,res)=>{
  const {to_stage}=req.body??{};
  if(!stageOrder.includes(to_stage)){
    return res.status(400).json({message:"Etapa de destino inválida."});
  }

  const r=await pool.query(`SELECT * FROM operational_panel_works WHERE id=$1`,[req.params.id]);
  if(!r.rowCount)return res.status(404).json({message:"Obra não encontrada."});

  const work=r.rows[0];
  const currentIndex=stageOrder.indexOf(work.operational_stage);
  const targetIndex=stageOrder.indexOf(to_stage);

  if(targetIndex>currentIndex+1){
    return res.status(409).json({
      message:"Movimentação bloqueada.",
      reasons:["Não é permitido pular macroetapas."]
    });
  }

  const reasons=getBlockReasons(work,to_stage);
  if(reasons.length){
    return res.status(409).json({message:"Movimentação bloqueada.",reasons});
  }

  const updated=await pool.query(`
    UPDATE works SET operational_stage=$1 WHERE id=$2 RETURNING *
  `,[to_stage,req.params.id]);

  await pool.query(`
    INSERT INTO work_history(work_id,user_id,action,details)
    VALUES($1,$2,'Movimentação no Kanban',$3)
  `,[req.params.id,req.user?.id,`${work.operational_stage} → ${to_stage}`]);

  res.json(updated.rows[0]);
});

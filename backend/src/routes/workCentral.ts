import { Router } from "express";
import { pool } from "../lib/db.js";
import { limitReached } from "../lib/companies.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const workCentralRouter = Router();
workCentralRouter.use(authRequired);

type FlowStage="new_work"|"purchases"|"scheduling"|"execution"|"completed";
const FLOW_STAGES:FlowStage[]=["new_work","purchases","scheduling","execution","completed"];

async function addHistory(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(
    `INSERT INTO work_history(work_id,user_id,action,details) VALUES($1,$2,$3,$4)`,
    [workId,userId||null,action,details||null]
  );
}

async function ensureWorkV9Data(workId:string){
  await pool.query(
    `INSERT INTO work_checklist_items(work_id,template_item_id,stage,item_key,label,position,required)
     SELECT $1,t.id,t.stage,t.item_key,t.label,t.position,t.required
     FROM work_checklist_template_items t
     WHERE t.active=TRUE AND EXISTS(SELECT 1 FROM works WHERE id=$1)
     ON CONFLICT(work_id,item_key) DO NOTHING`,
    [workId]
  );

  await pool.query(
    `INSERT INTO work_technical_specs(work_id,field_key,field_label,position)
     SELECT $1,x.field_key,x.field_label,x.position
     FROM (VALUES
       ('system_type','Tipo do sistema',10),
       ('leaf_count','Quantidade de folhas',20),
       ('color','Cor',30),
       ('glass_type','Tipo do vidro',40),
       ('thickness','Espessura',50),
       ('roller_model','Modelo da roldana',60),
       ('lock_model','Modelo da fechadura',70),
       ('parking','Estacionamentos',80),
       ('silicone','Silicone utilizado',90),
       ('profile','Perfil utilizado',100)
     ) AS x(field_key,field_label,position)
     WHERE EXISTS(SELECT 1 FROM works WHERE id=$1)
     ON CONFLICT(work_id,field_key) DO NOTHING`,
    [workId]
  );
}

async function syncWorkTasks(workId:string){
  const work=await pool.query(`SELECT * FROM work_central_summary WHERE id=$1`,[workId]);
  if(!work.rowCount)return;
  const w=work.rows[0];

  const rules=[
    {key:"no_services",enabled:Number(w.service_count)===0,type:"services",title:"Adicionar serviços à obra",description:"A obra ainda não possui serviços cadastrados.",origin_module:"services",priority:"high"},
    {key:"glass_to_order",enabled:Number(w.glass_to_order_count)>0,type:"glass",title:"Pedir vidros",description:`${w.glass_to_order_count} vidro(s) ainda não foram pedidos.`,origin_module:"materials",priority:"high"},
    {key:"materials_incomplete",enabled:Number(w.incomplete_material_count)>0,type:"materials",title:"Resolver materiais pendentes",description:`${w.incomplete_material_count} material(is) ainda precisam de ação.`,origin_module:"materials",priority:"high"},
    {key:"purchase_pending",enabled:Number(w.pending_purchase_count)>0,type:"purchases",title:"Concluir solicitações de compra",description:`${w.pending_purchase_count} solicitação(ões) de compra estão pendentes.`,origin_module:"purchases",priority:"normal"}
  ];

  for(const rule of rules){
    if(rule.enabled){
      await pool.query(
        `INSERT INTO operational_tasks
          (work_id,task_type,title,description,responsible_name,due_date,priority,status,source,source_key,origin_module)
         VALUES($1,$2,$3,$4,$5,$6,$7,'open','automatic',$8,$9)
         ON CONFLICT(work_id,source_key) DO UPDATE SET
          description=EXCLUDED.description,responsible_name=EXCLUDED.responsible_name,
          due_date=EXCLUDED.due_date,priority=EXCLUDED.priority,
          status=CASE WHEN operational_tasks.status='resolved' THEN 'open' ELSE operational_tasks.status END,
          updated_at=NOW()`,
        [workId,rule.type,rule.title,rule.description,w.responsible_name||null,w.scheduled_date||w.planned_date||null,rule.priority,rule.key,rule.origin_module]
      );
    }else{
      await pool.query(
        `UPDATE operational_tasks SET status='resolved',resolved_at=NOW(),updated_at=NOW()
         WHERE work_id=$1 AND source='automatic' AND source_key=$2 AND status<>'resolved'`,
        [workId,rule.key]
      );
    }
  }
}

workCentralRouter.get("/",async(_req,res)=>{
  const works=await pool.query(
    `SELECT * FROM work_central_summary
     ORDER BY CASE flow_stage
       WHEN 'new_work' THEN 1 WHEN 'purchases' THEN 2 WHEN 'scheduling' THEN 3
       WHEN 'execution' THEN 4 ELSE 5 END,
       COALESCE(scheduled_date,planned_date) NULLS LAST,work_number`
  );
  res.json(works.rows);
});

// Integração simples para CRM: recebe os dados do negócio ganho e cria a Obra.
workCentralRouter.post("/from-deal",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const newClient=String(b.client_name||"").trim();
  if((!b.client_id&&!newClient)||!b.name){
    return res.status(400).json({message:"Cliente e nome do projeto são obrigatórios."});
  }
  const limit=await limitReached(req.company!.id,"projects");
  if(limit)return res.status(402).json({message:limit});
  const contracted=Math.max(0,Number(b.contracted_value)||0);

  const duplicate=b.crm_number
    ? await pool.query(`SELECT id FROM works WHERE crm_number=$1 LIMIT 1`,[b.crm_number])
    : {rowCount:0,rows:[]} as any;
  if(duplicate.rowCount){
    return res.status(409).json({message:"Já existe uma obra para este negócio do CRM.",work_id:duplicate.rows[0].id});
  }

  const seq=await pool.query(`SELECT COALESCE(MAX(NULLIF(regexp_replace(COALESCE(work_number,''),'\\D','','g'), '')::bigint),0)+1 AS next_no FROM works`);
  const workNumber=b.work_number||String(seq.rows[0].next_no).padStart(4,"0");

  // Cliente novo pode ser cadastrado junto com o projeto.
  const clientId=b.client_id||(await pool.query(
    `INSERT INTO clients(name,phone) VALUES($1,$2) RETURNING id`,[newClient,b.client_phone||null])).rows[0].id;

  const r=await pool.query(
    `INSERT INTO works
      (work_number,name,client_id,address,operational_stage,flow_stage,
       responsible_name,technical_manager,planned_date,sale_date,crm_number,crm_title,crm_link,priority,contracted_value)
     VALUES($1,$2,$3,$4,'planning','new_work',$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [workNumber,b.name,clientId,b.address||null,b.responsible_name||null,b.technical_manager||b.responsible_name||null,b.expected_date||null,b.sale_date||new Date().toISOString().slice(0,10),b.crm_number||null,b.crm_title||b.name,b.crm_link||null,b.priority||"normal",contracted]
  );

  if(contracted>0){
    await pool.query(`INSERT INTO work_financial_profiles_v15(work_id,contract_value,updated_by) VALUES($1,$2,$3)`,[r.rows[0].id,contracted,req.user?.id||null]);
  }
  await ensureWorkV9Data(r.rows[0].id);
  await addHistory(r.rows[0].id,req.user?.id,"Obra criada",b.crm_number?`Criada automaticamente a partir do negócio CRM ${b.crm_number}.`:"Projeto criado no FX.");
  await pool.query(
    `INSERT INTO work_stage_history(work_id,from_stage,to_stage,reason,changed_by)
     VALUES($1,NULL,'new_work','Obra criada após fechamento da venda',$2)`,
    [r.rows[0].id,req.user?.id||null]
  );
  res.status(201).json(r.rows[0]);
});

workCentralRouter.get("/:workId",async(req,res)=>{
  await ensureWorkV9Data(String(req.params.workId));
  await syncWorkTasks(String(req.params.workId));

  const work=await pool.query(`SELECT * FROM work_central_summary WHERE id=$1`,[String(req.params.workId)]);
  if(!work.rowCount)return res.status(404).json({message:"Obra não encontrada."});

  const [services,tasks,materials,glass,purchases,documents,history,checklist,specs,photos,stageHistory]=await Promise.all([
    pool.query(`SELECT * FROM work_service_summary WHERE work_id=$1 ORDER BY service_type,environment`,[String(req.params.workId)]),
    pool.query(`SELECT t.*,s.service_type,s.environment FROM operational_tasks t LEFT JOIN work_services s ON s.id=t.service_id WHERE t.work_id=$1 ORDER BY CASE t.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,t.due_date NULLS LAST,t.created_at`,[String(req.params.workId)]),
    pool.query(`SELECT m.*,s.service_type,s.environment FROM work_operational_materials m LEFT JOIN work_services s ON s.id=m.service_id WHERE m.work_id=$1 ORDER BY m.created_at`,[String(req.params.workId)]),
    pool.query(`SELECT g.*,s.service_type FROM glass_items g LEFT JOIN work_services s ON s.id=g.service_id WHERE g.work_id=$1 ORDER BY g.created_at`,[String(req.params.workId)]),
    pool.query(`SELECT * FROM procurement_requests WHERE work_id=$1 ORDER BY created_at DESC`,[String(req.params.workId)]),
    pool.query(`SELECT id,title,category,original_name,version,created_at FROM project_documents WHERE work_id=$1 ORDER BY created_at DESC`,[String(req.params.workId)]),
    pool.query(`SELECT h.*,u.name user_name FROM work_history h LEFT JOIN users u ON u.id=h.user_id WHERE h.work_id=$1 ORDER BY h.created_at DESC`,[String(req.params.workId)]),
    pool.query(`SELECT ci.*,u.name completed_by_name FROM work_checklist_items ci LEFT JOIN users u ON u.id=ci.completed_by WHERE ci.work_id=$1 ORDER BY CASE ci.stage WHEN 'new_work' THEN 1 WHEN 'purchases' THEN 2 WHEN 'scheduling' THEN 3 WHEN 'execution' THEN 4 ELSE 5 END,ci.position`,[String(req.params.workId)]),
    pool.query(`SELECT * FROM work_technical_specs WHERE work_id=$1 ORDER BY position,field_label`,[String(req.params.workId)]),
    pool.query(`SELECT p.*,u.name uploaded_by_name FROM work_photos p LEFT JOIN users u ON u.id=p.uploaded_by WHERE p.work_id=$1 ORDER BY p.created_at DESC`,[String(req.params.workId)]),
    pool.query(`SELECT sh.*,u.name changed_by_name FROM work_stage_history sh LEFT JOIN users u ON u.id=sh.changed_by WHERE sh.work_id=$1 ORDER BY sh.created_at DESC`,[String(req.params.workId)])
  ]);

  res.json({work:work.rows[0],services:services.rows,tasks:tasks.rows,materials:materials.rows,glass:glass.rows,purchases:purchases.rows,documents:documents.rows,history:history.rows,checklist:checklist.rows,specs:specs.rows,photos:photos.rows,stageHistory:stageHistory.rows});
});

workCentralRouter.put("/:workId/stage",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const toStage=b.stage as FlowStage;
  if(!FLOW_STAGES.includes(toStage))return res.status(400).json({message:"Etapa inválida."});

  await ensureWorkV9Data(String(req.params.workId));
  const current=await pool.query(`SELECT flow_stage FROM works WHERE id=$1`,[String(req.params.workId)]);
  if(!current.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  const fromStage=current.rows[0].flow_stage as FlowStage;
  if(fromStage===toStage)return res.json({flow_stage:toStage});

  const fromIndex=FLOW_STAGES.indexOf(fromStage);
  const toIndex=FLOW_STAGES.indexOf(toStage);
  if(toIndex>fromIndex){
    const pending=await pool.query(
      `SELECT id,label FROM work_checklist_items WHERE work_id=$1 AND stage=$2 AND required=TRUE AND completed=FALSE ORDER BY position`,
      [String(req.params.workId),fromStage]
    );
    if(pending.rowCount){
      return res.status(409).json({message:`Conclua o checklist de ${fromStage} antes de avançar.`,pending:pending.rows});
    }
    if(toIndex>fromIndex+1){
      return res.status(409).json({message:"Avance a obra uma etapa por vez para manter a rastreabilidade."});
    }
  }

  const updated=await pool.query(
    `UPDATE works SET flow_stage=$1::text,completed_at=CASE WHEN $1::text='completed' THEN COALESCE(completed_at,NOW()) ELSE NULL END,updated_at=NOW() WHERE id=$2 RETURNING *`,
    [toStage,String(req.params.workId)]
  );
  await pool.query(`INSERT INTO work_stage_history(work_id,from_stage,to_stage,reason,changed_by) VALUES($1,$2,$3,$4,$5)`,[String(req.params.workId),fromStage,toStage,b.reason||null,req.user?.id||null]);
  await addHistory(String(req.params.workId),req.user?.id,"Etapa da obra alterada",`${fromStage} → ${toStage}${b.reason?` — ${b.reason}`:""}`);
  res.json(updated.rows[0]);
});

workCentralRouter.put("/:workId/waiting",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const reason=String(b.reason||"").trim();
  const r=await pool.query(
    `UPDATE works SET waiting_reason=$1::text,waiting_since=CASE WHEN $1::text IS NULL THEN NULL WHEN waiting_reason IS DISTINCT FROM $1::text OR waiting_since IS NULL THEN NOW() ELSE waiting_since END,updated_at=NOW() WHERE id=$2 RETURNING *`,
    [reason||null,String(req.params.workId)]
  );
  if(!r.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  await addHistory(String(req.params.workId),req.user?.id,reason?"Motivo de espera definido":"Motivo de espera removido",reason||undefined);
  res.json(r.rows[0]);
});

workCentralRouter.put("/checklist/:itemId",async(req:AuthRequest,res)=>{
  const completed=Boolean(req.body?.completed);
  const r=await pool.query(
    `UPDATE work_checklist_items SET completed=$1::boolean,completed_at=CASE WHEN $1 THEN NOW() ELSE NULL END,completed_by=CASE WHEN $1 THEN $2::uuid ELSE NULL END,updated_at=NOW() WHERE id=$3 RETURNING *`,
    [completed,req.user?.id||null,String(req.params.itemId)]
  );
  if(!r.rowCount)return res.status(404).json({message:"Item de checklist não encontrado."});
  await addHistory(r.rows[0].work_id,req.user?.id,completed?"Checklist concluído":"Checklist reaberto",r.rows[0].label);
  res.json(r.rows[0]);
});

workCentralRouter.put("/:workId/specs",async(req:AuthRequest,res)=>{
  const specs=Array.isArray(req.body?.specs)?req.body.specs:[];
  for(const spec of specs){
    if(!spec.field_key)continue;
    await pool.query(
      `INSERT INTO work_technical_specs(work_id,field_key,field_label,field_value,field_type,position,created_by,updated_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$7)
       ON CONFLICT(work_id,field_key) DO UPDATE SET field_label=EXCLUDED.field_label,field_value=EXCLUDED.field_value,field_type=EXCLUDED.field_type,position=EXCLUDED.position,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
      [String(req.params.workId),spec.field_key,spec.field_label||spec.field_key,spec.field_value??null,spec.field_type||"text",Number(spec.position)||0,req.user?.id||null]
    );
  }
  await addHistory(String(req.params.workId),req.user?.id,"Ficha técnica atualizada",`${specs.length} campo(s) processado(s).`);
  const r=await pool.query(`SELECT * FROM work_technical_specs WHERE work_id=$1 ORDER BY position,field_label`,[String(req.params.workId)]);
  res.json(r.rows);
});

workCentralRouter.post("/:workId/photos",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!["before","during","after"].includes(b.category)||!b.file_url){
    return res.status(400).json({message:"Categoria e URL da foto são obrigatórias."});
  }
  const r=await pool.query(
    `INSERT INTO work_photos(work_id,category,file_url,file_name,caption,uploaded_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
    [String(req.params.workId),b.category,b.file_url,b.file_name||null,b.caption||null,req.user?.id||null]
  );
  await addHistory(String(req.params.workId),req.user?.id,"Foto adicionada",`${b.category}${b.caption?` — ${b.caption}`:""}`);
  res.status(201).json(r.rows[0]);
});

workCentralRouter.post("/:workId/services",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.service_type||!b.environment)return res.status(400).json({message:"Tipo de serviço e ambiente são obrigatórios."});
  const r=await pool.query(`INSERT INTO work_services(work_id,service_type,environment,description,technical_responsible,status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[String(req.params.workId),b.service_type,b.environment,b.description||null,b.technical_responsible||null,b.status||"awaiting_planning",req.user?.id]);
  await addHistory(String(req.params.workId),req.user?.id,"Serviço adicionado",`${b.service_type} — ${b.environment}`);
  await syncWorkTasks(String(req.params.workId));
  res.status(201).json(r.rows[0]);
});

workCentralRouter.put("/services/:serviceId",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(`UPDATE work_services SET service_type=COALESCE($1,service_type),environment=COALESCE($2,environment),description=COALESCE($3,description),technical_responsible=COALESCE($4,technical_responsible),status=COALESCE($5,status),updated_at=NOW() WHERE id=$6 RETURNING *`,[b.service_type||null,b.environment||null,b.description||null,b.technical_responsible||null,b.status||null,String(req.params.serviceId)]);
  if(!r.rowCount)return res.status(404).json({message:"Serviço não encontrado."});
  await addHistory(r.rows[0].work_id,req.user?.id,"Serviço atualizado",`${r.rows[0].service_type} — ${r.rows[0].environment}`);
  await syncWorkTasks(r.rows[0].work_id);
  res.json(r.rows[0]);
});

workCentralRouter.post("/:workId/tasks",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.task_type||!b.title)return res.status(400).json({message:"Tipo e título são obrigatórios."});
  const r=await pool.query(`INSERT INTO operational_tasks(work_id,service_id,task_type,title,description,responsible_name,due_date,priority,status,source,origin_module,origin_record_id,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual',$10,$11,$12) RETURNING *`,[String(req.params.workId),b.service_id||null,b.task_type,b.title,b.description||null,b.responsible_name||null,b.due_date||null,b.priority||"normal",b.status||"open",b.origin_module||null,b.origin_record_id||null,req.user?.id]);
  await addHistory(String(req.params.workId),req.user?.id,"Pendência criada",b.title);
  res.status(201).json(r.rows[0]);
});

workCentralRouter.put("/tasks/:taskId",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(`UPDATE operational_tasks SET title=COALESCE($1,title),description=COALESCE($2,description),responsible_name=COALESCE($3,responsible_name),due_date=COALESCE($4,due_date),priority=COALESCE($5,priority),status=COALESCE($6,status),resolved_by=CASE WHEN $6='resolved' THEN $7 ELSE resolved_by END,resolved_at=CASE WHEN $6='resolved' THEN NOW() ELSE resolved_at END,updated_at=NOW() WHERE id=$8 RETURNING *`,[b.title||null,b.description||null,b.responsible_name||null,b.due_date||null,b.priority||null,b.status||null,req.user?.id,String(req.params.taskId)]);
  if(!r.rowCount)return res.status(404).json({message:"Pendência não encontrada."});
  await addHistory(r.rows[0].work_id,req.user?.id,"Pendência atualizada",`${r.rows[0].title} — ${r.rows[0].status}`);
  res.json(r.rows[0]);
});

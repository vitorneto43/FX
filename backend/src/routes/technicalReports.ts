import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const technicalReportsRouter=Router();
technicalReportsRouter.use(authRequired);

const p=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:(v||"");

async function history(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(`INSERT INTO work_history(work_id,user_id,action,details) VALUES($1,$2,$3,$4)`,[workId,userId||null,action,details||null]);
}

async function ensureReport(workId:string,userId?:string){
  const work=await pool.query(`SELECT id,work_number,responsible_name,technical_manager FROM works WHERE id=$1`,[workId]);
  if(!work.rowCount)return null;
  const w=work.rows[0];
  const r=await pool.query(
    `INSERT INTO work_technical_reports(work_id,report_number,inspector_name,created_by,updated_by)
     VALUES($1,$2,$3,$4,$4)
     ON CONFLICT(work_id) DO UPDATE SET updated_at=work_technical_reports.updated_at
     RETURNING *`,
    [workId,`LT-${w.work_number||workId.slice(0,8)}`,w.technical_manager||w.responsible_name||null,userId||null]
  );
  await pool.query(
    `INSERT INTO work_technical_report_items(report_id,item_key,label,category,position)
     SELECT $1,x.item_key,x.label,x.category,x.position FROM (VALUES
      ('structure','Estrutura e fixações','Estrutura',10),('profiles','Perfis, trilhos e acabamentos','Estrutura',20),
      ('glass','Vidros: integridade, tipo e espessura','Vidros',30),('rollers','Roldanas e componentes móveis','Ferragens',40),
      ('locks','Fechaduras, puxadores e travas','Ferragens',50),('sealing','Silicone, vedação e estanqueidade','Vedação',60),
      ('alignment','Prumo, nível e alinhamento','Funcionamento',70),('movement','Abertura, fechamento e deslizamento','Funcionamento',80),
      ('safety','Condições gerais de segurança','Segurança',90),('environment','Condições do local de instalação','Ambiente',100)
     ) x(item_key,label,category,position)
     ON CONFLICT(report_id,item_key) DO NOTHING`,[r.rows[0].id]
  );
  return r.rows[0];
}

technicalReportsRouter.get("/works",async(_req,res)=>{
  const r=await pool.query(`SELECT w.id,COALESCE(w.work_number,w.name) work_number,w.name,c.name client_name,w.address,w.flow_stage,
    tr.status report_status,tr.inspection_date,tr.updated_at report_updated_at
    FROM works w LEFT JOIN clients c ON c.id=w.client_id LEFT JOIN work_technical_reports tr ON tr.work_id=w.id
    ORDER BY COALESCE(w.completed_at,w.scheduled_date,w.planned_date,w.created_at) DESC`);
  res.json(r.rows);
});

technicalReportsRouter.get("/work/:workId",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId); const report=await ensureReport(workId,req.user?.id);
  if(!report)return res.status(404).json({message:"Obra não encontrada."});
  const [work,items,specs,photos,services,documents]=await Promise.all([
    pool.query(`SELECT w.*,c.name client_name FROM works w LEFT JOIN clients c ON c.id=w.client_id WHERE w.id=$1`,[workId]),
    pool.query(`SELECT i.*,u.name checked_by_name FROM work_technical_report_items i LEFT JOIN users u ON u.id=i.checked_by WHERE i.report_id=$1 ORDER BY i.category,i.position`,[report.id]),
    pool.query(`SELECT * FROM work_technical_specs WHERE work_id=$1 ORDER BY position`,[workId]),
    pool.query(`SELECT * FROM work_photos WHERE work_id=$1 ORDER BY created_at DESC`,[workId]),
    pool.query(`SELECT * FROM work_services WHERE work_id=$1 ORDER BY created_at`,[workId]),
    pool.query(`SELECT id,title,category,original_name,version,created_at FROM project_documents WHERE work_id=$1 ORDER BY created_at DESC`,[workId])
  ]);
  res.json({work:work.rows[0],report,items:items.rows,specs:specs.rows,photos:photos.rows,services:services.rows,documents:documents.rows});
});

technicalReportsRouter.put("/work/:workId",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId); const report=await ensureReport(workId,req.user?.id);
  if(!report)return res.status(404).json({message:"Obra não encontrada."});
  if(report.status==="closed")return res.status(409).json({message:"Laudo encerrado. Reabra antes de editar."});
  const b=req.body??{};
  const r=await pool.query(`UPDATE work_technical_reports SET
    inspection_date=$2,inspector_name=$3,property_contact=$4,property_condition=$5,diagnosis=$6,recommendation=$7,
    execution_notes=$8,conclusion=$9,status=CASE WHEN status='draft' THEN 'in_progress' ELSE status END,updated_by=$10,updated_at=NOW()
    WHERE work_id=$1 RETURNING *`,[workId,b.inspection_date||null,b.inspector_name||null,b.property_contact||null,b.property_condition||null,b.diagnosis||null,b.recommendation||null,b.execution_notes||null,b.conclusion||null,req.user?.id||null]);
  await history(workId,req.user?.id,"Laudo técnico atualizado"); res.json(r.rows[0]);
});

technicalReportsRouter.put("/items/:itemId",async(req:AuthRequest,res)=>{
  const itemId=p(req.params.itemId); const b=req.body??{};
  if(!["ok","attention","na",null,""].includes(b.result??null))return res.status(400).json({message:"Resultado inválido."});
  const r=await pool.query(`UPDATE work_technical_report_items SET result=$2::text,notes=$3,checked_by=$4,checked_at=CASE WHEN $2::text IS NULL THEN NULL ELSE NOW() END,updated_at=NOW() WHERE id=$1 RETURNING *`,[itemId,b.result||null,b.notes||null,req.user?.id||null]);
  if(!r.rowCount)return res.status(404).json({message:"Item não encontrado."}); res.json(r.rows[0]);
});

technicalReportsRouter.post("/work/:workId/photo",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId); const b=req.body??{};
  if(!b.file_url)return res.status(400).json({message:"URL da foto é obrigatória."});
  const category=["before","during","after"].includes(b.category)?b.category:"during";
  const r=await pool.query(`INSERT INTO work_photos(work_id,category,file_url,file_name,caption,uploaded_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[workId,category,b.file_url,b.file_name||null,b.caption||"Evidência do laudo técnico",req.user?.id||null]);
  await history(workId,req.user?.id,"Evidência adicionada ao laudo",b.caption||b.file_name||category); res.status(201).json(r.rows[0]);
});

technicalReportsRouter.put("/work/:workId/sign",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId); const report=await ensureReport(workId,req.user?.id); if(!report)return res.status(404).json({message:"Obra não encontrada."});
  const b=req.body??{}; const r=await pool.query(`UPDATE work_technical_reports SET client_name_at_signature=$2::text,client_approved=$3,client_signature_at=CASE WHEN $2::text IS NULL THEN NULL ELSE NOW() END,technician_name_at_signature=$4::text,technician_signature_at=CASE WHEN $4::text IS NULL THEN NULL ELSE NOW() END,status=CASE WHEN $2::text IS NOT NULL AND $4::text IS NOT NULL THEN 'approved' ELSE status END,updated_by=$5,updated_at=NOW() WHERE work_id=$1 RETURNING *`,[workId,b.client_name||null,typeof b.client_approved==="boolean"?b.client_approved:null,b.technician_name||null,req.user?.id||null]);
  await history(workId,req.user?.id,"Assinaturas do laudo atualizadas"); res.json(r.rows[0]);
});

technicalReportsRouter.put("/work/:workId/finalize",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId); const report=await ensureReport(workId,req.user?.id); if(!report)return res.status(404).json({message:"Obra não encontrada."});
  const pending=await pool.query(`SELECT COUNT(*)::int n FROM work_technical_report_items WHERE report_id=$1 AND result IS NULL`,[report.id]);
  if(Number(pending.rows[0].n)>0)return res.status(409).json({message:`Existem ${pending.rows[0].n} item(ns) da inspeção sem resultado.`});
  const r=await pool.query(`UPDATE work_technical_reports SET status='closed',finalized_at=NOW(),finalized_by=$2,updated_by=$2,updated_at=NOW() WHERE work_id=$1 RETURNING *`,[workId,req.user?.id||null]);
  await history(workId,req.user?.id,"Laudo técnico finalizado",r.rows[0].report_number); res.json(r.rows[0]);
});

technicalReportsRouter.put("/work/:workId/reopen",async(req:AuthRequest,res)=>{
  const workId=p(req.params.workId); const r=await pool.query(`UPDATE work_technical_reports SET status='in_progress',finalized_at=NULL,finalized_by=NULL,updated_by=$2,updated_at=NOW() WHERE work_id=$1 RETURNING *`,[workId,req.user?.id||null]);
  if(!r.rowCount)return res.status(404).json({message:"Laudo não encontrado."}); await history(workId,req.user?.id,"Laudo técnico reaberto"); res.json(r.rows[0]);
});

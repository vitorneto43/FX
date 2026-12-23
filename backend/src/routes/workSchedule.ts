import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const workScheduleRouter=Router();
workScheduleRouter.use(authRequired);
const p=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:(v||"");

async function history(workId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(`INSERT INTO work_history(work_id,user_id,action,details) VALUES($1,$2,$3,$4)`,[workId,userId||null,action,details||null]);
}

async function conflicts(data:any,excludeId?:string){
  const q=await pool.query(`SELECT id,title,start_at,end_at,responsible_name,team_name,vehicle_name
    FROM work_schedule_calendar_v13
    WHERE status<>'cancelled' AND start_at<$2 AND end_at>$1
      AND ($3::uuid IS NULL OR id<>$3)
      AND (
        ($4::uuid IS NOT NULL AND responsible_user_id=$4) OR
        ($5::uuid IS NOT NULL AND team_resource_id=$5) OR
        ($6::uuid IS NOT NULL AND vehicle_resource_id=$6)
      )
    ORDER BY start_at`,[data.start_at,data.end_at,excludeId||null,data.responsible_user_id||null,data.team_resource_id||null,data.vehicle_resource_id||null]);
  return q.rows;
}

workScheduleRouter.get("/overview",async(req,res)=>{
  const from=String(req.query.from||new Date().toISOString().slice(0,10));
  const to=String(req.query.to||"");
  const params:any[]=[from];
  let end=`($1::date + INTERVAL '14 days')`;
  if(to){params.push(to);end=`$2::date + INTERVAL '1 day'`;}
  const [events,readiness,resources,users]=await Promise.all([
    pool.query(`SELECT * FROM work_schedule_calendar_v13 WHERE start_at >= $1::date AND start_at < ${end} ORDER BY start_at`,params),
    pool.query(`SELECT * FROM work_schedule_readiness_v13 ORDER BY priority_score DESC,planned_date NULLS LAST,work_number`),
    pool.query(`SELECT * FROM schedule_resources_v13 WHERE active=TRUE ORDER BY resource_type,name`),
    pool.query(`SELECT id,name FROM users ORDER BY name`)
  ]);
  res.json({events:events.rows,readiness:readiness.rows,resources:resources.rows,users:users.rows});
});

workScheduleRouter.get("/work/:workId",async(req,res)=>{
  const workId=p(req.params.workId);
  const [work,events,ready]=await Promise.all([
    pool.query(`SELECT w.*,c.name client_name FROM works w LEFT JOIN clients c ON c.id=w.client_id WHERE w.id=$1`,[workId]),
    pool.query(`SELECT * FROM work_schedule_calendar_v13 WHERE work_id=$1 ORDER BY start_at DESC`,[workId]),
    pool.query(`SELECT * FROM work_schedule_readiness_v13 WHERE work_id=$1`,[workId])
  ]);
  if(!work.rowCount)return res.status(404).json({message:"Obra não encontrada."});
  res.json({work:work.rows[0],events:events.rows,readiness:ready.rows[0]||null});
});

workScheduleRouter.post("/resources",async(req,res)=>{
  const b=req.body??{};
  if(!b.name||!b.resource_type)return res.status(400).json({message:"Nome e tipo do recurso são obrigatórios."});
  const r=await pool.query(`INSERT INTO schedule_resources_v13(resource_type,name,description) VALUES($1,$2,$3)
    ON CONFLICT(tenant_id,resource_type,name) DO UPDATE SET active=TRUE,description=EXCLUDED.description,updated_at=NOW() RETURNING *`,[b.resource_type,b.name,b.description||null]);
  res.status(201).json(r.rows[0]);
});

workScheduleRouter.post("/events",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.work_id||!b.title||!b.start_at||!b.end_at)return res.status(400).json({message:"Obra, título, início e fim são obrigatórios."});
  const clash=await conflicts(b);
  if(clash.length)return res.status(409).json({message:"Conflito de agenda detectado.",conflicts:clash});
  const r=await pool.query(`INSERT INTO work_schedule_events_v13(work_id,event_type,status,title,start_at,end_at,responsible_user_id,team_resource_id,vehicle_resource_id,client_confirmed,address,notes,created_by,updated_by)
    VALUES($1,$2,'planned',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) RETURNING *`,[b.work_id,b.event_type||'installation',b.title,b.start_at,b.end_at,b.responsible_user_id||null,b.team_resource_id||null,b.vehicle_resource_id||null,Boolean(b.client_confirmed),b.address||null,b.notes||null,req.user?.id||null]);
  await pool.query(`UPDATE works SET scheduled_date=COALESCE(scheduled_date,$2),flow_stage=CASE WHEN flow_stage IN ('new_work','purchases') THEN 'scheduling' ELSE flow_stage END,updated_at=NOW() WHERE id=$1`,[b.work_id,b.start_at]);
  await history(b.work_id,req.user?.id,"Agendamento criado",`${b.title} — ${b.start_at}`);
  res.status(201).json(r.rows[0]);
});

workScheduleRouter.put("/events/:eventId",async(req:AuthRequest,res)=>{
  const id=p(req.params.eventId),b=req.body??{};
  const old=await pool.query(`SELECT * FROM work_schedule_events_v13 WHERE id=$1`,[id]);
  if(!old.rowCount)return res.status(404).json({message:"Agendamento não encontrado."});
  const merged={...old.rows[0],...b};
  const clash=await conflicts(merged,id);
  if(clash.length)return res.status(409).json({message:"Conflito de agenda detectado.",conflicts:clash});
  const r=await pool.query(`UPDATE work_schedule_events_v13 SET
    event_type=COALESCE($2,event_type),title=COALESCE($3,title),start_at=COALESCE($4,start_at),end_at=COALESCE($5,end_at),
    responsible_user_id=$6,team_resource_id=$7,vehicle_resource_id=$8,client_confirmed=COALESCE($9,client_confirmed),address=COALESCE($10,address),notes=COALESCE($11,notes),updated_by=$12,updated_at=NOW()
    WHERE id=$1 RETURNING *`,[id,b.event_type||null,b.title||null,b.start_at||null,b.end_at||null,b.responsible_user_id||null,b.team_resource_id||null,b.vehicle_resource_id||null,b.client_confirmed===undefined?null:Boolean(b.client_confirmed),b.address===undefined?null:b.address,b.notes===undefined?null:b.notes,req.user?.id||null]);
  await history(old.rows[0].work_id,req.user?.id,"Agendamento atualizado",r.rows[0].title);
  res.json(r.rows[0]);
});

workScheduleRouter.post("/events/:eventId/status",async(req:AuthRequest,res)=>{
  const id=p(req.params.eventId),status=String(req.body?.status||"");
  if(!['planned','confirmed','in_progress','done','cancelled'].includes(status))return res.status(400).json({message:"Status inválido."});
  const r=await pool.query(`UPDATE work_schedule_events_v13 SET status=$2::text,client_confirmed=CASE WHEN $2::text='confirmed' THEN TRUE ELSE client_confirmed END,updated_by=$3,updated_at=NOW() WHERE id=$1 RETURNING *`,[id,status,req.user?.id||null]);
  if(!r.rowCount)return res.status(404).json({message:"Agendamento não encontrado."});
  if(status==='in_progress')await pool.query(`UPDATE works SET flow_stage='execution',updated_at=NOW() WHERE id=$1 AND flow_stage<>'completed'`,[r.rows[0].work_id]);
  await history(r.rows[0].work_id,req.user?.id,"Status do agendamento atualizado",status);
  res.json(r.rows[0]);
});

workScheduleRouter.post("/events/:eventId/check-conflicts",async(req,res)=>{
  const id=p(req.params.eventId);
  const r=await pool.query(`SELECT * FROM work_schedule_events_v13 WHERE id=$1`,[id]);
  if(!r.rowCount)return res.status(404).json({message:"Agendamento não encontrado."});
  res.json({conflicts:await conflicts(r.rows[0],id)});
});

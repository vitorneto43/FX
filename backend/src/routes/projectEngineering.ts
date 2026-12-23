import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const projectEngineeringRouter = Router();
projectEngineeringRouter.use(authRequired);

async function log(projectId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(
    `INSERT INTO technical_project_history(project_id,user_id,action,details)
     VALUES($1,$2,$3,$4)`,
    [projectId,userId||null,action,details||null]
  );
}

projectEngineeringRouter.get("/", async (_req,res)=>{
  const r=await pool.query(
    `SELECT * FROM technical_project_engineering_summary
     ORDER BY created_at DESC`
  );
  res.json(r.rows);
});

projectEngineeringRouter.get("/:projectId", async (req,res)=>{
  const project=await pool.query(
    `SELECT p.*,w.work_number,w.name work_name,c.name client_name,s.name supplier_name
     FROM technical_projects p
     JOIN works w ON w.id=p.work_id
     LEFT JOIN clients c ON c.id=w.client_id
     LEFT JOIN suppliers s ON s.id=p.supplier_id
     WHERE p.id=$1`,
    [String(req.params.projectId)]
  );
  if(!project.rowCount){
    return res.status(404).json({message:"Projeto técnico não encontrado."});
  }

  const [revisions,files,parts,comments,hotspots,history]=await Promise.all([
    pool.query(
      `SELECT r.*,u.name created_by_name,a.name approved_by_name
       FROM technical_project_revisions r
       LEFT JOIN users u ON u.id=r.created_by
       LEFT JOIN users a ON a.id=r.approved_by
       WHERE r.project_id=$1
       ORDER BY r.created_at DESC`,
      [String(req.params.projectId)]
    ),
    pool.query(
      `SELECT id,project_id,file_name,mime_type,file_size,file_data,revision,
              revision_id,is_primary,description,created_at
       FROM technical_project_files
       WHERE project_id=$1
       ORDER BY is_primary DESC,created_at DESC`,
      [String(req.params.projectId)]
    ),
    pool.query(
      `SELECT * FROM technical_project_parts
       WHERE project_id=$1
       ORDER BY code NULLS LAST,created_at`,
      [String(req.params.projectId)]
    ),
    pool.query(
      `SELECT c.*,u.name user_name,r.revision_code
       FROM technical_project_comments c
       LEFT JOIN users u ON u.id=c.user_id
       LEFT JOIN technical_project_revisions r ON r.id=c.revision_id
       WHERE c.project_id=$1
       ORDER BY c.created_at DESC`,
      [String(req.params.projectId)]
    ),
    pool.query(
      `SELECT h.*,p.code part_code,p.part_type,f.file_name,r.revision_code
       FROM technical_project_hotspots h
       LEFT JOIN technical_project_parts p ON p.id=h.part_id
       LEFT JOIN technical_project_files f ON f.id=h.file_id
       LEFT JOIN technical_project_revisions r ON r.id=h.revision_id
       WHERE h.project_id=$1
       ORDER BY h.created_at`,
      [String(req.params.projectId)]
    ),
    pool.query(
      `SELECT h.*,u.name user_name
       FROM technical_project_history h
       LEFT JOIN users u ON u.id=h.user_id
       WHERE h.project_id=$1
       ORDER BY h.created_at DESC`,
      [String(req.params.projectId)]
    )
  ]);

  res.json({
    project:project.rows[0],
    revisions:revisions.rows,
    files:files.rows,
    parts:parts.rows,
    comments:comments.rows,
    hotspots:hotspots.rows,
    history:history.rows
  });
});

projectEngineeringRouter.post("/:projectId/revisions", async (req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.revision_code){
    return res.status(400).json({message:"Código da revisão é obrigatório."});
  }

  const r=await pool.query(
    `INSERT INTO technical_project_revisions
      (project_id,revision_code,title,description,status,created_by)
     VALUES($1,$2,$3,$4,$5,$6)
     RETURNING *`,
    [String(req.params.projectId),b.revision_code,b.title||null,b.description||null,
     b.status||"draft",req.user?.id]
  );

  await pool.query(
    `UPDATE technical_projects
     SET revision=$1,status=$2,updated_at=NOW()
     WHERE id=$3`,
    [b.revision_code,b.status||"draft",String(req.params.projectId)]
  );

  await log(String(req.params.projectId),req.user?.id,"Revisão criada",b.revision_code);
  res.status(201).json(r.rows[0]);
});

projectEngineeringRouter.put("/revisions/:revisionId/status", async (req:AuthRequest,res)=>{
  const b=req.body??{};
  const revision=await pool.query(
    `UPDATE technical_project_revisions SET
      status=$1::text,
      approved_by=CASE WHEN $1::text='approved' THEN $2::uuid ELSE approved_by END,
      approved_at=CASE WHEN $1::text='approved' THEN NOW() ELSE approved_at END
     WHERE id=$3
     RETURNING *`,
    [b.status,req.user?.id,String(req.params.revisionId)]
  );

  if(!revision.rowCount){
    return res.status(404).json({message:"Revisão não encontrada."});
  }

  await pool.query(
    `UPDATE technical_projects SET
      revision=$1,status=$2::text,
      approved_by=CASE WHEN $2::text='approved' THEN $3::uuid ELSE approved_by END,
      approved_at=CASE WHEN $2::text='approved' THEN NOW() ELSE approved_at END,
      updated_at=NOW()
     WHERE id=$4`,
    [revision.rows[0].revision_code,b.status,req.user?.id,revision.rows[0].project_id]
  );

  await log(revision.rows[0].project_id,req.user?.id,"Status da revisão alterado",b.status);
  res.json(revision.rows[0]);
});

projectEngineeringRouter.post("/:projectId/comments", async (req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.comment){
    return res.status(400).json({message:"Comentário é obrigatório."});
  }

  const r=await pool.query(
    `INSERT INTO technical_project_comments
      (project_id,revision_id,user_id,comment,status)
     VALUES($1,$2,$3,$4,'open')
     RETURNING *`,
    [String(req.params.projectId),b.revision_id||null,req.user?.id,b.comment]
  );

  await log(String(req.params.projectId),req.user?.id,"Comentário adicionado",b.comment);
  res.status(201).json(r.rows[0]);
});

projectEngineeringRouter.put("/comments/:commentId/resolve", async (req:AuthRequest,res)=>{
  const r=await pool.query(
    `UPDATE technical_project_comments SET
      status='resolved',resolved_by=$1,resolved_at=NOW()
     WHERE id=$2
     RETURNING *`,
    [req.user?.id,String(req.params.commentId)]
  );

  if(!r.rowCount){
    return res.status(404).json({message:"Comentário não encontrado."});
  }

  await log(r.rows[0].project_id,req.user?.id,"Comentário resolvido",r.rows[0].comment);
  res.json(r.rows[0]);
});

projectEngineeringRouter.post("/:projectId/hotspots", async (req:AuthRequest,res)=>{
  const b=req.body??{};

  if(b.x_percent===undefined || b.y_percent===undefined){
    return res.status(400).json({message:"Coordenadas são obrigatórias."});
  }

  const r=await pool.query(
    `INSERT INTO technical_project_hotspots
      (project_id,file_id,revision_id,part_id,label,x_percent,y_percent,
       width_percent,height_percent,notes,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [String(req.params.projectId),b.file_id||null,b.revision_id||null,b.part_id||null,
     b.label||null,Number(b.x_percent),Number(b.y_percent),
     b.width_percent===undefined?null:Number(b.width_percent),
     b.height_percent===undefined?null:Number(b.height_percent),
     b.notes||null,req.user?.id]
  );

  await log(String(req.params.projectId),req.user?.id,"Ponto visual criado",b.label||"");
  res.status(201).json(r.rows[0]);
});

projectEngineeringRouter.put("/hotspots/:hotspotId/link-part", async (req:AuthRequest,res)=>{
  const r=await pool.query(
    `UPDATE technical_project_hotspots
     SET part_id=$1,label=COALESCE($2,label)
     WHERE id=$3
     RETURNING *`,
    [req.body?.part_id||null,req.body?.label||null,String(req.params.hotspotId)]
  );

  if(!r.rowCount){
    return res.status(404).json({message:"Ponto visual não encontrado."});
  }

  await log(r.rows[0].project_id,req.user?.id,"Ponto visual vinculado à peça",req.body?.part_id||"");
  res.json(r.rows[0]);
});

projectEngineeringRouter.delete("/hotspots/:hotspotId", async (req:AuthRequest,res)=>{
  const current=await pool.query(
    "SELECT project_id,label FROM technical_project_hotspots WHERE id=$1",
    [String(req.params.hotspotId)]
  );
  if(!current.rowCount){
    return res.status(404).json({message:"Ponto visual não encontrado."});
  }

  await pool.query("DELETE FROM technical_project_hotspots WHERE id=$1",[String(req.params.hotspotId)]);
  await log(current.rows[0].project_id,req.user?.id,"Ponto visual removido",current.rows[0].label||"");
  res.status(204).send();
});

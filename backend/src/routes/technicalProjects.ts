import { Router } from "express";
import { pool } from "../lib/db.js";
import { authRequired, type AuthRequest } from "../middleware/auth.js";

export const technicalProjectsRouter = Router();
technicalProjectsRouter.use(authRequired);

async function history(projectId:string,userId:string|undefined,action:string,details?:string){
  await pool.query(
    `INSERT INTO technical_project_history(project_id,user_id,action,details)
     VALUES($1,$2,$3,$4)`,
    [projectId,userId||null,action,details||null]
  );
}

technicalProjectsRouter.get("/",async(req,res)=>{
  const workId=req.query.work_id;
  const params:any[]=[];
  let where="";
  if(workId){params.push(workId);where="WHERE work_id=$1";}
  const r=await pool.query(
    `SELECT * FROM technical_project_summary ${where}
     ORDER BY created_at DESC`,params
  );
  res.json(r.rows);
});

technicalProjectsRouter.get("/:id",async(req,res)=>{
  const project=await pool.query(
    `SELECT p.*,w.work_number,w.name work_name,c.name client_name,s.name supplier_name
     FROM technical_projects p
     JOIN works w ON w.id=p.work_id
     LEFT JOIN clients c ON c.id=w.client_id
     LEFT JOIN suppliers s ON s.id=p.supplier_id
     WHERE p.id=$1`,[String(req.params.id)]
  );
  if(!project.rowCount)return res.status(404).json({message:"Projeto técnico não encontrado."});

  const [files,parts,hist]=await Promise.all([
    pool.query("SELECT id,file_name,mime_type,file_size,file_data,revision,is_primary,description,created_at FROM technical_project_files WHERE project_id=$1 ORDER BY is_primary DESC,created_at DESC",[String(req.params.id)]),
    pool.query("SELECT * FROM technical_project_parts WHERE project_id=$1 ORDER BY code NULLS LAST,created_at",[String(req.params.id)]),
    pool.query(`SELECT h.*,u.name user_name
                FROM technical_project_history h
                LEFT JOIN users u ON u.id=h.user_id
                WHERE h.project_id=$1 ORDER BY h.created_at DESC`,[String(req.params.id)])
  ]);
  res.json({project:project.rows[0],files:files.rows,parts:parts.rows,history:hist.rows});
});

technicalProjectsRouter.post("/",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.work_id||!b.name||!b.category){
    return res.status(400).json({message:"Obra, nome e categoria são obrigatórios."});
  }
  const r=await pool.query(
    `INSERT INTO technical_projects
     (work_id,supplier_id,name,category,description,status,revision,project_date,notes,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [b.work_id,b.supplier_id||null,b.name,b.category,b.description||null,b.status||"draft",
     b.revision||"R00",b.project_date||null,b.notes||null,req.user?.id]
  );
  await history(r.rows[0].id,req.user?.id,"Projeto técnico criado",b.name);
  res.status(201).json(r.rows[0]);
});

technicalProjectsRouter.put("/:id",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `UPDATE technical_projects SET
      supplier_id=COALESCE($1,supplier_id),
      name=COALESCE($2,name),
      category=COALESCE($3,category),
      description=COALESCE($4,description),
      status=COALESCE($5,status),
      revision=COALESCE($6,revision),
      project_date=COALESCE($7,project_date),
      notes=COALESCE($8,notes),
      approved_by=CASE WHEN $5='approved' THEN $9 ELSE approved_by END,
      approved_at=CASE WHEN $5='approved' THEN NOW() ELSE approved_at END,
      updated_at=NOW()
     WHERE id=$10 RETURNING *`,
    [b.supplier_id||null,b.name||null,b.category||null,b.description||null,b.status||null,
     b.revision||null,b.project_date||null,b.notes||null,req.user?.id,String(req.params.id)]
  );
  if(!r.rowCount)return res.status(404).json({message:"Projeto técnico não encontrado."});
  await history(String(req.params.id),req.user?.id,"Projeto técnico atualizado",JSON.stringify(b));
  res.json(r.rows[0]);
});

technicalProjectsRouter.post("/:id/files",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.file_name||!b.mime_type||!b.file_data){
    return res.status(400).json({message:"Arquivo inválido."});
  }
  if(String(b.file_data).length>6_500_000){
    return res.status(413).json({message:"Arquivo muito grande. Limite aproximado: 4 MB."});
  }
  if(b.is_primary){
    await pool.query("UPDATE technical_project_files SET is_primary=FALSE WHERE project_id=$1",[String(req.params.id)]);
  }
  const r=await pool.query(
    `INSERT INTO technical_project_files
     (project_id,file_name,mime_type,file_size,file_data,revision,is_primary,description,uploaded_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,file_name,mime_type,file_size,revision,is_primary,description,created_at`,
    [String(req.params.id),b.file_name,b.mime_type,Number(b.file_size||0),b.file_data,b.revision||"R00",
     Boolean(b.is_primary),b.description||null,req.user?.id]
  );
  await history(String(req.params.id),req.user?.id,"Arquivo anexado",b.file_name);
  res.status(201).json(r.rows[0]);
});

technicalProjectsRouter.post("/:id/parts",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  if(!b.part_type||!b.material){
    return res.status(400).json({message:"Tipo da peça e material são obrigatórios."});
  }
  const r=await pool.query(
    `INSERT INTO technical_project_parts
     (project_id,code,environment,part_type,material,width,height,thickness,color,quantity,unit,
      processing,hardware,opening_direction,parking_side,notes)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     RETURNING *`,
    [String(req.params.id),b.code||null,b.environment||null,b.part_type,b.material,b.width||null,b.height||null,
     b.thickness||null,b.color||null,Number(b.quantity||1),b.unit||"un",b.processing||null,
     b.hardware||null,b.opening_direction||null,b.parking_side||null,b.notes||null]
  );
  await history(String(req.params.id),req.user?.id,"Peça adicionada",`${b.code||""} ${b.part_type}`.trim());
  res.status(201).json(r.rows[0]);
});

technicalProjectsRouter.put("/parts/:partId",async(req:AuthRequest,res)=>{
  const b=req.body??{};
  const r=await pool.query(
    `UPDATE technical_project_parts SET
      code=COALESCE($1,code),environment=COALESCE($2,environment),
      part_type=COALESCE($3,part_type),material=COALESCE($4,material),
      width=COALESCE($5,width),height=COALESCE($6,height),
      thickness=COALESCE($7,thickness),color=COALESCE($8,color),
      quantity=COALESCE($9,quantity),unit=COALESCE($10,unit),
      processing=COALESCE($11,processing),hardware=COALESCE($12,hardware),
      opening_direction=COALESCE($13,opening_direction),
      parking_side=COALESCE($14,parking_side),notes=COALESCE($15,notes),
      updated_at=NOW()
     WHERE id=$16 RETURNING *`,
    [b.code||null,b.environment||null,b.part_type||null,b.material||null,b.width||null,b.height||null,
     b.thickness||null,b.color||null,b.quantity||null,b.unit||null,b.processing||null,b.hardware||null,
     b.opening_direction||null,b.parking_side||null,b.notes||null,String(req.params.partId)]
  );
  if(!r.rowCount)return res.status(404).json({message:"Peça não encontrada."});
  await history(r.rows[0].project_id,req.user?.id,"Peça atualizada",r.rows[0].code||r.rows[0].part_type);
  res.json(r.rows[0]);
});

technicalProjectsRouter.delete("/parts/:partId",async(req:AuthRequest,res)=>{
  const p=await pool.query("SELECT project_id,code,part_type FROM technical_project_parts WHERE id=$1",[String(req.params.partId)]);
  if(!p.rowCount)return res.status(404).json({message:"Peça não encontrada."});
  await pool.query("DELETE FROM technical_project_parts WHERE id=$1",[String(req.params.partId)]);
  await history(p.rows[0].project_id,req.user?.id,"Peça excluída",p.rows[0].code||p.rows[0].part_type);
  res.status(204).send();
});

technicalProjectsRouter.get("/:id/consolidation",async(req,res)=>{
  const r=await pool.query(
    `SELECT material,thickness,color,unit,
      SUM(quantity)::numeric(14,3) AS total_quantity,
      SUM(CASE WHEN width IS NOT NULL AND height IS NOT NULL
        THEN (width*height/1000000.0)*quantity ELSE 0 END)::numeric(14,3) AS total_area_m2,
      COUNT(*)::int AS line_count
     FROM technical_project_parts
     WHERE project_id=$1
     GROUP BY material,thickness,color,unit
     ORDER BY material,thickness,color`,[String(req.params.id)]
  );
  res.json(r.rows);
});

technicalProjectsRouter.post("/:id/generate-materials",async(req:AuthRequest,res)=>{
  const project=await pool.query("SELECT work_id FROM technical_projects WHERE id=$1",[String(req.params.id)]);
  if(!project.rowCount)return res.status(404).json({message:"Projeto técnico não encontrado."});

  const parts=await pool.query(
    `SELECT * FROM technical_project_parts
     WHERE project_id=$1 AND generated_material_id IS NULL
     ORDER BY created_at`,[String(req.params.id)]
  );
  let generated=0;
  for(const part of parts.rows){
    const description=[
      part.material,
      part.part_type,
      part.thickness,
      part.color,
      part.width&&part.height?`${part.width}x${part.height}`:null
    ].filter(Boolean).join(" - ");

    const m=await pool.query(
      `INSERT INTO work_operational_materials
       (work_id,free_text_name,category,model,color,measurement,required_quantity,origin,status,responsible_name,notes)
       VALUES($1,$2,'Projeto técnico',$3,$4,$5,$6,'buy','to_define',NULL,$7)
       RETURNING id`,
      [project.rows[0].work_id,description,part.part_type,part.color||null,
       part.width&&part.height?`${part.width} x ${part.height}`:null,
       Number(part.quantity),`Gerado pelo projeto técnico ${String(req.params.id)}`]
    );
    await pool.query("UPDATE technical_project_parts SET generated_material_id=$1 WHERE id=$2",[m.rows[0].id,part.id]);
    generated++;
  }
  await history(String(req.params.id),req.user?.id,"Materiais operacionais gerados",`${generated} item(ns)`);
  res.json({generated});
});

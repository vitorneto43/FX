import { FormEvent,useEffect,useMemo,useRef,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

type Summary={
  id:string;name:string;work_number?:string;work_name:string;client_name?:string;
  supplier_name?:string;revision:string;status:string;revision_count:number;
  file_count:number;part_count:number;hotspot_count:number;open_comment_count:number;
};

type Detail={
  project:any;
  revisions:any[];
  files:any[];
  parts:any[];
  comments:any[];
  hotspots:any[];
  history:any[];
};

export function ProjectEngineeringPage(){
  const[projects,setProjects]=useState<Summary[]>([]);
  const[selected,setSelected]=useState("");
  const[detail,setDetail]=useState<Detail|null>(null);
  const[error,setError]=useState("");
  const[zoom,setZoom]=useState(1);
  const[placing,setPlacing]=useState(false);
  const[selectedPart,setSelectedPart]=useState("");
  const[selectedRevision,setSelectedRevision]=useState("");
  const imageRef=useRef<HTMLDivElement|null>(null);

  async function loadProjects(){
    setProjects(await api<Summary[]>("/project-engineering"));
  }

  async function loadDetail(projectId:string){
    setDetail(await api<Detail>(`/project-engineering/${projectId}`));
  }

  useEffect(()=>{void loadProjects().catch(e=>setError(e.message));},[]);
  useEffect(()=>{
    if(selected){
      void loadDetail(selected).catch(e=>setError(e.message));
    }else{
      setDetail(null);
    }
  },[selected]);

  const activeFile=useMemo(()=>{
    if(!detail)return null;
    if(selectedRevision){
      const revFile=detail.files.find(f=>f.revision_id===selectedRevision && f.is_primary)
        || detail.files.find(f=>f.revision_id===selectedRevision);
      if(revFile)return revFile;
    }
    return detail.files.find(f=>f.is_primary)||detail.files[0]||null;
  },[detail,selectedRevision]);

  const visibleHotspots=useMemo(()=>{
    if(!detail||!activeFile)return[];
    return detail.hotspots.filter(h=>!h.file_id||h.file_id===activeFile.id);
  },[detail,activeFile]);

  async function createRevision(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    try{
      const r:any=await api(`/project-engineering/${selected}/revisions`,{
        method:"POST",body:JSON.stringify(payload)
      });
      form.reset();
      setSelectedRevision(r.id);
      await loadDetail(selected);
      await loadProjects();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function addComment(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    try{
      await api(`/project-engineering/${selected}/comments`,{
        method:"POST",
        body:JSON.stringify({...payload,revision_id:selectedRevision||null})
      });
      form.reset();
      await loadDetail(selected);
      await loadProjects();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function resolveComment(id:string){
    try{
      await api(`/project-engineering/comments/${id}/resolve`,{method:"PUT"});
      await loadDetail(selected);
      await loadProjects();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function setRevisionStatus(id:string,status:string){
    try{
      await api(`/project-engineering/revisions/${id}/status`,{
        method:"PUT",body:JSON.stringify({status})
      });
      await loadDetail(selected);
      await loadProjects();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function placeHotspot(e:React.MouseEvent<HTMLDivElement>){
    if(!placing||!detail||!activeFile)return;
    const rect=e.currentTarget.getBoundingClientRect();
    const x=((e.clientX-rect.left)/rect.width)*100;
    const y=((e.clientY-rect.top)/rect.height)*100;

    try{
      await api(`/project-engineering/${selected}/hotspots`,{
        method:"POST",
        body:JSON.stringify({
          file_id:activeFile.id,
          revision_id:selectedRevision||null,
          part_id:selectedPart||null,
          label:selectedPart
            ? detail.parts.find(p=>p.id===selectedPart)?.code || detail.parts.find(p=>p.id===selectedPart)?.part_type
            : "Novo ponto",
          x_percent:x,
          y_percent:y
        })
      });
      setPlacing(false);
      await loadDetail(selected);
      await loadProjects();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function deleteHotspot(id:string){
    try{
      await api(`/project-engineering/hotspots/${id}`,{method:"DELETE"});
      await loadDetail(selected);
      await loadProjects();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  return <><PageHeader title="Engenharia do Projeto" subtitle="Revisões, comentários, desenho e peças vinculadas visualmente."/>
    {error&&<ErrorBox message={error}/>}

    <Card><h2>Projetos</h2><div className="engineering-grid">
      {projects.map(p=><button key={p.id} className={`engineering-tile ${selected===p.id?"selected-engineering":""}`} onClick={()=>setSelected(p.id)}>
        <strong>{p.name}</strong>
        <span>{p.work_number||p.work_name}</span>
        <small>{p.client_name||"—"}</small>
        <small>{p.revision_count} revisão(ões) • {p.part_count} peça(s)</small>
        <small>{p.hotspot_count} ponto(s) • {p.open_comment_count} comentário(s) aberto(s)</small>
      </button>)}
    </div></Card>

    {detail&&<>
      <Card><div className="card-title-row">
        <div>
          <h2>{detail.project.name}</h2>
          <p>{detail.project.work_number||detail.project.work_name} • {detail.project.supplier_name||"Sem fornecedor"}</p>
        </div>
        <div className="zoom-controls">
          <button onClick={()=>setZoom(Math.max(.5,zoom-.25))}>−</button>
          <span>{Math.round(zoom*100)}%</span>
          <button onClick={()=>setZoom(Math.min(3,zoom+.25))}>+</button>
          <button onClick={()=>setZoom(1)}>100%</button>
        </div>
      </div>

      <div className="revision-selector">
        <label>Revisão visualizada</label>
        <select value={selectedRevision} onChange={e=>setSelectedRevision(e.target.value)}>
          <option value="">Arquivo principal</option>
          {detail.revisions.map(r=><option value={r.id} key={r.id}>{r.revision_code} — {tr(r.status)}</option>)}
        </select>
      </div>

      {activeFile?
        <div className="engineering-viewport">
          <div
            ref={imageRef}
            className={`engineering-canvas ${placing?"placing-hotspot":""}`}
            style={{transform:`scale(${zoom})`,transformOrigin:"top left"}}
            onClick={placeHotspot}
          >
            {String(activeFile.mime_type).startsWith("image/")?
              <img src={activeFile.file_data} alt={activeFile.file_name}/>:
              <iframe src={activeFile.file_data} title={activeFile.file_name}/>}
            {visibleHotspots.map((h,index)=><button
              type="button"
              key={h.id}
              className="hotspot"
              style={{left:`${h.x_percent}%`,top:`${h.y_percent}%`}}
              title={`${h.label||"Ponto"} — ${h.part_code||h.part_type||"sem peça"}`}
              onClick={ev=>{ev.stopPropagation(); if(confirm(`Excluir ponto ${h.label||index+1}?`)) void deleteHotspot(h.id)}}
            >
              {index+1}
            </button>)}
          </div>
        </div>:
        <p>Nenhum arquivo anexado ao projeto.</p>}

      <div className="hotspot-toolbar">
        <select value={selectedPart} onChange={e=>setSelectedPart(e.target.value)}>
          <option value="">Ponto sem peça vinculada</option>
          {detail.parts.map(p=><option value={p.id} key={p.id}>{p.code||p.part_type} — {p.environment||"sem ambiente"}</option>)}
        </select>
        <button onClick={()=>setPlacing(!placing)}>{placing?"Cancelar marcação":"Marcar peça no desenho"}</button>
      </div>
      </Card>

      <Card><h2>Revisões</h2>
        <form className="form-grid" onSubmit={createRevision}>
          <input name="revision_code" placeholder="Ex.: R01" required/>
          <input name="title" placeholder="Título da revisão"/>
          <input name="description" placeholder="Descrição"/>
          <select name="status">
            <option value="draft">Rascunho</option>
            <option value="awaiting_review">Aguardando revisão</option>
          </select>
          <button>Criar revisão</button>
        </form>
        <div className="revision-list">
          {detail.revisions.map(r=><article key={r.id}>
            <div>
              <strong>{r.revision_code}</strong>
              <span>{r.title||"Sem título"}</span>
              <small>{tr(r.status)} • {new Date(r.created_at).toLocaleString("pt-BR")}</small>
            </div>
            <div>
              {r.status!=="approved"&&<button onClick={()=>setRevisionStatus(r.id,"approved")}>Aprovar</button>}
              {r.status!=="rejected"&&<button onClick={()=>setRevisionStatus(r.id,"rejected")}>Reprovar</button>}
            </div>
          </article>)}
        </div>
      </Card>

      <Card><h2>Comentários</h2>
        <form className="form-grid" onSubmit={addComment}>
          <input name="comment" placeholder="Comentário técnico" required/>
          <button>Adicionar comentário</button>
        </form>
        <div className="comment-list">
          {detail.comments.map(c=><article key={c.id} className={c.status==="resolved"?"resolved-comment":""}>
            <div>
              <strong>{c.revision_code||"Geral"}</strong>
              <p>{c.comment}</p>
              <small>{c.user_name||"Sistema"} • {new Date(c.created_at).toLocaleString("pt-BR")}</small>
            </div>
            {c.status!=="resolved"&&<button onClick={()=>resolveComment(c.id)}>Resolver</button>}
          </article>)}
        </div>
      </Card>

      <Card><h2>Peças vinculadas ao desenho</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Código</th><th>Ambiente</th><th>Tipo</th><th>Material</th><th>Medidas</th><th>Qtd.</th><th>Origem</th></tr></thead>
          <tbody>{detail.parts.map(p=><tr key={p.id}>
            <td>{p.code||"—"}</td>
            <td>{p.environment||"—"}</td>
            <td>{p.part_type}</td>
            <td>{p.material}</td>
            <td>{p.width||"—"} × {p.height||"—"}</td>
            <td>{p.quantity} {p.unit}</td>
            <td>{tr(p.source)}</td>
          </tr>)}</tbody>
        </table></div>
      </Card>

      <Card><h2>Histórico</h2>
        {detail.history.map(h=><p key={h.id}>
          <strong>{new Date(h.created_at).toLocaleString("pt-BR")}</strong>
          {" — "}{h.user_name||"Sistema"}: {h.action}{h.details&&` — ${h.details}`}
        </p>)}
      </Card>
    </>}
  </>;
}

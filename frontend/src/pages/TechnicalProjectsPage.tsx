import { FormEvent,useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

type Work={id:string;work_number?:string;name:string;client_name?:string};
type Supplier={id:string;name:string};
type Project={id:string;work_id:string;name:string;category:string;status:string;revision:string;work_number?:string;work_name:string;client_name?:string;supplier_name?:string;file_count:number;part_count:number;total_area_m2:number};
type Detail={project:any;files:any[];parts:any[];history:any[]};

function PartDiagram({part}:{part:any}){
  const width=Number(part.width||1200),height=Number(part.height||1900);
  const maxW=180,maxH=180;
  const scale=Math.min(maxW/Math.max(width,1),maxH/Math.max(height,1));
  const w=Math.max(40,width*scale),h=Math.max(40,height*scale);
  return <svg width="220" height="230" viewBox="0 0 220 230" className="part-diagram">
    <rect x={(220-w)/2} y={20} width={w} height={h} fill="#dff6fa" stroke="#155e75" strokeWidth="2"/>
    {String(part.part_type).toLowerCase().includes("correr")&&
      <line x1="110" y1="20" x2="110" y2={20+h} stroke="#155e75" strokeWidth="1.5"/>}
    <line x1={(220-w)/2} y1={30+h} x2={(220+w)/2} y2={30+h} stroke="#111827"/>
    <text x="110" y={48+h} textAnchor="middle" fontSize="12">{width} mm</text>
    <line x1={(220+w)/2+10} y1="20" x2={(220+w)/2+10} y2={20+h} stroke="#111827"/>
    <text x={(220+w)/2+18} y={20+h/2} fontSize="12" transform={`rotate(90 ${(220+w)/2+18} ${20+h/2})`}>{height} mm</text>
    <text x="110" y="220" textAnchor="middle" fontSize="12">{part.part_type} • {part.material}</text>
  </svg>;
}

export function TechnicalProjectsPage(){
  const[projects,setProjects]=useState<Project[]>([]);
  const[works,setWorks]=useState<Work[]>([]);
  const[suppliers,setSuppliers]=useState<Supplier[]>([]);
  const[selected,setSelected]=useState("");
  const[detail,setDetail]=useState<Detail|null>(null);
  const[error,setError]=useState("");
  const[previewPart,setPreviewPart]=useState<any>(null);

  async function load(){
    const [p,w,s]=await Promise.all([
      api<Project[]>("/technical-projects"),
      api<Work[]>("/operations/works"),
      api<Supplier[]>("/suppliers")
    ]);
    setProjects(p);setWorks(w);setSuppliers(s);
  }
  useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(selected)void api<Detail>(`/technical-projects/${selected}`).then(setDetail).catch(e=>setError(e.message));else setDetail(null)},[selected]);

  async function createProject(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    try{const r:any=await api("/technical-projects",{method:"POST",body:JSON.stringify(payload)});form.reset();await load();setSelected(r.id)}
    catch(err){setError(err instanceof Error?err.message:"Erro")}
  }

  async function uploadFile(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;
    const file=(new FormData(form).get("file") as File);
    if(!file)return;
    const reader=new FileReader();
    reader.onload=async()=>{
      try{
        await api(`/technical-projects/${selected}/files`,{
          method:"POST",
          body:JSON.stringify({
            file_name:file.name,mime_type:file.type||"application/octet-stream",
            file_size:file.size,file_data:reader.result,
            revision:(new FormData(form).get("revision")||"R00"),
            is_primary:Boolean(new FormData(form).get("is_primary"))
          })
        });
        form.reset();setDetail(await api(`/technical-projects/${selected}`));
      }catch(err){setError(err instanceof Error?err.message:"Erro")}
    };
    reader.readAsDataURL(file);
  }

  async function addPart(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    try{
      const part=await api(`/technical-projects/${selected}/parts`,{method:"POST",body:JSON.stringify(payload)});
      form.reset();setPreviewPart(part);setDetail(await api(`/technical-projects/${selected}`));
    }catch(err){setError(err instanceof Error?err.message:"Erro")}
  }

  async function generateMaterials(){
    try{
      const r:any=await api(`/technical-projects/${selected}/generate-materials`,{method:"POST"});
      alert(`${r.generated} material(is) gerado(s) para a obra.`);
      setDetail(await api(`/technical-projects/${selected}`));
    }catch(err){setError(err instanceof Error?err.message:"Erro")}
  }

  const primaryFile=useMemo(()=>detail?.files.find(f=>f.is_primary)||detail?.files[0],[detail]);

  return <><PageHeader title="Projetos técnicos" subtitle="Arquivos, revisões, peças e materiais vinculados à obra."/>
    {error&&<ErrorBox message={error}/>}
    <Card><h2>Novo projeto técnico</h2><form className="form-grid" onSubmit={createProject}>
      <select name="work_id" required defaultValue=""><option value="" disabled>Obra</option>{works.map(w=><option value={w.id} key={w.id}>{w.work_number||w.name} — {w.client_name||""}</option>)}</select>
      <select name="supplier_id" defaultValue=""><option value="">Fornecedor</option>{suppliers.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select>
      <input name="name" placeholder="Nome do projeto" required/>
      <select name="category"><option value="glass">Vidros</option><option value="aluminum">Alumínio</option><option value="acm">ACM</option><option value="facade">Fachada</option><option value="structural">Estrutural</option><option value="architectural">Arquitetônico</option><option value="other">Outro</option></select>
      <input name="revision" placeholder="Revisão" defaultValue="R00"/>
      <input name="project_date" type="date"/>
      <input name="description" placeholder="Descrição"/>
      <button>Criar projeto</button>
    </form></Card>

    <Card><h2>Projetos cadastrados</h2><div className="project-grid">
      {projects.map(p=><button key={p.id} className={`project-tile ${selected===p.id?"selected-project":""}`} onClick={()=>setSelected(p.id)}>
        <strong>{p.name}</strong><span>{p.work_number||p.work_name}</span><small>{p.client_name||"—"}</small>
        <small>{tr(p.category)} • {p.revision} • {tr(p.status)}</small>
        <small>{p.file_count} arquivo(s) • {p.part_count} peça(s) • {p.total_area_m2} m²</small>
      </button>)}
    </div></Card>

    {detail&&<>
      <Card><h2>{detail.project.name}</h2>
        <p><strong>Obra:</strong> {detail.project.work_number||detail.project.work_name} | <strong>Fornecedor:</strong> {detail.project.supplier_name||"—"} | <strong>Revisão:</strong> {detail.project.revision}</p>
        {primaryFile&&<div className="technical-preview">
          {String(primaryFile.mime_type).startsWith("image/")?
            <img src={primaryFile.file_data} alt={primaryFile.file_name}/>:
            <iframe src={primaryFile.file_data} title={primaryFile.file_name}/>}
        </div>}
      </Card>

      <Card><h2>Anexar arquivo do fornecedor</h2><form className="form-grid" onSubmit={uploadFile}>
        <input type="file" name="file" accept="image/*,.pdf" required/>
        <input name="revision" defaultValue={detail.project.revision||"R00"} placeholder="Revisão"/>
        <label><input type="checkbox" name="is_primary"/> Arquivo principal</label>
        <button>Anexar</button>
      </form>
      <div className="file-list">{detail.files.map(f=><a key={f.id} href={f.file_data} target="_blank" rel="noreferrer">{f.file_name} — {f.revision}</a>)}</div>
      </Card>

      <Card><h2>Adicionar peça</h2><form className="form-grid" onSubmit={addPart}>
        <input name="code" placeholder="Código da peça"/>
        <input name="environment" placeholder="Ambiente"/>
        <input name="part_type" placeholder="Tipo: box, porta, janela..." required/>
        <input name="material" placeholder="Material: vidro, alumínio..." required/>
        <input name="width" type="number" step="0.01" placeholder="Largura (mm)"/>
        <input name="height" type="number" step="0.01" placeholder="Altura (mm)"/>
        <input name="thickness" placeholder="Espessura"/>
        <input name="color" placeholder="Cor"/>
        <input name="quantity" type="number" min="0.001" step="0.001" defaultValue="1"/>
        <select name="unit"><option value="un">un</option><option value="m">m</option><option value="m2">m²</option><option value="kg">kg</option></select>
        <input name="processing" placeholder="Beneficiamento"/>
        <input name="hardware" placeholder="Ferragens"/>
        <input name="opening_direction" placeholder="Sentido de abertura"/>
        <input name="parking_side" placeholder="Lado de estacionamento"/>
        <input name="notes" placeholder="Observações"/>
        <button>Adicionar peça</button>
      </form>
      {previewPart&&<PartDiagram part={previewPart}/>}
      </Card>

      <Card><div className="card-title-row"><h2>Peças do projeto</h2><button onClick={generateMaterials}>Gerar materiais da obra</button></div>
      <div className="parts-layout">
        <div className="table-wrap"><table><thead><tr><th>Código</th><th>Ambiente</th><th>Tipo</th><th>Material</th><th>Medidas</th><th>Esp.</th><th>Cor</th><th>Qtde</th><th>Material gerado</th></tr></thead>
          <tbody>{detail.parts.map(p=><tr key={p.id} onClick={()=>setPreviewPart(p)}>
            <td>{p.code||"—"}</td><td>{p.environment||"—"}</td><td>{p.part_type}</td><td>{p.material}</td>
            <td>{p.width||"—"} × {p.height||"—"}</td><td>{p.thickness||"—"}</td><td>{p.color||"—"}</td><td>{p.quantity} {p.unit}</td>
            <td>{p.generated_material_id?"Sim":"Não"}</td>
          </tr>)}</tbody>
        </table></div>
        {previewPart&&<PartDiagram part={previewPart}/>}
      </div></Card>

      <Card><h2>Histórico</h2>{detail.history.map(h=><p key={h.id}><strong>{new Date(h.created_at).toLocaleString("pt-BR")}</strong> — {h.user_name||"Sistema"}: {h.action} {h.details&&`— ${h.details}`}</p>)}</Card>
    </>}
  </>;
}

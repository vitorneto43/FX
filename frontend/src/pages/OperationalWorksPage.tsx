import { FormEvent,useEffect,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

type Work={id:string;work_number:string;name:string;client_name?:string;service_type?:string;operational_stage:string;planned_date?:string;scheduled_date?:string;responsible_name?:string;pending_materials:number;glass_to_order:number};
type Detail={work:any;scope:any;plan:any;glass:any[];materials:any[];history:any[]};
const stageLabels:any={planning:"Planejamento",review:"Revisão",purchases:"Compras",awaiting_delivery:"Aguardando entrega",conference:"Conferência",separation:"Separação",ready_to_schedule:"Pronta para agendar",scheduled:"Agendada",execution:"Em execução",pending:"Pendente",completed:"Concluída"};

export function OperationalWorksPage(){
  const[works,setWorks]=useState<Work[]>([]);const[selected,setSelected]=useState("");const[detail,setDetail]=useState<Detail|null>(null);const[error,setError]=useState("");
  const load=()=>api<Work[]>("/operations/works").then(setWorks);
  useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(selected)void api<Detail>(`/operations/works/${selected}`).then(setDetail).catch(e=>setError(e.message));else setDetail(null)},[selected]);

  async function addMaterial(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));
    try{await api(`/operations/works/${selected}/materials`,{method:"POST",body:JSON.stringify(data)});form.reset();setDetail(await api(`/operations/works/${selected}`));}
    catch(err){setError(err instanceof Error?err.message:"Erro")}
  }
  async function addGlass(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));
    try{await api(`/operations/works/${selected}/glass`,{method:"POST",body:JSON.stringify(data)});form.reset();setDetail(await api(`/operations/works/${selected}`));}
    catch(err){setError(err instanceof Error?err.message:"Erro")}
  }
  async function changeStage(stage:string){
    await api(`/operations/works/${selected}/stage`,{method:"PUT",body:JSON.stringify({stage})});
    setDetail(await api(`/operations/works/${selected}`));await load();
  }

  return <><PageHeader title="Obras" subtitle="A obra é a entidade central de todo o processo."/>
    {error&&<ErrorBox message={error}/>}
    <Card><div className="table-wrap"><table><thead><tr><th>Obra</th><th>Cliente</th><th>Serviço</th><th>Etapa</th><th>Data</th><th>Pendência</th></tr></thead>
      <tbody>{works.map(w=><tr key={w.id} onClick={()=>setSelected(w.id)} className={selected===w.id?"selected-row":""}>
        <td>{w.work_number}</td><td>{w.client_name||"—"}</td><td>{w.service_type||w.name}</td><td>{stageLabels[w.operational_stage]}</td>
        <td>{w.scheduled_date||w.planned_date?new Date(w.scheduled_date||w.planned_date!).toLocaleDateString("pt-BR"):"—"}</td>
        <td>{w.glass_to_order>0?"Vidro a pedir":w.pending_materials>0?`${w.pending_materials} materiais`:"—"}</td></tr>)}</tbody>
    </table></div></Card>
    {detail&&<>
      <Card><h2>{detail.work.work_number} — {detail.work.name}</h2>
        <p><strong>Cliente:</strong> {detail.work.client_name||"—"} | <strong>Local:</strong> {detail.work.location_name||"—"} | <strong>Instalação:</strong> {detail.work.installation_name||"—"}</p>
        <div className="stage-buttons">{Object.entries(stageLabels).map(([k,v])=><button key={k} onClick={()=>changeStage(k)} className={detail.work.operational_stage===k?"active-stage":""}>{String(v)}</button>)}</div>
      </Card>
      <Card><h2>Materiais operacionais</h2><form className="form-grid" onSubmit={addMaterial}>
        <input name="free_text_name" placeholder="Material" required/><input name="category" placeholder="Categoria"/>
        <input name="model" placeholder="Modelo"/><input name="color" placeholder="Cor"/><input name="measurement" placeholder="Medida"/>
        <input name="required_quantity" type="number" step="0.001" min="0" placeholder="Quantidade" required/>
        <select name="origin"><option value="buy">Comprar</option><option value="stock">Retirar do estoque</option><option value="reused">Reaproveitado</option><option value="customer_supplied">Fornecido pelo cliente</option></select>
        <select name="status"><option value="to_define">A definir</option><option value="requested">Solicitado</option><option value="purchased">Comprado</option><option value="awaiting_delivery">Aguardando entrega</option><option value="received">Recebido</option><option value="checked">Conferido</option><option value="separated">Separado</option><option value="loaded">Carregado</option><option value="used">Utilizado</option><option value="returned">Devolvido</option><option value="divergence">Com divergência</option></select>
        <input name="responsible_name" placeholder="Responsável"/><button>Adicionar material</button>
      </form><div className="table-wrap"><table><thead><tr><th>Material</th><th>Categoria</th><th>Qtde</th><th>Origem</th><th>Status</th><th>Responsável</th></tr></thead>
        <tbody>{detail.materials.map(m=><tr key={m.id}><td>{m.free_text_name}</td><td>{m.category||"—"}</td><td>{m.required_quantity}</td><td>{tr(m.origin)}</td><td>{tr(m.status)}</td><td>{m.responsible_name||"—"}</td></tr>)}</tbody>
      </table></div></Card>
      <Card><h2>Vidros</h2><form className="form-grid" onSubmit={addGlass}>
        <input name="environment" placeholder="Ambiente"/><input name="identification" placeholder="Identificação"/>
        <input name="glass_type" placeholder="Tipo"/><input name="thickness" placeholder="Espessura"/><input name="color" placeholder="Cor"/>
        <input name="width" type="number" step="0.01" placeholder="Largura"/><input name="height" type="number" step="0.01" placeholder="Altura"/>
        <input name="quantity" type="number" min="1" value="1" readOnly/><input name="processing" placeholder="Beneficiamento"/><button>Adicionar vidro</button>
      </form><div className="table-wrap"><table><thead><tr><th>Ambiente</th><th>Identificação</th><th>Tipo</th><th>Medida</th><th>Qtde</th><th>Situação</th></tr></thead>
        <tbody>{detail.glass.map(g=><tr key={g.id}><td>{g.environment||"—"}</td><td>{g.identification||"—"}</td><td>{g.glass_type||"—"}</td><td>{g.width} × {g.height}</td><td>{g.quantity}</td><td>{!g.request_date?"A pedir":!g.received?"Pedido":!g.checked?"Recebido — conferir":"Conferido"}</td></tr>)}</tbody>
      </table></div></Card>
      <Card><h2>Histórico</h2>{detail.history.map(h=><p key={h.id}><strong>{new Date(h.created_at).toLocaleString("pt-BR")}</strong> — {h.user_name||"Sistema"}: {h.action} {h.details&&`— ${h.details}`}</p>)}</Card>
    </>}
  </>;
}

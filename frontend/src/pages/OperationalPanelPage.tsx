import { FormEvent,useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

type Task={
  id:string;work_id:string;work_number?:string;work_name:string;client_name?:string;
  task_type:string;title:string;description?:string;responsible_name?:string;
  due_date?:string;priority:string;status:string;source:string;operational_stage:string;
};
type Work={
  id:string;work_number:string;name:string;client_name?:string;operational_stage:string;
  planned_date?:string;scheduled_date?:string;responsible_name?:string;
  open_tasks:number;critical_tasks:number;
};
type Data={
  counts:{open:number;in_progress:number;blocked:number;critical:number;overdue:number};
  tasks:Task[];works:Work[];upcoming:Work[];
};

const stages=[
  ["planning","Planejamento"],["review","Revisão"],["purchases","Compras"],
  ["awaiting_delivery","Aguardando entrega"],["conference","Conferência"],
  ["separation","Separação"],["ready_to_schedule","Pronta para agendar"],
  ["scheduled","Agendada"],["execution","Em execução"],["completed","Concluída"]
] as const;

export function OperationalPanelPage(){
  const[data,setData]=useState<Data|null>(null);
  const[error,setError]=useState("");
  const[filter,setFilter]=useState({stage:"",responsible:"",priority:"",status:""});
  const[activeIndicator,setActiveIndicator]=useState<string>("");

  async function load(){
    const query=new URLSearchParams();
    Object.entries(filter).forEach(([k,v])=>{if(v)query.set(k,v)});
    const result=await api<Data>(`/operational-panel?${query.toString()}`);
    setData(result);
  }
  useEffect(()=>{void load().catch(e=>setError(e.message));},[filter.stage,filter.priority,filter.status]);

  const shownTasks=useMemo(()=>{
    if(!data)return[];
    if(activeIndicator==="critical")return data.tasks.filter(t=>t.priority==="critical"&&["open","in_progress","blocked"].includes(t.status));
    if(activeIndicator==="overdue")return data.tasks.filter(t=>t.due_date&&new Date(t.due_date)<new Date()&&["open","in_progress","blocked"].includes(t.status));
    if(activeIndicator)return data.tasks.filter(t=>t.status===activeIndicator);
    return data.tasks;
  },[data,activeIndicator]);

  async function createTask(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");
    const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));
    try{
      await api("/operational-panel/tasks",{method:"POST",body:JSON.stringify(payload)});
      form.reset();await load();
    }catch(err){setError(err instanceof Error?err.message:"Erro")}
  }

  async function updateTask(id:string,status:string){
    try{
      await api(`/operational-panel/tasks/${id}`,{method:"PUT",body:JSON.stringify({status})});
      await load();
    }catch(err){setError(err instanceof Error?err.message:"Erro")}
  }

  async function move(workId:string,toStage:string){
    setError("");
    try{
      await api(`/operational-panel/works/${workId}/move`,{
        method:"POST",body:JSON.stringify({to_stage:toStage})
      });
      await load();
    }catch(err:any){
      setError(err?.message||"Movimentação bloqueada.");
    }
  }

  return <><PageHeader title="Painel Operacional" subtitle="Obras e pendências que exigem ação."/>
    {error&&<ErrorBox message={error}/>}
    <Card><h2>Filtros</h2><div className="form-grid">
      <select value={filter.stage} onChange={e=>setFilter({...filter,stage:e.target.value})}>
        <option value="">Todas as etapas</option>{stages.map(([k,l])=><option value={k} key={k}>{l}</option>)}
      </select>
      <input placeholder="Responsável" value={filter.responsible} onChange={e=>setFilter({...filter,responsible:e.target.value})}/>
      <select value={filter.priority} onChange={e=>setFilter({...filter,priority:e.target.value})}>
        <option value="">Todas as prioridades</option><option value="critical">Crítica</option><option value="high">Alta</option><option value="normal">Normal</option><option value="low">Baixa</option>
      </select>
      <select value={filter.status} onChange={e=>setFilter({...filter,status:e.target.value})}>
        <option value="">Todos os status</option><option value="open">Aberta</option><option value="in_progress">Em andamento</option><option value="blocked">Bloqueada</option><option value="resolved">Resolvida</option>
      </select>
      <button onClick={()=>void load()}>Aplicar filtros</button>
    </div></Card>

    <div className="metric-grid">
      {[
        ["open","Abertas",data?.counts.open||0],
        ["in_progress","Em andamento",data?.counts.in_progress||0],
        ["blocked","Bloqueadas",data?.counts.blocked||0],
        ["critical","Críticas",data?.counts.critical||0],
        ["overdue","Atrasadas",data?.counts.overdue||0]
      ].map(([key,label,value])=><button className="metric-button" key={String(key)} onClick={()=>setActiveIndicator(activeIndicator===key?"":String(key))}>
        <strong>{value}</strong><span>{label}</span>
      </button>)}
    </div>

    <Card><h2>Nova pendência manual</h2><form className="form-grid" onSubmit={createTask}>
      <select name="work_id" required defaultValue=""><option value="" disabled>Obra</option>{data?.works.map(w=><option value={w.id} key={w.id}>{w.work_number} — {w.client_name||w.name}</option>)}</select>
      <input name="task_type" placeholder="Tipo" required/><input name="title" placeholder="Pendência" required/>
      <input name="responsible_name" placeholder="Responsável"/><input name="due_date" type="date"/>
      <select name="priority"><option value="normal">Normal</option><option value="high">Alta</option><option value="critical">Crítica</option><option value="low">Baixa</option></select>
      <select name="status"><option value="open">Aberta</option><option value="in_progress">Em andamento</option><option value="blocked">Bloqueada</option></select>
      <input name="description" placeholder="Descrição"/><button>Criar pendência</button>
    </form></Card>

    <Card><h2>Pendências prioritárias</h2><div className="table-wrap"><table>
      <thead><tr><th>Prioridade</th><th>Obra</th><th>Cliente</th><th>Pendência</th><th>Responsável</th><th>Prazo</th><th>Status</th><th></th></tr></thead>
      <tbody>{shownTasks.map(t=><tr key={t.id}>
        <td>{tr(t.priority)}</td><td>{t.work_number||t.work_name}</td><td>{t.client_name||"—"}</td>
        <td><strong>{t.title}</strong>{t.source==="automatic"&&<small> automática</small>}</td>
        <td>{t.responsible_name||"—"}</td><td>{t.due_date?new Date(t.due_date).toLocaleDateString("pt-BR"):"—"}</td>
        <td>{tr(t.status)}</td><td>{t.status!=="resolved"&&<button onClick={()=>updateTask(t.id,"resolved")}>Resolver</button>}</td>
      </tr>)}</tbody>
    </table></div></Card>

    <Card><h2>Kanban por macroetapa</h2><div className="kanban">
      {stages.map(([stage,label],stageIndex)=><section className="kanban-col" key={stage}><h3>{label}</h3>
        {data?.works.filter(w=>w.operational_stage===stage).map(w=><article className="work-card" key={w.id}>
          <strong>{w.work_number}</strong><span>{w.client_name||w.name}</span>
          {Number(w.open_tasks)>0&&<em>{w.open_tasks} pendência(s)</em>}
          {stageIndex<stages.length-1&&<button onClick={()=>move(w.id,stages[stageIndex+1][0])}>Avançar</button>}
        </article>)}
      </section>)}
    </div></Card>

    <Card><h2>Próximas obras</h2><div className="table-wrap"><table>
      <thead><tr><th>Data</th><th>Obra</th><th>Cliente</th><th>Etapa</th><th>Responsável</th><th>Pendências</th></tr></thead>
      <tbody>{data?.upcoming.map(w=><tr key={w.id}>
        <td>{new Date(w.scheduled_date||w.planned_date!).toLocaleDateString("pt-BR")}</td>
        <td>{w.work_number}</td><td>{w.client_name||"—"}</td><td>{tr(w.operational_stage)}</td>
        <td>{w.responsible_name||"—"}</td><td>{w.open_tasks}</td>
      </tr>)}</tbody>
    </table></div></Card>
  </>;
}

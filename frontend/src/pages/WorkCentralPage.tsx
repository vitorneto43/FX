import { FormEvent,useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

type Stage="new_work"|"purchases"|"scheduling"|"execution"|"completed";
type WorkSummary={id:string;work_number:string;name:string;client_name?:string;crm_number?:string;flow_stage:Stage;waiting_reason?:string;waiting_since?:string;responsible_name?:string;technical_manager?:string;planned_date?:string;scheduled_date?:string;open_task_count:number;critical_task_count:number;progress_percent:number;service_count:number;checklist_pending_count:number;};
type WorkDetail={work:any;services:any[];tasks:any[];materials:any[];glass:any[];purchases:any[];documents:any[];history:any[];checklist:any[];specs:any[];photos:any[];stageHistory:any[];};

const stages:{key:Stage;label:string}[]=[
  {key:"new_work",label:"Nova Obra"},{key:"purchases",label:"Compras"},{key:"scheduling",label:"Agendamento"},{key:"execution",label:"Em Execução"},{key:"completed",label:"Finalizada"}
];
const tabs=["Resumo","Checklist","Ficha Técnica","Serviços","Vidros e materiais","Compras","Fotos","Pendências","Documentos","Histórico"];
const waitingReasons=["","Aguardando vidro","Aguardando fornecedor","Aguardando cliente","Aguardando pagamento","Aguardando equipe","Aguardando material","Outro"];
const stageLabel=(s:string)=>stages.find(x=>x.key===s)?.label||s;

export function WorkCentralPage(){
  const[works,setWorks]=useState<WorkSummary[]>([]);
  const[selected,setSelected]=useState("");
  const[detail,setDetail]=useState<WorkDetail|null>(null);
  const[tab,setTab]=useState("Resumo");
  const[error,setError]=useState("");
  const[saving,setSaving]=useState(false);
  const[specValues,setSpecValues]=useState<Record<string,string>>({});

  async function loadWorks(){setWorks(await api<WorkSummary[]>("/work-central"));}
  async function loadDetail(id:string){
    const d=await api<WorkDetail>(`/work-central/${id}`);
    setDetail(d);
    setSpecValues(Object.fromEntries(d.specs.map(s=>[s.field_key,s.field_value||""])));
  }
  async function refresh(){if(selected)await loadDetail(selected);await loadWorks();}

  useEffect(()=>{void loadWorks().catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(selected)void loadDetail(selected).catch(e=>setError(e.message));else setDetail(null);},[selected]);

  const openTasks=useMemo(()=>detail?.tasks.filter(t=>["open","in_progress","blocked"].includes(t.status))||[],[detail]);
  const currentChecklist=useMemo(()=>detail?.checklist.filter(i=>i.stage===detail.work.flow_stage)||[],[detail]);
  const checklistDone=currentChecklist.filter(i=>i.completed).length;

  async function run(action:()=>Promise<any>){
    try{setSaving(true);setError("");await action();await refresh();}
    catch(err){setError(err instanceof Error?err.message:"Erro");}
    finally{setSaving(false);}
  }

  async function changeStage(stage:Stage){await run(()=>api(`/work-central/${selected}/stage`,{method:"PUT",body:JSON.stringify({stage})}));}
  async function setWaiting(reason:string){await run(()=>api(`/work-central/${selected}/waiting`,{method:"PUT",body:JSON.stringify({reason})}));}
  async function toggleChecklist(item:any){await run(()=>api(`/work-central/checklist/${item.id}`,{method:"PUT",body:JSON.stringify({completed:!item.completed})}));}
  async function saveSpecs(){
    if(!detail)return;
    const specs=detail.specs.map(s=>({...s,field_value:specValues[s.field_key]??""}));
    await run(()=>api(`/work-central/${selected}/specs`,{method:"PUT",body:JSON.stringify({specs})}));
  }

  async function addService(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const payload=Object.fromEntries(new FormData(form));
    await run(()=>api(`/work-central/${selected}/services`,{method:"POST",body:JSON.stringify(payload)}));form.reset();
  }
  async function addTask(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const payload=Object.fromEntries(new FormData(form));
    await run(()=>api(`/work-central/${selected}/tasks`,{method:"POST",body:JSON.stringify(payload)}));form.reset();
  }
  async function resolveTask(taskId:string){await run(()=>api(`/work-central/tasks/${taskId}`,{method:"PUT",body:JSON.stringify({status:"resolved"})}));}
  async function addPhoto(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const payload=Object.fromEntries(new FormData(form));
    await run(()=>api(`/work-central/${selected}/photos`,{method:"POST",body:JSON.stringify(payload)}));form.reset();
  }

  return <>
    <PageHeader title="Minhas obras e projetos" subtitle="Cada projeto fica separado. Toque em um para ver etapas, materiais, compras, fotos e documentos."/>
    {error&&<ErrorBox message={error}/>}
    <NewProject open={works.length===0} onCreated={async id=>{setError("");await loadWorks();setSelected(id);setTab("Resumo");}} onError={setError}/>

    <div className="v9-kanban">
      {stages.map(stage=><section className="v9-kanban-column" key={stage.key}>
        <header><strong>{stage.label}</strong><span>{works.filter(w=>w.flow_stage===stage.key).length}</span></header>
        <div className="v9-kanban-cards">
          {works.filter(w=>w.flow_stage===stage.key).map(w=><button key={w.id} className={`v9-work-card ${selected===w.id?"selected-work":""}`} onClick={()=>{setSelected(w.id);setTab("Resumo")}}>
            <div className="work-list-top"><strong>Obra {w.work_number}</strong>{Number(w.open_task_count)>0&&<span className="task-badge">{w.open_task_count}</span>}</div>
            <span>{w.name}</span>
            {w.client_name&&<small>{w.client_name}</small>}
            <small>{w.service_count} serviço(s) • {w.checklist_pending_count||0} checklist pendente(s)</small>
            {w.waiting_reason&&<em className="v9-waiting">⚠ {w.waiting_reason}</em>}
            <div className="progress-track"><div style={{width:`${w.progress_percent}%`}}/></div>
          </button>)}
        </div>
      </section>)}
    </div>

    {detail&&<>
      <div className="work-sticky-header v9-sticky">
        <div><strong>Obra {detail.work.work_number}</strong><span>{detail.work.name}{detail.work.client_name?` · ${detail.work.client_name}`:""}</span></div>
        <div className="work-header-meta">
          <span>Etapa: <b>{stageLabel(detail.work.flow_stage)}</b></span>
          <span>CRM: {detail.work.crm_number||"—"}</span>
          <span>Responsável: {detail.work.technical_manager||detail.work.responsible_name||"—"}</span>
          <span>Prevista: {(detail.work.scheduled_date||detail.work.planned_date)?new Date(detail.work.scheduled_date||detail.work.planned_date).toLocaleDateString("pt-BR"):"—"}</span>
        </div>
      </div>

      <Card>
        <div className="v9-stage-control">
          <div><strong>Fluxo da obra</strong><div className="v9-stage-buttons">{stages.map(s=><button disabled={saving||detail.work.flow_stage===s.key} className={detail.work.flow_stage===s.key?"active-stage":""} onClick={()=>changeStage(s.key)} key={s.key}>{s.label}</button>)}</div></div>
          <label>Motivo da espera<select value={detail.work.waiting_reason||""} disabled={saving} onChange={e=>setWaiting(e.target.value)}>{waitingReasons.map(r=><option key={r} value={r}>{r||"Sem espera / em andamento"}</option>)}</select></label>
        </div>
        {detail.work.flow_stage==="completed"&&<p>Obra finalizada. <a href={`https://www.veigasoftwares.com.br/ant/?em=FX&pedido=${encodeURIComponent(`Faça o relatório da obra ${detail.work.work_number}, com gráficos e apresentação`)}`} target="_blank" rel="noopener">Gerar relatório com o ANT</a></p>}
        {detail.work.waiting_reason&&<p className="v9-waiting-banner">⚠ Esta obra está parada: <strong>{detail.work.waiting_reason}</strong>{detail.work.waiting_since&&<> desde {new Date(detail.work.waiting_since).toLocaleString("pt-BR")}</>}</p>}
      </Card>

      <div className="work-tabs">{tabs.map(t=><button key={t} className={tab===t?"active-work-tab":""} onClick={()=>setTab(t)}>{t}{t==="Pendências"&&openTasks.length>0&&<span>{openTasks.length}</span>}</button>)}</div>

      {tab==="Resumo"&&<>
        <div className="work-summary-grid">
          <Card><h2>Etapa atual</h2><div className="big-progress">{stageLabel(detail.work.flow_stage)}</div><p>Progresso operacional: {detail.work.progress_percent}%</p></Card>
          <Card><h2>Checklist da etapa</h2><div className="big-task-count">{checklistDone}/{currentChecklist.length}</div><button onClick={()=>setTab("Checklist")}>Abrir checklist</button></Card>
          <Card><h2>Pendências</h2><div className="big-task-count">{openTasks.length}</div><p>Vidros a pedir: {detail.work.glass_to_order_count}</p><p>Materiais incompletos: {detail.work.incomplete_material_count}</p></Card>
        </div>
        <Card><h2>Próximo passo</h2>{currentChecklist.length===0?<p>A etapa atual não possui checklist obrigatório.</p>:currentChecklist.every(i=>i.completed)?<p>Checklist concluído. A obra pode avançar para a próxima etapa.</p>:<p>Conclua os itens pendentes do checklist antes de avançar.</p>}</Card>
      </>}

      {tab==="Checklist"&&<Card><h2>Checklist permanente</h2>
        <div className="v9-checklist-groups">{stages.filter(s=>s.key!=="completed").map(s=><section key={s.key}><h3>{s.label}</h3>{detail.checklist.filter(i=>i.stage===s.key).map(item=><label className={`v9-check-item ${item.completed?"done":""}`} key={item.id}><input type="checkbox" checked={item.completed} disabled={saving} onChange={()=>toggleChecklist(item)}/><span><strong>{item.label}</strong>{item.completed&&<small>Concluído {item.completed_at?new Date(item.completed_at).toLocaleString("pt-BR"):""} {item.completed_by_name?`por ${item.completed_by_name}`:""}</small>}</span></label>)}</section>)}</div>
      </Card>}

      {tab==="Ficha Técnica"&&<Card><h2>Ficha Técnica Permanente</h2><div className="v9-spec-grid">{detail.specs.map(s=><label key={s.id}>{s.field_label}<input value={specValues[s.field_key]??""} onChange={e=>setSpecValues(v=>({...v,[s.field_key]:e.target.value}))}/></label>)}</div><button disabled={saving} onClick={saveSpecs}>Salvar ficha técnica</button></Card>}

      {tab==="Serviços"&&<><Card><h2>Adicionar serviço</h2><form className="form-grid" onSubmit={addService}><select name="service_type" required defaultValue=""><option value="" disabled>Tipo de serviço</option><option>Manutenção de sacada</option><option>Instalação de sacada</option><option>Manutenção de box</option><option>Instalação de box</option><option>Manutenção de telhado</option><option>Instalação de telhado</option><option>Instalação de espelho</option><option>Instalação de porta</option><option>Caixa de condensadora</option></select><input name="environment" placeholder="Ambiente" required/><input name="technical_responsible" placeholder="Responsável técnico"/><input name="description" placeholder="Descrição"/><button disabled={saving}>Adicionar serviço</button></form></Card><Card><h2>Serviços da obra</h2><div className="service-card-grid">{detail.services.map(s=><article key={s.id} className="service-card"><strong>{s.service_type}</strong><span>{s.environment}</span><small>Responsável: {s.technical_responsible||"—"}</small><small>Status: {tr(s.status)}</small><small>Materiais: {s.material_count}</small><small>Vidros: {s.glass_count}</small></article>)}</div></Card></>}

      {tab==="Vidros e materiais"&&<><Card><h2>Vidros</h2><div className="table-wrap"><table><thead><tr><th>Serviço</th><th>Tipo</th><th>Medidas</th><th>Qtd.</th><th>Status</th></tr></thead><tbody>{detail.glass.map(g=><tr key={g.id}><td>{g.service_type||"—"}</td><td>{g.glass_type||"—"}</td><td>{g.width||"—"} × {g.height||"—"}</td><td>{g.quantity}</td><td>{!g.request_date?"A pedir":!g.received?"Pedido":!g.checked?"Recebido":"Conferido"}</td></tr>)}</tbody></table></div></Card><Card><h2>Materiais</h2><div className="table-wrap"><table><thead><tr><th>Serviço</th><th>Material</th><th>Categoria</th><th>Quantidade</th><th>Status</th></tr></thead><tbody>{detail.materials.map(m=><tr key={m.id}><td>{m.service_type||"—"}</td><td>{m.free_text_name||m.product_id}</td><td>{m.category||"—"}</td><td>{m.required_quantity}</td><td>{tr(m.status)}</td></tr>)}</tbody></table></div></Card></>}

      {tab==="Compras"&&<Card><h2>Compras da obra</h2><div className="table-wrap"><table><thead><tr><th>Data</th><th>Status</th><th>Observações</th></tr></thead><tbody>{detail.purchases.map(p=><tr key={p.id}><td>{new Date(p.created_at).toLocaleDateString("pt-BR")}</td><td>{tr(p.status)}</td><td>{p.notes||"—"}</td></tr>)}</tbody></table></div></Card>}

      {tab==="Fotos"&&<><Card><h2>Adicionar foto à obra</h2><p className="muted">Use a URL do arquivo já armazenado pelo sistema/storage. A foto fica vinculada permanentemente à obra.</p><form className="form-grid" onSubmit={addPhoto}><select name="category" required><option value="before">Antes</option><option value="during">Durante</option><option value="after">Depois</option></select><input name="file_url" type="url" placeholder="URL da foto" required/><input name="file_name" placeholder="Nome do arquivo"/><input name="caption" placeholder="Legenda"/><button disabled={saving}>Adicionar foto</button></form></Card><div className="v9-photo-columns">{["before","during","after"].map(cat=><Card key={cat}><h2>{cat==="before"?"Antes":cat==="during"?"Durante":"Depois"}</h2><div className="v9-photo-grid">{detail.photos.filter(p=>p.category===cat).map(p=><a href={p.file_url} target="_blank" rel="noreferrer" key={p.id}><img src={p.file_url} alt={p.caption||p.file_name||"Foto da obra"}/><span>{p.caption||p.file_name||"Foto"}</span></a>)}</div></Card>)}</div></>}

      {tab==="Pendências"&&<><Card><h2>Nova pendência</h2><form className="form-grid" onSubmit={addTask}><select name="service_id" defaultValue=""><option value="">Pendência geral da obra</option>{detail.services.map(s=><option value={s.id} key={s.id}>{s.service_type} — {s.environment}</option>)}</select><input name="task_type" placeholder="Tipo" required/><input name="title" placeholder="Título" required/><input name="description" placeholder="Descrição"/><input name="responsible_name" placeholder="Responsável"/><input name="due_date" type="date"/><select name="priority"><option value="normal">Normal</option><option value="high">Alta</option><option value="critical">Crítica</option><option value="low">Baixa</option></select><button disabled={saving}>Criar pendência</button></form></Card><Card><h2>Central de pendências</h2><div className="task-card-list">{detail.tasks.map(t=><article key={t.id} className={`task-card priority-${t.priority} ${t.status==="resolved"?"resolved-task":""}`}><div><strong>{t.title}</strong><p>{t.description||"Sem descrição."}</p><small>{t.responsible_name||"Sem responsável"} • {t.due_date?new Date(t.due_date).toLocaleDateString("pt-BR"):"Sem prazo"} • {tr(t.status)}</small></div>{t.status!=="resolved"&&<button disabled={saving} onClick={()=>resolveTask(t.id)}>Resolver</button>}</article>)}</div></Card></>}

      {tab==="Documentos"&&<Card><h2>Documentos da obra</h2><div className="table-wrap"><table><thead><tr><th>Título</th><th>Categoria</th><th>Arquivo</th><th>Versão</th><th>Data</th></tr></thead><tbody>{detail.documents.map(d=><tr key={d.id}><td>{d.title}</td><td>{tr(d.category)}</td><td>{d.original_name}</td><td>{d.version}</td><td>{new Date(d.created_at).toLocaleDateString("pt-BR")}</td></tr>)}</tbody></table></div></Card>}

      {tab==="Histórico"&&<><Card><h2>Linha do tempo da obra</h2><div className="v9-timeline">{detail.history.map(h=><article key={h.id}><strong>{new Date(h.created_at).toLocaleString("pt-BR")}</strong><span>{h.user_name||"Sistema"}: {h.action}{h.details&&` — ${h.details}`}</span></article>)}</div></Card><Card><h2>Movimentação entre etapas</h2><div className="v9-timeline">{detail.stageHistory.map(h=><article key={h.id}><strong>{new Date(h.created_at).toLocaleString("pt-BR")}</strong><span>{h.changed_by_name||"Sistema"}: {h.from_stage?`${stageLabel(h.from_stage)} → `:""}{stageLabel(h.to_stage)}{h.reason&&` — ${h.reason}`}</span></article>)}</div></Card></>}
    </>}
  </>;
}

type ClientOption={id:string;name:string};

/** Cadastro rápido: o cliente pode ser um já cadastrado ou digitado na hora. */
function NewProject({open,onCreated,onError}:{open:boolean;onCreated:(id:string)=>Promise<void>;onError:(m:string)=>void}){
  const[show,setShow]=useState(false);
  const[clients,setClients]=useState<ClientOption[]>([]);
  const[clientId,setClientId]=useState("");
  const[saving,setSaving]=useState(false);
  const visible=show||open;
  useEffect(()=>{if(visible)void api<ClientOption[]>("/clients").then(setClients).catch(()=>{});},[visible]);

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const payload=Object.fromEntries(new FormData(form));
    try{
      setSaving(true);
      const w=await api<{id:string}>("/work-central/from-deal",{method:"POST",body:JSON.stringify(payload)});
      form.reset();setClientId("");setShow(false);await onCreated(w.id);
    }catch(err){onError(err instanceof Error?err.message:"Erro");}
    finally{setSaving(false);}
  }

  if(!visible)return <button className="primary-button" onClick={()=>setShow(true)}>+ Novo projeto</button>;
  return <Card><h2>Novo projeto</h2><form className="form-grid" onSubmit={submit}>
    <label>Cliente<select name="client_id" value={clientId} onChange={e=>setClientId(e.target.value)}>
      <option value="">Cliente novo</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {!clientId&&<label>Nome do cliente novo<input name="client_name" required/></label>}
    {!clientId&&<label>Telefone do cliente<input name="client_phone" type="tel"/></label>}
    <label>Nome do projeto<input name="name" placeholder="Ex.: Box do banheiro e espelhos" required/></label>
    <label>Endereço<input name="address"/></label>
    <label>Data prevista<input name="expected_date" type="date"/></label>
    <label>Valor vendido (R$)<input name="contracted_value" type="number" min="0" step="0.01" inputMode="decimal"/></label>
    <label>Responsável<input name="responsible_name"/></label>
    <div className="form-actions"><button disabled={saving}>{saving?"Criando...":"Criar projeto"}</button>
      {!open&&<button type="button" className="ghost-button" onClick={()=>setShow(false)}>Cancelar</button>}</div>
  </form></Card>;
}

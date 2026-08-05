import { FormEvent,useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader,money } from "../components/Common";

type WorkSummary={
  id:string;work_number:string;name:string;client_name?:string;
  crm_number?:string;operational_stage:string;responsible_name?:string;
  planned_date?:string;scheduled_date?:string;open_task_count:number;
  critical_task_count:number;progress_percent:number;service_count:number;
};

type WorkDetail={
  work:any;
  services:any[];
  tasks:any[];
  materials:any[];
  glass:any[];
  purchases:any[];
  documents:any[];
  history:any[];
};

const tabs=[
  "Resumo","Serviços","Planejamento","Vidros e materiais","Revisão",
  "Compras","Conferência e separação","Agenda e execução",
  "Pendências","Documentos","Histórico"
];

const originLabels:any={
  services:"Serviços",
  planning:"Planejamento",
  materials:"Vidros e materiais",
  purchases:"Compras",
  conference:"Conferência e separação",
  agenda:"Agenda e execução"
};

export function WorkCentralPage(){
  const[works,setWorks]=useState<WorkSummary[]>([]);
  const[selected,setSelected]=useState("");
  const[detail,setDetail]=useState<WorkDetail|null>(null);
  const[tab,setTab]=useState("Resumo");
  const[error,setError]=useState("");

  async function loadWorks(){
    setWorks(await api<WorkSummary[]>("/work-central"));
  }

  async function loadDetail(id:string){
    setDetail(await api<WorkDetail>(`/work-central/${id}`));
  }

  useEffect(()=>{
    void loadWorks().catch(e=>setError(e.message));
  },[]);

  useEffect(()=>{
    if(selected){
      void loadDetail(selected).catch(e=>setError(e.message));
    }else{
      setDetail(null);
    }
  },[selected]);

  const openTasks=useMemo(
    ()=>detail?.tasks.filter(t=>["open","in_progress","blocked"].includes(t.status))||[],
    [detail]
  );

  async function addService(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));

    try{
      await api(`/work-central/${selected}/services`,{
        method:"POST",
        body:JSON.stringify(payload)
      });
      form.reset();
      await loadDetail(selected);
      await loadWorks();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function addTask(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const payload=Object.fromEntries(new FormData(form));

    try{
      await api(`/work-central/${selected}/tasks`,{
        method:"POST",
        body:JSON.stringify(payload)
      });
      form.reset();
      await loadDetail(selected);
      await loadWorks();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  async function resolveTask(taskId:string){
    try{
      await api(`/work-central/tasks/${taskId}`,{
        method:"PUT",
        body:JSON.stringify({status:"resolved"})
      });
      await loadDetail(selected);
      await loadWorks();
    }catch(err){
      setError(err instanceof Error?err.message:"Erro");
    }
  }

  function openOrigin(task:any){
    const target=originLabels[task.origin_module];
    if(target)setTab(target);
    else setTab("Pendências");
  }

  return <><PageHeader title="Central da Obra" subtitle="Abra a obra e veja imediatamente o que falta, quem é o responsável e o próximo passo."/>
    {error&&<ErrorBox message={error}/>}

    <Card><h2>Obras</h2>
      <div className="work-list-grid">
        {works.map(w=><button
          key={w.id}
          className={`work-list-card ${selected===w.id?"selected-work":""}`}
          onClick={()=>{setSelected(w.id);setTab("Resumo")}}
        >
          <div className="work-list-top">
            <strong>{w.work_number}</strong>
            {Number(w.open_task_count)>0&&<span className="task-badge">{w.open_task_count}</span>}
          </div>
          <span>{w.client_name||w.name}</span>
          <small>{w.service_count} serviço(s) • {w.operational_stage}</small>
          <div className="progress-track">
            <div style={{width:`${w.progress_percent}%`}}/>
          </div>
          <small>{w.progress_percent}% concluído</small>
          {Number(w.critical_task_count)>0&&<em>{w.critical_task_count} pendência(s) crítica(s)</em>}
        </button>)}
      </div>
    </Card>

    {detail&&<>
      <div className="work-sticky-header">
        <div>
          <strong>{detail.work.work_number}</strong>
          <span>{detail.work.client_name||detail.work.name}</span>
        </div>
        <div className="work-header-meta">
          <span>CRM: {detail.work.crm_number||"—"}</span>
          <span>Status: {detail.work.operational_stage}</span>
          <span>Responsável: {detail.work.responsible_name||"—"}</span>
          <span>Data: {detail.work.scheduled_date||detail.work.planned_date
            ? new Date(detail.work.scheduled_date||detail.work.planned_date).toLocaleDateString("pt-BR")
            :"—"}</span>
        </div>
      </div>

      <div className="work-tabs">
        {tabs.map(t=><button
          key={t}
          className={tab===t?"active-work-tab":""}
          onClick={()=>setTab(t)}
        >
          {t}
          {t==="Pendências"&&openTasks.length>0&&<span>{openTasks.length}</span>}
        </button>)}
      </div>

      {tab==="Resumo"&&<>
        <div className="work-summary-grid">
          <Card>
            <h2>Progresso</h2>
            <div className="big-progress">{detail.work.progress_percent}%</div>
            <div className="progress-track large">
              <div style={{width:`${detail.work.progress_percent}%`}}/>
            </div>
          </Card>

          <Card>
            <h2>Pendências</h2>
            <div className="big-task-count">{openTasks.length}</div>
            <button onClick={()=>setTab("Pendências")}>Ver pendências</button>
          </Card>

          <Card>
            <h2>Situação</h2>
            <p>Serviços: {detail.work.service_count}</p>
            <p>Vidros a pedir: {detail.work.glass_to_order_count}</p>
            <p>Materiais incompletos: {detail.work.incomplete_material_count}</p>
            <p>Compras pendentes: {detail.work.pending_purchase_count}</p>
            <p>Obra liberada: {detail.work.release_status==="released"?"Sim":"Não"}</p>
          </Card>
        </div>

        <Card><h2>Serviços da obra</h2>
          <div className="service-card-grid">
            {detail.services.map(s=><article key={s.id} className="service-card">
              <strong>{s.service_type}</strong>
              <span>{s.environment}</span>
              <small>Planejamento: {s.has_plan?"Concluído":"Pendente"}</small>
              <small>Materiais: {s.material_count}</small>
              <small>Status: {s.status}</small>
              <small>Pendências: {s.open_task_count}</small>
            </article>)}
          </div>
        </Card>

        <Card><h2>Pendências abertas</h2>
          {openTasks.length===0?<p>Nenhuma pendência aberta.</p>:
          <div className="task-card-list">
            {openTasks.slice(0,6).map(t=><article key={t.id} className={`task-card priority-${t.priority}`}>
              <div>
                <strong>{t.title}</strong>
                <p>{t.description||"Sem descrição."}</p>
                <small>Responsável: {t.responsible_name||"—"} • Prazo: {t.due_date
                  ?new Date(t.due_date).toLocaleDateString("pt-BR")
                  :"—"}</small>
              </div>
              <div className="task-actions">
                <button onClick={()=>openOrigin(t)}>Abrir origem</button>
                <button onClick={()=>resolveTask(t.id)}>Resolver</button>
              </div>
            </article>)}
          </div>}
        </Card>
      </>}

      {tab==="Serviços"&&<>
        <Card><h2>Adicionar serviço</h2>
          <form className="form-grid" onSubmit={addService}>
            <select name="service_type" required defaultValue="">
              <option value="" disabled>Tipo de serviço</option>
              <option>Manutenção de sacada</option>
              <option>Instalação de sacada</option>
              <option>Manutenção de box</option>
              <option>Instalação de box</option>
              <option>Manutenção de telhado</option>
              <option>Instalação de telhado</option>
              <option>Instalação de espelho</option>
              <option>Instalação de porta</option>
              <option>Caixa de condensadora</option>
            </select>
            <input name="environment" placeholder="Ambiente" required/>
            <input name="technical_responsible" placeholder="Responsável técnico"/>
            <input name="description" placeholder="Descrição"/>
            <button>Adicionar serviço</button>
          </form>
        </Card>

        <Card><h2>Serviços</h2>
          <div className="service-card-grid">
            {detail.services.map(s=><article key={s.id} className="service-card">
              <strong>{s.service_type}</strong>
              <span>Ambiente: {s.environment}</span>
              <small>Responsável: {s.technical_responsible||"—"}</small>
              <small>Status: {s.status}</small>
              <small>Planejamento: {s.has_plan?"Sim":"Não"}</small>
              <small>Materiais: {s.material_count}</small>
              <small>Vidros: {s.glass_count}</small>
              <small>Pendências: {s.open_task_count}</small>
            </article>)}
          </div>
        </Card>
      </>}

      {tab==="Vidros e materiais"&&<>
        <Card><h2>Vidros</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Serviço</th><th>Ambiente</th><th>Tipo</th><th>Medidas</th><th>Qtd.</th><th>Status</th></tr></thead>
            <tbody>{detail.glass.map(g=><tr key={g.id}>
              <td>{g.service_type||"—"}</td>
              <td>{g.environment||"—"}</td>
              <td>{g.glass_type||"—"}</td>
              <td>{g.width||"—"} × {g.height||"—"}</td>
              <td>{g.quantity}</td>
              <td>{!g.request_date?"A pedir":!g.received?"Pedido":!g.checked?"Recebido":"Conferido"}</td>
            </tr>)}</tbody>
          </table></div>
        </Card>

        <Card><h2>Materiais</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Serviço</th><th>Material</th><th>Categoria</th><th>Quantidade</th><th>Origem</th><th>Status</th></tr></thead>
            <tbody>{detail.materials.map(m=><tr key={m.id}>
              <td>{m.service_type||"—"}</td>
              <td>{m.free_text_name||m.product_id}</td>
              <td>{m.category||"—"}</td>
              <td>{m.required_quantity}</td>
              <td>{m.origin}</td>
              <td>{m.status}</td>
            </tr>)}</tbody>
          </table></div>
        </Card>
      </>}

      {tab==="Compras"&&<Card><h2>Compras da obra</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Data</th><th>Status</th><th>Observações</th></tr></thead>
          <tbody>{detail.purchases.map(p=><tr key={p.id}>
            <td>{new Date(p.created_at).toLocaleDateString("pt-BR")}</td>
            <td>{p.status}</td>
            <td>{p.notes||"—"}</td>
          </tr>)}</tbody>
        </table></div>
      </Card>}

      {tab==="Pendências"&&<>
        <Card><h2>Nova pendência</h2>
          <form className="form-grid" onSubmit={addTask}>
            <select name="service_id" defaultValue="">
              <option value="">Pendência geral da obra</option>
              {detail.services.map(s=><option value={s.id} key={s.id}>
                {s.service_type} — {s.environment}
              </option>)}
            </select>
            <input name="task_type" placeholder="Tipo" required/>
            <input name="title" placeholder="Título da pendência" required/>
            <input name="description" placeholder="Descrição"/>
            <input name="responsible_name" placeholder="Responsável"/>
            <input name="due_date" type="date"/>
            <select name="priority">
              <option value="normal">Normal</option>
              <option value="high">Alta</option>
              <option value="critical">Crítica</option>
              <option value="low">Baixa</option>
            </select>
            <select name="status">
              <option value="open">Aberta</option>
              <option value="in_progress">Em andamento</option>
              <option value="blocked">Bloqueada</option>
            </select>
            <select name="origin_module">
              <option value="">Sem origem</option>
              <option value="services">Serviços</option>
              <option value="planning">Planejamento</option>
              <option value="materials">Vidros e materiais</option>
              <option value="purchases">Compras</option>
              <option value="conference">Conferência e separação</option>
              <option value="agenda">Agenda e execução</option>
            </select>
            <button>Criar pendência</button>
          </form>
        </Card>

        <Card><h2>Central de pendências</h2>
          <div className="task-card-list">
            {detail.tasks.map(t=><article key={t.id} className={`task-card priority-${t.priority} ${t.status==="resolved"?"resolved-task":""}`}>
              <div>
                <strong>{t.title}</strong>
                <p>{t.description||"Sem descrição."}</p>
                <small>
                  Serviço: {t.service_type?`${t.service_type} — ${t.environment}`:"Geral da obra"}
                  {" • "}Responsável: {t.responsible_name||"—"}
                  {" • "}Prazo: {t.due_date?new Date(t.due_date).toLocaleDateString("pt-BR"):"—"}
                  {" • "}Status: {t.status}
                </small>
              </div>
              <div className="task-actions">
                {t.origin_module&&<button onClick={()=>openOrigin(t)}>Abrir origem</button>}
                {t.status!=="resolved"&&<button onClick={()=>resolveTask(t.id)}>Resolver</button>}
              </div>
            </article>)}
          </div>
        </Card>
      </>}

      {tab==="Documentos"&&<Card><h2>Documentos</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Título</th><th>Categoria</th><th>Arquivo</th><th>Versão</th><th>Data</th></tr></thead>
          <tbody>{detail.documents.map(d=><tr key={d.id}>
            <td>{d.title}</td><td>{d.category}</td><td>{d.original_name}</td>
            <td>{d.version}</td><td>{new Date(d.created_at).toLocaleDateString("pt-BR")}</td>
          </tr>)}</tbody>
        </table></div>
      </Card>}

      {tab==="Histórico"&&<Card><h2>Histórico da obra</h2>
        {detail.history.map(h=><p key={h.id}>
          <strong>{new Date(h.created_at).toLocaleString("pt-BR")}</strong>
          {" — "}{h.user_name||"Sistema"}: {h.action}
          {h.details&&` — ${h.details}`}
        </p>)}
      </Card>}

      {["Planejamento","Revisão","Conferência e separação","Agenda e execução"].includes(tab)&&
        <Card><h2>{tab}</h2><p>Esta aba já está integrada à Central da Obra e será aprofundada nas próximas evoluções.</p></Card>}
    </>}
  </>;
}

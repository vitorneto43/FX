import { useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader } from "../components/Common";

type Counts={
  awaiting_planning:number;awaiting_review:number;glass_to_order:number;materials_to_buy:number;
  awaiting_delivery:number;awaiting_conference:number;awaiting_separation:number;
  works_with_pending:number;near_incomplete:number;
};
type WorkCard={
  id:string;work_number:string;name:string;client_name?:string;service_type?:string;
  operational_stage:string;planned_date?:string;scheduled_date?:string;responsible_name?:string;
  pending_materials:number;glass_to_order:number;glass_to_check:number;
};
const stages=[
  ["planning","Planejamento"],["review","Revisão"],["purchases","Compras"],
  ["awaiting_delivery","Aguardando entrega"],["conference","Conferência"],
  ["separation","Separação"],["ready_to_schedule","Pronta para agendar"],
  ["scheduled","Agendada"],["execution","Em execução"],["pending","Pendente"],["completed","Concluída"]
] as const;

export function OperationalDashboardPage(){
  const[data,setData]=useState<{counts:Counts;board:WorkCard[]}|null>(null);
  const[error,setError]=useState("");
  useEffect(()=>{void api<{counts:Counts;board:WorkCard[]}>("/operations/dashboard").then(setData).catch(e=>setError(e.message));},[]);
  const urgent=useMemo(()=>data?.board.filter(w=>{
    const d=w.scheduled_date||w.planned_date;if(!d)return false;
    return new Date(d).getTime()-Date.now()<=5*86400000 &&
      !["ready_to_schedule","scheduled","execution","completed"].includes(w.operational_stage);
  })||[],[data]);
  const cards=data?[
    ["Aguardando planejamento",data.counts.awaiting_planning],["Aguardando revisão",data.counts.awaiting_review],
    ["Vidros a pedir",data.counts.glass_to_order],["Materiais a comprar",data.counts.materials_to_buy],
    ["Aguardando entrega",data.counts.awaiting_delivery],["Aguardando conferência",data.counts.awaiting_conference],
    ["Aguardando separação",data.counts.awaiting_separation],["Obras com pendência",data.counts.works_with_pending],
    ["Obras próximas incompletas",data.counts.near_incomplete]
  ]:[];
  return <><PageHeader title="Painel operacional" subtitle="Quais obras precisam de alguma ação hoje?"/>
    {error&&<ErrorBox message={error}/>}
    <div className="metric-grid">{cards.map(([label,value])=><Card key={String(label)}><div className="metric-value">{value}</div><div>{label}</div></Card>)}</div>
    <Card><h2>Kanban de obras</h2><div className="kanban">
      {stages.map(([key,label])=><section className="kanban-col" key={key}><h3>{label}</h3>
        {(data?.board||[]).filter(w=>w.operational_stage===key).map(w=><article className="work-card" key={w.id}>
          <strong>{w.work_number}</strong><span>{w.client_name||"Sem cliente"}</span><small>{w.service_type||w.name}</small>
          {(w.scheduled_date||w.planned_date)&&<small>Data: {new Date(w.scheduled_date||w.planned_date!).toLocaleDateString("pt-BR")}</small>}
          {w.glass_to_order>0&&<em>⚠ Vidro não pedido</em>}
          {w.pending_materials>0&&<em>⚠ {w.pending_materials} materiais pendentes</em>}
          {w.responsible_name&&<small>Responsável: {w.responsible_name}</small>}
        </article>)}
      </section>)}
    </div></Card>
    <Card><h2>Pendências prioritárias</h2><div className="table-wrap"><table>
      <thead><tr><th>Prioridade</th><th>Obra</th><th>Cliente</th><th>Pendência</th><th>Responsável</th><th>Prazo</th></tr></thead>
      <tbody>{urgent.map(w=><tr key={w.id}><td>Alta</td><td>{w.work_number}</td><td>{w.client_name}</td>
        <td>{w.glass_to_order>0?"Pedir vidro":w.pending_materials>0?"Resolver materiais":"Revisar obra"}</td>
        <td>{w.responsible_name||"—"}</td><td>{new Date(w.scheduled_date||w.planned_date!).toLocaleDateString("pt-BR")}</td></tr>)}</tbody>
    </table></div></Card>
  </>;
}

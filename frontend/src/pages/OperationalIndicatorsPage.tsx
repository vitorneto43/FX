import { FormEvent,useEffect,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader } from "../components/Common";

type Dash={
 period_days:number;settings:any;summary:any;stages:any[];waiting:any[];stalled:any[];
 purchases:any;stock:any;schedule:any;cycle:any;
};
const stageLabel:Record<string,string>={new_work:"Nova Obra",purchases:"Compras",scheduling:"Agendamento",execution:"Em execução",completed:"Finalizada"};
const n=(v:any)=>Number(v||0).toLocaleString("pt-BR");
const money=(v:any)=>Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const date=(v:string)=>new Date(v).toLocaleDateString("pt-BR");

export function OperationalIndicatorsPage(){
 const[data,setData]=useState<Dash|null>(null),[stageTimes,setStageTimes]=useState<any[]>([]),[days,setDays]=useState(30),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function load(){const[d,t]=await Promise.all([api<Dash>(`/operational-indicators/dashboard?days=${days}`),api<any[]>('/operational-indicators/stage-times')]);setData(d);setStageTimes(t);}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[days]);
 async function saveSettings(e:FormEvent<HTMLFormElement>){e.preventDefault();const o=Object.fromEntries(new FormData(e.currentTarget));try{setBusy(true);await api('/operational-indicators/settings',{method:'PUT',body:JSON.stringify(o)});await load();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 if(!data)return <><PageHeader title="FX v14 — Indicadores Operacionais" subtitle="Leitura gerencial da operação por Obras."/>{error&&<ErrorBox message={error}/>}<p>Carregando...</p></>;
 const s=data.summary,p=data.purchases,st=data.stock,a=data.schedule,c=data.cycle;
 return <>
  <PageHeader title="FX v14 — Indicadores Operacionais" subtitle="Obras, atrasos, gargalos, compras, estoque e agenda em uma leitura simples."/>
  {error&&<ErrorBox message={error}/>}
  <div className="v14-toolbar"><label>Período<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={60}>60 dias</option><option value={90}>90 dias</option><option value={180}>180 dias</option></select></label><span>Atualização calculada com os dados atuais do sistema</span></div>

  <div className="v14-kpis">
   <div><span>Obras abertas</span><strong>{n(s.open_works)}</strong></div>
   <div className={Number(s.overdue_works)>0?"warn":""}><span>Obras atrasadas</span><strong>{n(s.overdue_works)}</strong></div>
   <div><span>Finalizadas no período</span><strong>{n(s.completed_period)}</strong></div>
   <div className={Number(s.waiting_works)>0?"warn":""}><span>Obras aguardando</span><strong>{n(s.waiting_works)}</strong></div>
   <div><span>Em execução</span><strong>{n(s.executing_works)}</strong></div>
   <div><span>Ciclo médio</span><strong>{c.avg_cycle_days??"—"} d</strong></div>
  </div>

  <div className="v14-grid">
   <Card><h2>Funil operacional</h2><div className="v14-bars">{data.stages.map(x=><div key={x.stage}><span>{stageLabel[x.stage]||x.stage}</span><div><i style={{width:`${Math.max(4,Number(x.total)/Math.max(...data.stages.map(y=>Number(y.total)),1)*100)}%`}}/></div><strong>{x.total}</strong></div>)}</div></Card>
   <Card><h2>Tempo por etapa</h2><div className="v14-table">{stageTimes.map(x=><div key={x.stage}><span>{stageLabel[x.stage]||x.stage}</span><strong>{x.avg_days??"—"} d</strong><small>mediana {x.median_days??"—"} d • {x.transitions} transições</small></div>)}{!stageTimes.length&&<p>Sem histórico suficiente ainda.</p>}</div></Card>
  </div>

  <div className="v14-grid">
   <Card><h2>Gargalos e esperas</h2><div className="v14-table">{data.waiting.map(x=><div key={x.reason}><span>{x.reason}</span><strong>{x.total}</strong><small>média {x.avg_days} dias</small></div>)}{!data.waiting.length&&<p>Nenhuma obra aguardando.</p>}</div></Card>
   <Card><h2>Operação conectada</h2><div className="v14-health">
    <div><span>Compras abertas</span><strong>{n(p.open_purchases)}</strong><small>{money(p.open_purchase_value)}</small></div>
    <div className={Number(p.late_purchases)>0?"warn":""}><span>Compras atrasadas</span><strong>{n(p.late_purchases)}</strong></div>
    <div className={Number(st.works_with_missing_material)>0?"warn":""}><span>Obras com falta</span><strong>{n(st.works_with_missing_material)}</strong></div>
    <div className={Number(st.below_min_items)>0?"warn":""}><span>Itens abaixo do mínimo</span><strong>{n(st.below_min_items)}</strong></div>
    <div><span>Agenda próximos 7 dias</span><strong>{n(a.next_7_days)}</strong><small>{n(a.confirmed_next_7_days)} confirmados</small></div>
    <div className={Number(a.overdue_schedule_events)>0?"warn":""}><span>Agenda vencida</span><strong>{n(a.overdue_schedule_events)}</strong></div>
   </div></Card>
  </div>

  <Card><h2>Obras paradas além da meta</h2><div className="v14-stalled">{data.stalled.map(w=><article key={w.id}><div><strong>Obra {w.work_number||w.name}</strong><span>{w.client_name||w.name}</span></div><div><span>{stageLabel[w.flow_stage]||w.flow_stage}</span>{w.waiting_reason&&<small>{w.waiting_reason}</small>}</div><div><strong>{w.stalled_days} dias</strong><small>última movimentação {date(w.last_activity)}</small></div></article>)}{!data.stalled.length&&<p>Nenhuma obra acima da meta de parada.</p>}</div></Card>

  <Card><h2>Metas operacionais</h2><form className="v14-settings" onSubmit={saveSettings}><label>Considerar obra parada após<input name="stalled_days_target" type="number" min="1" defaultValue={data.settings?.stalled_days_target||3}/><span>dias</span></label><label>Tolerância de atraso de compra<input name="purchase_delay_days_target" type="number" min="0" defaultValue={data.settings?.purchase_delay_days_target||1}/><span>dias</span></label><label>Horizonte padrão da agenda<input name="schedule_horizon_days" type="number" min="1" max="90" defaultValue={data.settings?.schedule_horizon_days||14}/><span>dias</span></label><button disabled={busy}>Salvar metas</button></form></Card>
 </>;
}

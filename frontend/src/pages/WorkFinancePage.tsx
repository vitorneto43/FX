import { FormEvent,useEffect,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

type Dashboard={summary:any;works:any[];overdue:any[];period_days:number};
const brl=(v:any)=>Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const pct=(v:any)=>v===null||v===undefined?"—":`${Number(v).toLocaleString("pt-BR",{maximumFractionDigits:1})}%`;
const dt=(v:any)=>v?new Date(`${String(v).slice(0,10)}T12:00:00`).toLocaleDateString("pt-BR"):"—";

export function WorkFinancePage(){
 const[data,setData]=useState<Dashboard|null>(null),[detail,setDetail]=useState<any|null>(null),[selected,setSelected]=useState(""),[days,setDays]=useState(30),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function load(){setData(await api<Dashboard>(`/work-finance/dashboard?days=${days}`));}
 async function open(id:string){setSelected(id);setDetail(await api(`/work-finance/works/${id}`));}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[days]);
 async function saveProfile(e:FormEvent<HTMLFormElement>){e.preventDefault();try{setBusy(true);const body=Object.fromEntries(new FormData(e.currentTarget));await api(`/work-finance/works/${selected}/profile`,{method:"PUT",body:JSON.stringify(body)});await Promise.all([load(),open(selected)]);}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function addEntry(e:FormEvent<HTMLFormElement>){e.preventDefault();try{setBusy(true);const form=e.currentTarget,body=Object.fromEntries(new FormData(form));await api(`/work-finance/works/${selected}/entries`,{method:"POST",body:JSON.stringify(body)});form.reset();await Promise.all([load(),open(selected)]);}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function markPaid(id:string){try{setBusy(true);await api(`/work-finance/entries/${id}`,{method:"PATCH",body:JSON.stringify({status:"paid"})});await Promise.all([load(),open(selected)]);}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 if(!data)return <><PageHeader title="FX v15 — Financeiro por Obra" subtitle="Receitas, custos e margem ligados à operação."/>{error&&<ErrorBox message={error}/>}<p>Carregando...</p></>;
 const s=data.summary;
 return <>
  <PageHeader title="FX v15 — Financeiro Integrado por Obra" subtitle="Quanto vendeu, recebeu, gastou e quanto cada Obra está deixando de resultado."/>
  {error&&<ErrorBox message={error}/>}
  <div className="v15-toolbar"><label>Período<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={30}>30 dias</option><option value={60}>60 dias</option><option value={90}>90 dias</option><option value={180}>180 dias</option></select></label><span>Compras da v12 entram automaticamente no custo comprometido.</span></div>
  <div className="v15-kpis">
   <div><span>Contratado</span><strong>{brl(s.contracted)}</strong></div>
   <div><span>Recebido</span><strong>{brl(s.received)}</strong></div>
   <div className={Number(s.receivable)>0?"warn":""}><span>A receber</span><strong>{brl(s.receivable)}</strong></div>
   <div><span>Custo comprometido</span><strong>{brl(s.committed_cost)}</strong></div>
   <div className={Number(s.projected_result)<0?"bad":"good"}><span>Resultado projetado</span><strong>{brl(s.projected_result)}</strong></div>
   <div><span>Resultado caixa</span><strong>{brl(s.cash_result)}</strong></div>
  </div>
  <div className="v15-grid">
   <Card><h2>Resultado por Obra</h2><div className="v15-works">{data.works.map(w=><button key={w.work_id} className={selected===w.work_id?"active":""} onClick={()=>void open(w.work_id)}><div><strong>Obra {w.work_number||w.work_name}</strong><span>{w.client_name||w.work_name}</span></div><div><span>{brl(w.contract_value)}</span><small>contrato</small></div><div className={Number(w.projected_result)<0?"bad-text":""}><strong>{brl(w.projected_result)}</strong><small>margem {pct(w.projected_margin_percent)}</small></div><div><span>{brl(w.receivable_balance)}</span><small>a receber</small></div></button>)}{!data.works.length&&<p>Nenhuma obra com movimentação financeira ainda.</p>}</div></Card>
   <Card><h2>Vencidos</h2><div className="v15-overdue">{data.overdue.map(x=><article key={x.id}><div><strong>{x.description}</strong><span>Obra {x.work_number||x.work_name} • {x.client_name||""}</span></div><div><strong>{brl(x.amount)}</strong><small>venceu {dt(x.due_at)}</small></div></article>)}{!data.overdue.length&&<p>Nenhum lançamento vencido.</p>}</div></Card>
  </div>
  {detail&&<div className="v15-detail">
   <Card><h2>Obra {detail.summary.work_number||detail.summary.work_name}</h2>
    <div className="v15-detail-kpis"><div><span>Contrato</span><strong>{brl(detail.summary.contract_value)}</strong></div><div><span>Recebido</span><strong>{brl(detail.summary.revenue_received)}</strong></div><div><span>Custos</span><strong>{brl(detail.summary.total_cost_committed)}</strong></div><div><span>Resultado</span><strong>{brl(detail.summary.projected_result)}</strong></div></div>
    <form className="v15-form" onSubmit={saveProfile}><label>Valor contratado<input name="contract_value" type="number" min="0" step="0.01" defaultValue={detail.summary.contract_value}/></label><label>Custo esperado<input name="expected_cost" type="number" min="0" step="0.01" defaultValue={detail.summary.expected_cost}/></label><label className="wide">Observações<textarea name="notes" defaultValue={detail.summary.finance_notes||""}/></label><button disabled={busy}>Salvar perfil financeiro</button></form>
   </Card>
   <Card><h2>Novo lançamento</h2><form className="v15-form" onSubmit={addEntry}><label>Tipo<select name="entry_type"><option value="revenue">Receita</option><option value="expense">Despesa</option></select></label><label>Categoria<select name="category"><option value="installment">Parcela</option><option value="labor">Mão de obra</option><option value="freight">Frete</option><option value="outsourced">Terceirizado</option><option value="tax">Taxa/Imposto</option><option value="other">Outro</option></select></label><label className="wide">Descrição<input name="description" required/></label><label>Valor<input name="amount" type="number" min="0.01" step="0.01" required/></label><label>Vencimento<input name="due_at" type="date"/></label><label>Status<select name="status"><option value="planned">Previsto</option><option value="paid">Pago/Recebido</option></select></label><label>Forma<input name="payment_method" placeholder="PIX, boleto..."/></label><button disabled={busy}>Adicionar lançamento</button></form></Card>
   <Card><h2>Lançamentos</h2><div className="v15-entries">{detail.entries.map((e:any)=><article key={e.id}><div><strong>{e.description}</strong><span>{e.entry_type==="revenue"?"Receita":"Despesa"} • {tr(e.category)}</span></div><div><strong>{brl(e.amount)}</strong><small>{e.status==="paid"?"Pago/Recebido":e.status==="cancelled"?"Cancelado":`vence ${dt(e.due_at)}`}</small></div>{e.status==="planned"&&<button onClick={()=>void markPaid(e.id)}>Marcar pago</button>}</article>)}{!detail.entries.length&&<p>Sem lançamentos manuais.</p>}</div></Card>
   <Card><h2>Compras vinculadas automaticamente</h2><div className="v15-purchases">{detail.purchases.map((p:any)=><article key={p.id}><div><strong>Pedido #{p.request_number}</strong><span>{p.supplier_name||"Fornecedor não informado"}</span></div><div><strong>{brl(p.total)}</strong><small>{tr(p.status)}</small></div></article>)}{!detail.purchases.length&&<p>Sem compras vinculadas à obra.</p>}</div></Card>
  </div>}
 </>;
}

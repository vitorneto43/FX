import { FormEvent,useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader } from "../components/Common";

type Work={id:string;work_number:string;name:string;client_name?:string;address?:string;flow_stage?:string;missing_item_count?:number;};
type Catalog={id:string;name:string;unit:string;min_stock:number;location?:string;on_hand:number;reserved:number;available:number;};
type Detail={work:any;items:any[];catalog:Catalog[];movements:any[]};
const n=(v:any)=>Number(v||0).toLocaleString("pt-BR",{maximumFractionDigits:3});

export function WorkStockPage(){
 const[works,setWorks]=useState<Work[]>([]),[selected,setSelected]=useState(""),[detail,setDetail]=useState<Detail|null>(null),[catalog,setCatalog]=useState<Catalog[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function loadWorks(){setWorks(await api<Work[]>("/work-stock/works"));}
 async function loadCatalog(){setCatalog(await api<Catalog[]>("/work-stock/catalog"));}
 async function loadWork(id:string){setDetail(await api<Detail>(`/work-stock/work/${id}`));}
 useEffect(()=>{void Promise.all([loadWorks(),loadCatalog()]).catch(e=>setError(e.message));},[]);
 useEffect(()=>{if(selected)void loadWork(selected).catch(e=>setError(e.message));},[selected]);
 async function run(fn:()=>Promise<any>){try{setBusy(true);setError("");await fn();await Promise.all([loadWorks(),loadCatalog(),selected?loadWork(selected):Promise.resolve()]);}catch(e){setError(e instanceof Error?e.message:"Erro");}finally{setBusy(false);}}
 const totals=useMemo(()=>({required:detail?.items.reduce((s,x)=>s+Number(x.required_quantity||0),0)||0,reserved:detail?.items.reduce((s,x)=>s+Number(x.reserved_quantity||0),0)||0,consumed:detail?.items.reduce((s,x)=>s+Number(x.consumed_quantity||0),0)||0,missing:detail?.items.reduce((s,x)=>s+Number(x.missing_quantity||0),0)||0}),[detail]);
 async function createItem(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,payload=Object.fromEntries(new FormData(f));await run(()=>api("/work-stock/catalog",{method:"POST",body:JSON.stringify(payload)}));f.reset();}
 async function entry(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f)),id=String(d.item_id||"");delete d.item_id;await run(()=>api(`/work-stock/catalog/${id}/entry`,{method:"POST",body:JSON.stringify(d)}));f.reset();}
 async function addToWork(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,payload=Object.fromEntries(new FormData(f));await run(()=>api(`/work-stock/work/${selected}/materials`,{method:"POST",body:JSON.stringify(payload)}));f.reset();}
 async function action(id:string,kind:"reserve"|"release"|"consume"|"return"){const raw=prompt(`Quantidade para ${kind==="reserve"?"reservar":kind==="release"?"liberar":kind==="consume"?"consumir":"devolver"}:`);if(!raw)return;await run(()=>api(`/work-stock/reservations/${id}/${kind}`,{method:"POST",body:JSON.stringify({quantity:Number(raw.replace(",","."))})}));}
 return <>
  <PageHeader title="FX v11 — Estoque por Obra" subtitle="Necessidade, reserva, consumo, devolução e falta de materiais sempre vinculados à Obra."/>
  {error&&<ErrorBox message={error}/>} 
  <div className="v11-grid2">
   <Card><h2>Cadastro rápido de material</h2><form className="v11-form" onSubmit={createItem}><input name="name" required placeholder="Material"/><input name="unit" placeholder="Unidade (un, m, kg...)" defaultValue="un"/><input name="min_stock" type="number" step="0.001" min="0" placeholder="Estoque mínimo"/><input name="location" placeholder="Localização"/><button disabled={busy}>Cadastrar</button></form></Card>
   <Card><h2>Entrada no estoque</h2><form className="v11-form" onSubmit={entry}><select name="item_id" required defaultValue=""><option value="">Selecione o material</option>{catalog.map(i=><option key={i.id} value={i.id}>{i.name} — disponível {n(i.available)} {i.unit}</option>)}</select><input name="quantity" required type="number" step="0.001" min="0.001" placeholder="Quantidade"/><input name="reference" placeholder="NF / fornecedor / referência"/><button disabled={busy}>Registrar entrada</button></form></Card>
  </div>
  <Card><label className="v11-picker">Obra<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Selecione uma obra</option>{works.map(w=><option key={w.id} value={w.id}>Obra {w.work_number} — {w.client_name||w.name}{Number(w.missing_item_count)>0?` • ${w.missing_item_count} falta(s)`:""}</option>)}</select></label></Card>
  {detail&&<>
   <div className="v11-kpis"><div><span>Necessário</span><strong>{n(totals.required)}</strong></div><div><span>Reservado</span><strong>{n(totals.reserved)}</strong></div><div><span>Consumido</span><strong>{n(totals.consumed)}</strong></div><div className={totals.missing>0?"warn":""}><span>Faltando</span><strong>{n(totals.missing)}</strong></div></div>
   <Card><h2>Materiais da Obra {detail.work.work_number}</h2><form className="v11-add-work" onSubmit={addToWork}><select name="inventory_item_id" required defaultValue=""><option value="">Adicionar material...</option>{detail.catalog.map(i=><option key={i.id} value={i.id}>{i.name} • disp. {n(i.available)} {i.unit}</option>)}</select><input name="required_quantity" required type="number" min="0" step="0.001" placeholder="Qtd. necessária"/><input name="notes" placeholder="Observação"/><button disabled={busy}>Vincular</button></form>
    <div className="v11-table-wrap"><table className="v11-table"><thead><tr><th>Material</th><th>Necessário</th><th>Reservado</th><th>Consumido</th><th>Falta</th><th>Disponível</th><th>Ações</th></tr></thead><tbody>{detail.items.map(i=><tr key={i.id} className={Number(i.missing_quantity)>0?"missing":""}><td><strong>{i.name}</strong><small>{i.location||"Sem localização"}</small></td><td>{n(i.required_quantity)} {i.unit}</td><td>{n(i.reserved_quantity)}</td><td>{n(i.consumed_quantity)}</td><td>{n(i.missing_quantity)}</td><td>{n(i.available)}</td><td><div className="v11-actions"><button onClick={()=>action(i.id,"reserve")}>Reservar</button><button onClick={()=>action(i.id,"release")}>Liberar</button><button onClick={()=>action(i.id,"consume")}>Consumir</button><button onClick={()=>action(i.id,"return")}>Devolver</button></div></td></tr>)}{!detail.items.length&&<tr><td colSpan={7}>Nenhum material vinculado a esta obra.</td></tr>}</tbody></table></div>
   </Card>
   <Card><h2>Movimentações desta Obra</h2><div className="v11-moves">{detail.movements.map(m=><div key={m.id}><strong>{m.name}</strong><span>{m.movement_type} • {n(m.quantity)} {m.unit}</span><small>{new Date(m.created_at).toLocaleString("pt-BR")}{m.created_by_name?` • ${m.created_by_name}`:""}</small></div>)}{!detail.movements.length&&<p>Ainda não há consumo ou devolução registrada.</p>}</div></Card>
  </>}
  <Card><h2>Visão geral do estoque</h2><div className="v11-table-wrap"><table className="v11-table"><thead><tr><th>Material</th><th>Em mãos</th><th>Reservado</th><th>Disponível</th><th>Mínimo</th></tr></thead><tbody>{catalog.map(i=><tr key={i.id} className={Number(i.available)<Number(i.min_stock)?"missing":""}><td><strong>{i.name}</strong><small>{i.location||"—"}</small></td><td>{n(i.on_hand)} {i.unit}</td><td>{n(i.reserved)}</td><td>{n(i.available)}</td><td>{n(i.min_stock)}</td></tr>)}</tbody></table></div></Card>
 </>;
}

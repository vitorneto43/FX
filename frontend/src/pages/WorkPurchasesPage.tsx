import { FormEvent,useEffect,useMemo,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader } from "../components/Common";

type Work={id:string;work_number:string;name:string;client_name?:string;missing_item_count:number;open_purchase_count:number;};
type Supplier={id:string;name:string};
type WorkDetail={work:any;missing:any[];purchases:any[];suppliers:Supplier[]};
type PurchaseDetail={purchase:any;items:any[];receipts:any[];catalog:any[];suppliers:Supplier[]};
const n=(v:any,d=3)=>Number(v||0).toLocaleString("pt-BR",{maximumFractionDigits:d});
const money=(v:any)=>Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const statusLabel:Record<string,string>={draft:"Rascunho",requested:"Solicitada",quoted:"Cotada",ordered:"Pedido enviado",partial:"Recebimento parcial",received:"Recebida",cancelled:"Cancelada"};

export function WorkPurchasesPage(){
 const[works,setWorks]=useState<Work[]>([]),[workId,setWorkId]=useState(""),[work,setWork]=useState<WorkDetail|null>(null),[purchaseId,setPurchaseId]=useState(""),[purchase,setPurchase]=useState<PurchaseDetail|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function loadWorks(){setWorks(await api<Work[]>("/work-purchases/works"));}
 async function loadWork(id:string){const d=await api<WorkDetail>(`/work-purchases/work/${id}`);setWork(d);if(purchaseId&&!d.purchases.some(x=>x.id===purchaseId)){setPurchaseId("");setPurchase(null);}}
 async function loadPurchase(id:string){setPurchase(await api<PurchaseDetail>(`/work-purchases/${id}`));}
 useEffect(()=>{void loadWorks().catch(e=>setError(e.message));},[]);
 useEffect(()=>{if(workId)void loadWork(workId).catch(e=>setError(e.message));else setWork(null);},[workId]);
 useEffect(()=>{if(purchaseId)void loadPurchase(purchaseId).catch(e=>setError(e.message));else setPurchase(null);},[purchaseId]);
 async function run(fn:()=>Promise<any>){try{setBusy(true);setError("");await fn();await loadWorks();if(workId)await loadWork(workId);if(purchaseId)await loadPurchase(purchaseId);}catch(e){setError(e instanceof Error?e.message:"Erro");}finally{setBusy(false);}}
 async function fromMissing(){if(!workId)return;await run(async()=>{const r:any=await api(`/work-purchases/work/${workId}/from-missing`,{method:"POST",body:JSON.stringify({})});setPurchaseId(r.id);});}
 async function createDraft(){if(!workId)return;await run(async()=>{const r:any=await api(`/work-purchases/work/${workId}`,{method:"POST",body:JSON.stringify({})});setPurchaseId(r.id);});}
 async function updateHeader(e:FormEvent<HTMLFormElement>){e.preventDefault();const payload=Object.fromEntries(new FormData(e.currentTarget));await run(()=>api(`/work-purchases/${purchaseId}`,{method:"PUT",body:JSON.stringify(payload)}));}
 async function addItem(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,payload=Object.fromEntries(new FormData(f));await run(()=>api(`/work-purchases/${purchaseId}/items`,{method:"POST",body:JSON.stringify(payload)}));f.reset();}
 async function setStatus(status:string){await run(()=>api(`/work-purchases/${purchaseId}/status`,{method:"POST",body:JSON.stringify({status})}));}
 async function receive(item:any){const raw=prompt(`Receber ${item.inventory_name}. Pendente: ${n(item.pending_quantity)} ${item.unit}`);if(!raw)return;const qty=Number(raw.replace(",","."));if(!qty)return;await run(()=>api(`/work-purchases/${purchaseId}/items/${item.id}/receive`,{method:"POST",body:JSON.stringify({quantity:qty,unit_cost:item.unit_price})}));}
 const total=useMemo(()=>purchase?purchase.items.reduce((s,x)=>s+Number(x.quantity||0)*Number(x.unit_price||0),0)+Number(purchase.purchase.freight||0)-Number(purchase.purchase.discount||0):0,[purchase]);
 return <>
  <PageHeader title="FX v12 — Compras por Obra" subtitle="Da falta detectada no estoque ao recebimento do material, sempre vinculado à Obra."/>
  {error&&<ErrorBox message={error}/>} 
  <Card><label className="v12-picker">Obra<select value={workId} onChange={e=>{setWorkId(e.target.value);setPurchaseId("");}}><option value="">Selecione uma obra</option>{works.map(w=><option key={w.id} value={w.id}>Obra {w.work_number} — {w.client_name||w.name} • {w.missing_item_count||0} falta(s) • {w.open_purchase_count||0} compra(s)</option>)}</select></label></Card>
  {work&&<>
   <div className="v12-grid2"><Card><h2>Faltas detectadas</h2>{work.missing.length?<div className="v12-missing">{work.missing.map(m=><div key={m.id}><strong>{m.name}</strong><span>Faltam {n(m.missing_quantity)} {m.unit}</span></div>)}</div>:<p>Não há falta de material detectada.</p>}<div className="v12-actions"><button disabled={busy||!work.missing.length} onClick={fromMissing}>Criar compra das faltas</button><button disabled={busy} onClick={createDraft}>Nova compra manual</button></div></Card>
   <Card><h2>Compras da obra</h2><div className="v12-purchases">{work.purchases.map(x=><button key={x.id} className={purchaseId===x.id?"active":""} onClick={()=>setPurchaseId(x.id)}><strong>Compra #{x.request_number}</strong><span>{statusLabel[x.status]||x.status}</span><small>{x.supplier_name||"Fornecedor não definido"} • {money(x.total)}</small></button>)}{!work.purchases.length&&<p>Nenhuma compra criada para esta obra.</p>}</div></Card></div>
  </>}
  {purchase&&<>
   <div className="v12-kpis"><div><span>Status</span><strong>{statusLabel[purchase.purchase.status]||purchase.purchase.status}</strong></div><div><span>Itens</span><strong>{purchase.items.length}</strong></div><div><span>Total</span><strong>{money(total)}</strong></div><div><span>Recebidos</span><strong>{purchase.items.filter(i=>Number(i.pending_quantity)<=0).length}/{purchase.items.length}</strong></div></div>
   <Card><h2>Compra #{purchase.purchase.request_number}</h2><form className="v12-form" onSubmit={updateHeader}><select name="supplier_id" defaultValue={purchase.purchase.supplier_id||""}><option value="">Fornecedor</option>{purchase.suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><input name="supplier_reference" defaultValue={purchase.purchase.supplier_reference||""} placeholder="Pedido / referência fornecedor"/><input name="expected_at" type="datetime-local" defaultValue={purchase.purchase.expected_at?String(purchase.purchase.expected_at).slice(0,16):""}/><input name="freight" type="number" step="0.01" min="0" defaultValue={purchase.purchase.freight||0} placeholder="Frete"/><input name="discount" type="number" step="0.01" min="0" defaultValue={purchase.purchase.discount||0} placeholder="Desconto"/><input name="notes" defaultValue={purchase.purchase.notes||""} placeholder="Observações"/><button disabled={busy}>Salvar compra</button></form>
    <div className="v12-status-actions"><button onClick={()=>setStatus("requested")}>Solicitada</button><button onClick={()=>setStatus("quoted")}>Cotada</button><button onClick={()=>setStatus("ordered")}>Pedido enviado</button><button className="danger" onClick={()=>setStatus("cancelled")}>Cancelar</button></div>
   </Card>
   <Card><h2>Itens</h2><form className="v12-add" onSubmit={addItem}><select name="inventory_item_id" required defaultValue=""><option value="">Adicionar material...</option>{purchase.catalog.map(i=><option key={i.id} value={i.id}>{i.name} • disp. {n(i.available)} {i.unit}</option>)}</select><input name="quantity" required type="number" step="0.001" min="0.001" placeholder="Quantidade"/><input name="unit_price" type="number" step="0.01" min="0" placeholder="Preço unitário"/><button disabled={busy}>Adicionar</button></form>
    <div className="v12-table-wrap"><table className="v12-table"><thead><tr><th>Material</th><th>Qtd.</th><th>Recebido</th><th>Pendente</th><th>Unitário</th><th>Total</th><th></th></tr></thead><tbody>{purchase.items.map(i=><tr key={i.id} className={Number(i.pending_quantity)>0?"pending":"done"}><td><strong>{i.inventory_name}</strong></td><td>{n(i.quantity)} {i.unit}</td><td>{n(i.received_quantity)}</td><td>{n(i.pending_quantity)}</td><td>{money(i.unit_price)}</td><td>{money(Number(i.quantity)*Number(i.unit_price))}</td><td><button disabled={busy||Number(i.pending_quantity)<=0||purchase.purchase.status==="cancelled"} onClick={()=>receive(i)}>Receber</button></td></tr>)}{!purchase.items.length&&<tr><td colSpan={7}>Nenhum item nesta compra.</td></tr>}</tbody></table></div>
   </Card>
   <Card><h2>Recebimentos</h2><div className="v12-receipts">{purchase.receipts.map(r=><div key={r.id}><strong>{r.inventory_name}</strong><span>{n(r.quantity)} {r.unit} • {money(r.unit_cost)}</span><small>{new Date(r.received_at).toLocaleString("pt-BR")}{r.received_by_name?` • ${r.received_by_name}`:""}</small></div>)}{!purchase.receipts.length&&<p>Ainda não houve recebimento.</p>}</div></Card>
  </>}
 </>;
}

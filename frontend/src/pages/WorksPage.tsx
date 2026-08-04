import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, money, PageHeader } from "../components/Common";
import type { Client, Product, Work } from "../types";

const labels={budget:"Orçamento",approved:"Aprovada",in_progress:"Em execução",finished:"Finalizada",cancelled:"Cancelada"};

export function WorksPage(){
  const [works,setWorks]=useState<Work[]>([]);const [clients,setClients]=useState<Client[]>([]);const [products,setProducts]=useState<Product[]>([]);
  const [selected,setSelected]=useState<string>("");const [detail,setDetail]=useState<any>(null);const [error,setError]=useState("");
  const load=()=>Promise.all([api<Work[]>("/works"),api<Client[]>("/clients"),api<Product[]>("/products")]).then(([w,c,p])=>{setWorks(w);setClients(c);setProducts(p)});
  useEffect(()=>{load().catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(selected)api(`/works/${selected}`).then(setDetail);else setDetail(null)},[selected]);

  async function create(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
    try{await api("/works",{method:"POST",body:JSON.stringify(data)});e.currentTarget.reset();load();}catch(err){setError(err instanceof Error?err.message:"Erro");}
  }
  async function plan(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
    try{await api(`/works/${selected}/materials`,{method:"POST",body:JSON.stringify(data)});e.currentTarget.reset();setDetail(await api(`/works/${selected}`));load();}catch(err){setError(err instanceof Error?err.message:"Erro");}
  }
  async function useMaterial(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
    try{await api(`/works/${selected}/use-material`,{method:"POST",body:JSON.stringify(data)});e.currentTarget.reset();setDetail(await api(`/works/${selected}`));load();}catch(err){setError(err instanceof Error?err.message:"Erro");}
  }

  return <><PageHeader title="Obras" subtitle="Planejado versus realizado."/>
    <Card><h2>Nova obra</h2><form className="form-grid" onSubmit={create}>
      <select name="client_id" defaultValue=""><option value="">Cliente não informado</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input name="name" placeholder="Nome da obra" required/><select name="status"><option value="budget">Orçamento</option><option value="approved">Aprovada</option><option value="in_progress">Em execução</option></select>
      <input name="contracted_value" type="number" min="0" step="0.01" placeholder="Valor contratado"/>
      <input name="start_date" type="date"/><input name="end_date" type="date"/><input name="description" placeholder="Descrição"/>
      <button>Cadastrar</button>
    </form></Card>
    {error&&<ErrorBox message={error}/>}
    <div className="work-grid">{works.map(w=><button className={selected===w.id?"work-card selected":"work-card"} key={w.id} onClick={()=>setSelected(w.id)}>
      <div><strong>{w.name}</strong><span>{w.client_name||"Sem cliente"}</span></div><span className="pill">{labels[w.status]}</span>
      <dl><div><dt>Contratado</dt><dd>{money.format(Number(w.contracted_value))}</dd></div><div><dt>Planejado</dt><dd>{money.format(Number(w.planned_cost))}</dd></div><div><dt>Realizado</dt><dd>{money.format(Number(w.actual_cost))}</dd></div><div><dt>Resultado</dt><dd>{money.format(Number(w.contracted_value)-Number(w.actual_cost))}</dd></div></dl>
    </button>)}</div>
    {detail&&<Card><h2>{detail.name}: materiais</h2>
      <div className="split">
        <form onSubmit={plan}><h3>Planejar material</h3><select name="product_id" required defaultValue=""><option value="" disabled>Produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><input name="planned_quantity" type="number" min="0" step="0.001" placeholder="Quantidade planejada" required/><input name="planned_unit_cost" type="number" min="0" step="0.01" placeholder="Custo previsto unitário"/><button>Salvar planejamento</button></form>
        <form onSubmit={useMaterial}><h3>Lançar consumo real</h3><select name="product_id" required defaultValue=""><option value="" disabled>Produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} — saldo {p.quantity}</option>)}</select><input name="quantity" type="number" min="0.001" step="0.001" placeholder="Quantidade utilizada" required/><input name="note" placeholder="Observação"/><button>Lançar na obra</button></form>
      </div>
      <div className="table-wrap"><table><thead><tr><th>Material</th><th>Planejado</th><th>Custo planejado</th><th>Real</th><th>Custo real</th><th>Diferença</th></tr></thead>
      <tbody>{detail.materials.map((m:any)=><tr key={m.id}><td>{m.product_name}</td><td>{m.planned_quantity} {m.unit}</td><td>{money.format(Number(m.planned_quantity)*Number(m.planned_unit_cost))}</td><td>{m.actual_quantity} {m.unit}</td><td>{money.format(Number(m.actual_cost))}</td><td>{Number(m.actual_quantity)-Number(m.planned_quantity)} {m.unit}</td></tr>)}</tbody></table></div>
    </Card>}
  </>;
}

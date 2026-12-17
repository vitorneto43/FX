import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, PageHeader ,label as tr} from "../components/Common";
import type { Product } from "../types";

type Movement={id:string;created_at:string;product_name:string;unit:string;type:string;quantity:string;unit_cost:string;note?:string;user_name?:string;work_name?:string};

export function StockPage(){
  const [products,setProducts]=useState<Product[]>([]);
  const [movements,setMovements]=useState<Movement[]>([]);
  const [error,setError]=useState("");
  const load=()=>Promise.all([api<Product[]>("/products"),api<Movement[]>("/stock/movements")]).then(([p,m])=>{setProducts(p);setMovements(m)});
  useEffect(()=>{load().catch(e=>setError(e.message));},[]);

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");
    const data=Object.fromEntries(new FormData(e.currentTarget));
    try{await api("/stock/movements",{method:"POST",body:JSON.stringify(data)});e.currentTarget.reset();load();}
    catch(err){setError(err instanceof Error?err.message:"Erro");}
  }

  return <>
    <PageHeader title="Estoque" subtitle="Entradas, saídas, devoluções e ajustes."/>
    <Card><h2>Nova movimentação</h2><form className="form-grid" onSubmit={submit}>
      <select name="product_id" required defaultValue=""><option value="" disabled>Produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} — saldo {p.quantity} {p.unit}</option>)}</select>
      <select name="type"><option value="entry">Entrada</option><option value="exit">Saída</option><option value="adjustment_in">Ajuste de entrada</option><option value="adjustment_out">Ajuste de saída</option><option value="return">Devolução</option></select>
      <input name="quantity" type="number" min="0.001" step="0.001" placeholder="Quantidade" required/>
      <input name="unit_cost" type="number" min="0" step="0.01" placeholder="Custo unitário"/>
      <input name="note" placeholder="Observação"/>
      <button>Registrar</button>
    </form>{error&&<ErrorBox message={error}/>}</Card>
    <Card><div className="table-wrap"><table>
      <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Quantidade</th><th>Obra</th><th>Responsável</th><th>Observação</th></tr></thead>
      <tbody>{movements.map(m=><tr key={m.id}><td>{new Date(m.created_at).toLocaleString("pt-BR")}</td><td>{m.product_name}</td><td>{tr(m.type)}</td><td>{m.quantity} {m.unit}</td><td>{m.work_name||"—"}</td><td>{m.user_name||"—"}</td><td>{m.note||"—"}</td></tr>)}</tbody>
    </table></div></Card>
  </>;
}

import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, money, PageHeader } from "../components/Common";
import type { Product } from "../types";

export function ProductsPage() {
  const [items,setItems]=useState<Product[]>([]);
  const [error,setError]=useState("");
  const load=()=>api<Product[]>("/products").then(setItems).catch(e=>setError(e.message));
  useEffect(() => {
  void load();
}, []);

  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    const data=Object.fromEntries(new FormData(e.currentTarget));
    try { await api("/products",{method:"POST",body:JSON.stringify(data)}); e.currentTarget.reset(); load(); }
    catch(err){setError(err instanceof Error?err.message:"Erro");}
  }

  return <>
    <PageHeader title="Produtos" subtitle="Cadastro e posição atual do estoque."/>
    <Card><h2>Novo produto</h2>
      <form className="form-grid" onSubmit={submit}>
        <input name="sku" placeholder="SKU ou código"/>
        <input name="name" placeholder="Nome do produto" required/>
        <input name="unit" placeholder="Unidade: un, kg, saco, m³" required/>
        <input name="minimum_stock" type="number" min="0" step="0.001" placeholder="Estoque mínimo" required/>
        <button>Cadastrar</button>
      </form>
      {error&&<ErrorBox message={error}/>}
    </Card>
    <Card><div className="table-wrap"><table>
      <thead><tr><th>SKU</th><th>Produto</th><th>Quantidade</th><th>Mínimo</th><th>Custo médio</th><th>Valor</th></tr></thead>
      <tbody>{items.map(p=><tr key={p.id} className={p.low_stock?"low-row":""}>
        <td>{p.sku||"—"}</td><td>{p.name}</td><td>{p.quantity} {p.unit}</td><td>{p.minimum_stock}</td>
        <td>{money.format(Number(p.average_cost))}</td><td>{money.format(Number(p.stock_value))}</td>
      </tr>)}</tbody>
    </table></div></Card>
  </>;
}

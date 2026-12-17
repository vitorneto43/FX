import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, money, PageHeader ,label as tr} from "../components/Common";
import type { Product, Purchase, Supplier } from "../types";

type DraftItem={product_id:string;quantity:number;unit_cost:number};

export function PurchasesPage(){
  const [purchases,setPurchases]=useState<Purchase[]>([]);const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [products,setProducts]=useState<Product[]>([]);
  const [items,setItems]=useState<DraftItem[]>([]);const [error,setError]=useState("");
  const load=()=>Promise.all([api<Purchase[]>("/purchases"),api<Supplier[]>("/suppliers"),api<Product[]>("/products")]).then(([a,b,c])=>{setPurchases(a);setSuppliers(b);setProducts(c)});
  useEffect(()=>{load().catch(e=>setError(e.message));},[]);

  function addItem(e:FormEvent<HTMLFormElement>){e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget));setItems(v=>[...v,{product_id:String(d.product_id),quantity:Number(d.quantity),unit_cost:Number(d.unit_cost)}]);e.currentTarget.reset();}
  async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));try{await api("/purchases",{method:"POST",body:JSON.stringify({...data,items})});setItems([]);e.currentTarget.reset();load();}catch(err){setError(err instanceof Error?err.message:"Erro");}}
  async function post(id:string){try{await api(`/purchases/${id}/post`,{method:"POST"});load();}catch(err){setError(err instanceof Error?err.message:"Erro");}}

  return <><PageHeader title="Compras" subtitle="Cadastre a compra e depois lance seus itens no estoque."/>
    {error&&<ErrorBox message={error}/>}
    <Card><div className="split">
      <form onSubmit={addItem}><h2>Adicionar item</h2><select name="product_id" required defaultValue=""><option value="" disabled>Produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><input name="quantity" type="number" min="0.001" step="0.001" placeholder="Quantidade" required/><input name="unit_cost" type="number" min="0" step="0.01" placeholder="Custo unitário" required/><button>Adicionar item</button></form>
      <form onSubmit={create}><h2>Dados da compra</h2><select name="supplier_id" defaultValue=""><option value="">Fornecedor não informado</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><input name="invoice_number" placeholder="Nota ou documento"/><input name="purchase_date" type="date" defaultValue={new Date().toISOString().slice(0,10)}/><input name="notes" placeholder="Observações"/><button disabled={!items.length}>Salvar compra</button></form>
    </div>
    <h3>Itens atuais</h3>{items.map((x,i)=><div className="draft-item" key={i}><span>{products.find(p=>p.id===x.product_id)?.name}</span><span>{x.quantity} × {money.format(x.unit_cost)}</span><button onClick={()=>setItems(v=>v.filter((_,idx)=>idx!==i))}>Remover</button></div>)}
    </Card>
    <Card><div className="table-wrap"><table><thead><tr><th>Data</th><th>Fornecedor</th><th>Documento</th><th>Total</th><th>Situação</th><th></th></tr></thead>
      <tbody>{purchases.map(p=><tr key={p.id}><td>{new Date(p.purchase_date+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>{p.supplier_name||"—"}</td><td>{p.invoice_number||"—"}</td><td>{money.format(Number(p.total))}</td><td>{tr(p.status)}</td><td>{p.status==="draft"&&<button onClick={()=>post(p.id)}>Lançar no estoque</button>}</td></tr>)}</tbody>
    </table></div></Card>
  </>;
}

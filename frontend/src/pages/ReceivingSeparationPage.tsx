import { useEffect,useState } from "react";
import { api } from "../api";
import { Card,ErrorBox,PageHeader ,label as tr} from "../components/Common";

export function ReceivingSeparationPage(){
  const[data,setData]=useState<{purchases:any[];separation:any[]}>({purchases:[],separation:[]});const[error,setError]=useState("");
  const load=()=>api<{purchases:any[];separation:any[]}>("/operations/receiving-separation").then(setData);
  useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
  async function toggle(m:any,key:"checked"|"separated"|"loaded"){
    try{
      await api(`/operations/separation/${m.id}`,{method:"PUT",body:JSON.stringify({
        checked:key==="checked"?!m.checked:m.checked,
        separated:key==="separated"?!m.separated:m.separated,
        loaded:key==="loaded"?!m.loaded:m.loaded
      })});await load();
    }catch(err){setError(err instanceof Error?err.message:"Erro")}
  }
  return <><PageHeader title="Conferência e separação" subtitle="Liberação consciente da obra, mesmo sem saldo automático de estoque."/>
    {error&&<ErrorBox message={error}/>}
    <Card><h2>Recebimentos</h2><div className="table-wrap"><table><thead><tr><th>Pedido</th><th>Obra</th><th>Item</th><th>Quantidade</th><th>Situação</th><th>Divergência</th></tr></thead>
      <tbody>{data.purchases.map(p=><tr key={p.id}><td>{p.request_number||"—"}</td><td>{p.work_number}</td><td>{p.description}</td><td>{p.quantity}</td><td>{p.result||p.purchase_status}</td><td>{p.divergence_description||"—"}</td></tr>)}</tbody>
    </table></div></Card>
    <Card><h2>Separação por obra</h2><div className="table-wrap"><table><thead><tr><th>Obra</th><th>Material</th><th>Necessário</th><th>Situação</th><th>Conferido</th><th>Separado</th><th>Carregado</th></tr></thead>
      <tbody>{data.separation.map(m=><tr key={m.id}><td>{m.work_number}</td><td>{m.free_text_name}</td><td>{m.required_quantity}</td><td>{tr(m.status)}</td>
        <td><input type="checkbox" checked={Boolean(m.checked)} onChange={()=>toggle(m,"checked")}/></td>
        <td><input type="checkbox" checked={Boolean(m.separated)} onChange={()=>toggle(m,"separated")}/></td>
        <td><input type="checkbox" checked={Boolean(m.loaded)} onChange={()=>toggle(m,"loaded")}/></td></tr>)}</tbody>
    </table></div></Card>
  </>;
}

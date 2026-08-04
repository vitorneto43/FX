import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, PageHeader } from "../components/Common";
import type { Client } from "../types";

export function ContactsPage({kind}:{kind:"clients"|"suppliers"}){
  const [items,setItems]=useState<Client[]>([]); const [error,setError]=useState("");
  const singular=kind==="clients"?"Cliente":"Fornecedor";
  const title=kind==="clients"?"Clientes":"Fornecedores";
  const load=()=>api<Client[]>(`/${kind}`).then(setItems).catch(e=>setError(e.message));
  useEffect(() => {
  void load();
}, [kind]);

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");
    const data=Object.fromEntries(new FormData(e.currentTarget));
    try{await api(`/${kind}`,{method:"POST",body:JSON.stringify(data)});e.currentTarget.reset();load();}
    catch(err){setError(err instanceof Error?err.message:"Erro");}
  }

  return <><PageHeader title={title}/>
    <Card><h2>Novo {singular.toLowerCase()}</h2><form className="form-grid" onSubmit={submit}>
      <input name="name" placeholder="Nome" required/><input name="document" placeholder="CPF/CNPJ"/>
      <input name="phone" placeholder="Telefone"/><input name="email" type="email" placeholder="E-mail"/>
      <input name="address" placeholder="Endereço"/><input name="notes" placeholder="Observações"/>
      <button>Cadastrar</button>
    </form>{error&&<ErrorBox message={error}/>}</Card>
    <Card><div className="table-wrap"><table><thead><tr><th>Nome</th><th>Documento</th><th>Telefone</th><th>E-mail</th><th>Endereço</th></tr></thead>
      <tbody>{items.map(x=><tr key={x.id}><td>{x.name}</td><td>{x.document||"—"}</td><td>{x.phone||"—"}</td><td>{x.email||"—"}</td><td>{x.address||"—"}</td></tr>)}</tbody>
    </table></div></Card>
  </>;
}

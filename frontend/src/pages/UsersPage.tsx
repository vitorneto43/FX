import { useEffect, useState } from "react";
import { api } from "../api";
import { Card, PageHeader } from "../components/Common";

type U={id:string;name:string;email:string;role:string;active:boolean};
export function UsersPage(){
  const [users,setUsers]=useState<U[]>([]);
  const load=()=>api<U[]>("/users").then(setUsers);
  useEffect(()=>{load()},[]);
  async function save(u:U,role:string,active:boolean){await api(`/users/${u.id}`,{method:"PATCH",body:JSON.stringify({role,active})});load();}
  return <><PageHeader title="Usuários"/><Card><div className="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Ativo</th></tr></thead><tbody>
    {users.map(u=><tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td><select value={u.role} onChange={e=>save(u,e.target.value,u.active)}><option value="admin">Administrador</option><option value="manager">Gestor</option><option value="operator">Operador</option></select></td><td><input type="checkbox" checked={u.active} onChange={e=>save(u,u.role,e.target.checked)}/></td></tr>)}
  </tbody></table></div></Card></>;
}

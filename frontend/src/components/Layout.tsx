import type { ReactNode } from "react";
import type { User } from "../types";

export type Page=
  "dashboard"|"work_central"|"technical_report"|"work_stock"|"work_purchases"|"work_schedule"|"operational_indicators"|"work_finance"|"works"|"technical_projects"|"project_engineering"|"planning"|"purchases"|"receiving"|"clients"|"suppliers"|
  "products"|"documents"|"quality"|"reports"|"settings"|"users";

export function Layout(props:{user:User;page:Page;setPage:(p:Page)=>void;logout:()=>void;children:ReactNode}){
  const items:Array<[Page,string]>=[
    ["dashboard","Painel"],["work_central","Central da obra"],["technical_report","Laudo Técnico"],["work_stock","Estoque por Obra"],["work_purchases","Compras por Obra"],["work_schedule","Agenda de Obras"],["operational_indicators","Indicadores Operacionais"],["work_finance","Financeiro por Obra"],["works","Obras"],["technical_projects","Projetos técnicos"],["project_engineering","Engenharia do projeto"],["planning","Planejamento técnico"],
    ["purchases","Compras"],["receiving","Conferência e separação"],
    ["clients","Clientes"],["suppliers","Fornecedores"],["products","Produtos"],
    ["documents","Documentos"],["quality","Qualidade"],["reports","Relatórios"],
    ["settings","Configurações"]
  ];
  if(props.user.role==="admin")items.push(["users","Usuários"]);
  return <div className="app-shell"><aside className="sidebar">
    <div className="brand">FX</div><div className="user-box"><strong>{props.user.name}</strong><span>{props.user.role}</span></div>
    <nav>{items.map(([k,l])=><button key={k} className={props.page===k?"nav active":"nav"} onClick={()=>props.setPage(k)}>{l}</button>)}</nav>
    <div className="principle">A obra é a entidade central. Todas as demais funções derivam dela.</div>
    <button className="logout" onClick={props.logout}>Sair</button>
  </aside><main className="main">{props.children}</main></div>;
}

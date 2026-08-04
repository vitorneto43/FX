import type { ReactNode } from "react";
import type { User } from "../types";

export type Page = "dashboard"|"products"|"stock"|"clients"|"suppliers"|"works"|"purchases"|"users";

export function Layout(props: {
  user: User;
  page: Page;
  setPage: (p: Page) => void;
  logout: () => void;
  children: ReactNode;
}) {
  const items: Array<[Page,string]> = [
    ["dashboard","Painel"],
    ["products","Produtos"],
    ["stock","Estoque"],
    ["clients","Clientes"],
    ["suppliers","Fornecedores"],
    ["works","Obras"],
    ["purchases","Compras"]
  ];
  if (props.user.role === "admin") items.push(["users","Usuários"]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">FX</div>
        <div className="user-box">
          <strong>{props.user.name}</strong>
          <span>{props.user.role}</span>
        </div>
        <nav>
          {items.map(([key,label]) => (
            <button key={key} className={props.page===key ? "nav active" : "nav"} onClick={() => props.setPage(key)}>
              {label}
            </button>
          ))}
        </nav>
        <button className="logout" onClick={props.logout}>Sair</button>
      </aside>
      <main className="main">{props.children}</main>
    </div>
  );
}

import { useEffect, useState, type ReactNode } from "react";
import type { User } from "../types";
import { label } from "./Common";

export type Page =
  | "home" | "dashboard" | "work_central" | "technical_report" | "work_stock" | "work_purchases"
  | "work_schedule" | "operational_indicators" | "work_finance" | "works" | "technical_projects"
  | "project_engineering" | "planning" | "purchases" | "receiving" | "clients" | "suppliers"
  | "products" | "stock" | "documents" | "quality" | "users"
  | "my_plan" | "platform";

type Item = { page: Page; label: string; hint: string; adminOnly?: boolean; platformOnly?: boolean };
type Group = { title: string; icon: ReactNode; items: Item[] };

/* Ícones simples em SVG, sem dependência externa */
const svg = (d: string) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const icons = {
  home: svg("M3 11l9-8 9 8M5 10v10h14V10"),
  works: svg("M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6"),
  project: svg("M4 4h16v16H4zM4 9h16M9 9v11"),
  box: svg("M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8"),
  chart: svg("M4 20V10M10 20V4M16 20v-7M22 20H2"),
  people: svg("M16 11a4 4 0 1 0-8 0M3 21a9 9 0 0 1 18 0"),
};

/** Menu organizado pelo jeito que a vidraçaria trabalha, com nomes do dia a dia. */
export const GROUPS: Group[] = [
  { title: "Início", icon: icons.home, items: [
    { page: "home", label: "Início", hint: "Resumo do dia e o que precisa da sua atenção." },
    { page: "dashboard", label: "Tarefas e pendências", hint: "Tudo o que está aberto, por obra e por responsável." },
  ]},
  { title: "Obras", icon: icons.works, items: [
    { page: "work_central", label: "Minhas obras e projetos", hint: "Crie um projeto novo ou abra uma obra e veja tudo dela em um só lugar." },
    { page: "works", label: "Etapas das obras", hint: "Em que etapa cada obra está, da medição à instalação." },
    { page: "work_schedule", label: "Agenda de instalação", hint: "Quando e com qual equipe cada obra será feita." },
    { page: "technical_report", label: "Medição / laudo técnico", hint: "Preencha a medição e as fotos direto do celular na obra." },
    { page: "documents", label: "Documentos", hint: "Contratos, fotos e arquivos de cada obra." },
  ]},
  { title: "Projetos", icon: icons.project, items: [
    { page: "technical_projects", label: "Projetos técnicos", hint: "Projetos e peças de vidro de cada obra." },
    { page: "project_engineering", label: "Desenhos e revisões", hint: "Desenhos, marcações e versões do projeto." },
    { page: "planning", label: "Planejar materiais", hint: "O que cada obra precisa e o que falta comprar." },
  ]},
  { title: "Compras e estoque", icon: icons.box, items: [
    { page: "work_purchases", label: "Comprar para obra", hint: "Pedidos de vidro e material ligados a uma obra." },
    { page: "purchases", label: "Compras gerais", hint: "Compras para o estoque da empresa." },
    { page: "receiving", label: "Receber e separar", hint: "Confira o que chegou e separe para cada obra." },
    { page: "work_stock", label: "Material por obra", hint: "O que está reservado e usado em cada obra." },
    { page: "stock", label: "Estoque geral", hint: "Entradas, saídas e ajustes do estoque." },
    { page: "products", label: "Produtos", hint: "Cadastro de vidros, perfis, ferragens e acessórios." },
  ]},
  { title: "Gestão", icon: icons.chart, items: [
    { page: "work_finance", label: "Financeiro das obras", hint: "Quanto entrou, quanto saiu e o lucro de cada obra." },
    { page: "operational_indicators", label: "Indicadores", hint: "Prazos, atrasos e desempenho da operação." },
    { page: "quality", label: "Perdas e retrabalho", hint: "Registre quebras, retrabalho e desperdício." },
  ]},
  { title: "Cadastros", icon: icons.people, items: [
    { page: "clients", label: "Clientes", hint: "Cadastro de clientes." },
    { page: "suppliers", label: "Fornecedores", hint: "Cadastro de fornecedores." },
    { page: "users", label: "Usuários e acessos", hint: "Quem pode usar o sistema e o que pode fazer.", adminOnly: true },
    { page: "my_plan", label: "Minha vidraçaria e plano", hint: "Dados da empresa, plano e pagamento.", adminOnly: true },
    { page: "platform", label: "Todas as vidraçarias", hint: "Vidraçarias que usam o FX, planos e preços.", platformOnly: true },
  ]},
];

export function findItem(page: Page) {
  for (const g of GROUPS) { const i = g.items.find(x => x.page === page); if (i) return { group: g, item: i }; }
  return null;
}

export function Layout(props: { user: User; page: Page; setPage: (p: Page) => void; logout: () => void; children: ReactNode }) {
  const isAdmin = props.user.role === "admin";
  const current = findItem(props.page);
  const [open, setOpen] = useState<string>(current?.group.title ?? "Início");
  const [menuOpen, setMenuOpen] = useState(false);

  // Ao trocar de tela, abre o grupo certo e fecha o menu no celular
  useEffect(() => { if (current) setOpen(current.group.title); setMenuOpen(false); window.scrollTo(0, 0); }, [props.page]);

  const go = (p: Page) => props.setPage(p);

  return <div className={`app-shell ${menuOpen ? "menu-open" : ""}`}>
    <header className="topbar">
      <button className="menu-toggle" aria-label="Abrir menu" onClick={() => setMenuOpen(v => !v)}>☰</button>
      <div className="brand small">FX</div>
      <span className="topbar-title">{current?.item.label}</span>
    </header>

    <aside className="sidebar" aria-label="Menu principal">
      <div className="brand">FX</div>
      <div className="user-box">
        <div className="avatar">{props.user.name.trim().charAt(0).toUpperCase()}</div>
        <div><strong>{props.user.company?.name ?? props.user.name}</strong><span>{props.user.name} · {label(props.user.role)}</span></div>
      </div>

      <nav>
        {GROUPS.map(g => {
          const items = g.items.filter(i => (!i.adminOnly || isAdmin) && (!i.platformOnly || props.user.platform_admin));
          if (!items.length) return null;
          const single = items.length === 1;
          const isOpen = open === g.title;
          return <div className="nav-group" key={g.title}>
            <button className={`nav-group-title ${current?.group.title === g.title ? "has-active" : ""}`}
              aria-expanded={isOpen} onClick={() => single ? go(items[0].page) : setOpen(isOpen ? "" : g.title)}>
              {g.icon}<span>{g.title}</span>{!single && <i className={isOpen ? "chev up" : "chev"}>›</i>}
            </button>
            {isOpen && !single && <div className="nav-items">
              {items.map(i => <button key={i.page} title={i.hint}
                className={props.page === i.page ? "nav active" : "nav"} onClick={() => go(i.page)}>{i.label}</button>)}
            </div>}
          </div>;
        })}
      </nav>

      <button className="logout" onClick={props.logout}>Sair</button>
    </aside>

    <div className="backdrop" onClick={() => setMenuOpen(false)} />

    <main className="main">
      <PlanNotice user={props.user} go={go} />
      {current && props.page !== "home" && <div className="breadcrumb">
        <button onClick={() => go("home")}>Início</button><span>›</span>
        <span>{current.group.title}</span><span>›</span><strong>{current.item.label}</strong>
        <p className="screen-hint">{current.item.hint}</p>
      </div>}
      {props.children}
    </main>
  </div>;
}

/** Aviso no topo quando o teste está acabando ou o acesso ficou só para consulta. */
function PlanNotice({ user, go }: { user: User; go: (p: Page) => void }) {
  const c = user.company;
  if (!c) return null;
  const days = c.trial_ends_at ? Math.ceil((new Date(c.trial_ends_at).getTime() - Date.now()) / 86_400_000) : 0;
  let text = "";
  if (!c.can_write) text = c.status === "trial" ? "Seu teste acabou. Os dados continuam aqui, só para consulta." : "O acesso está só para consulta. Os dados continuam guardados.";
  else if (c.status === "past_due") text = "O último pagamento não passou. Regularize para não perder o acesso.";
  else if (c.status === "trial") text = days <= 1 ? "Seu teste grátis acaba hoje." : `Teste grátis: faltam ${days} dias.`;
  if (!text) return null;
  return <div className={`plan-notice ${c.can_write && c.status === "trial" ? "" : "bad"}`} role="status">
    <span>{text}</span>
    {user.role === "admin" ? <button onClick={() => go("my_plan")}>Ver planos</button> : <span>Fale com o administrador da vidraçaria.</span>}
  </div>;
}

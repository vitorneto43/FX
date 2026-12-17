import { useEffect, useState } from "react";
import { api } from "../api";
import { ErrorBox, label } from "../components/Common";
import type { Page } from "../components/Layout";
import type { User } from "../types";

type PanelData = {
  counts: { open: number; in_progress: number; blocked: number; critical: number; overdue: number };
  upcoming: Array<{ id: string; work_number: string; name: string; client_name?: string; operational_stage: string;
    planned_date?: string; scheduled_date?: string; responsible_name?: string; open_tasks: number }>;
};
type OpsData = { counts: {
  awaiting_planning: number; awaiting_review: number; glass_to_order: number; materials_to_buy: number;
  awaiting_delivery: number; awaiting_conference: number; awaiting_separation: number;
  works_with_pending: number; near_incomplete: number;
}};

type Alert = { value: number; text: string; action: string; page: Page; tone: "danger" | "warn" | "info" };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function HomePage({ user, go }: { user: User; go: (p: Page) => void }) {
  const [panel, setPanel] = useState<PanelData | null>(null);
  const [ops, setOps] = useState<OpsData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void Promise.allSettled([api<PanelData>("/operational-panel"), api<OpsData>("/operations/dashboard")])
      .then(([a, b]) => {
        if (a.status === "fulfilled") setPanel(a.value);
        if (b.status === "fulfilled") setOps(b.value);
        if (a.status === "rejected" && b.status === "rejected") setError((a.reason as Error)?.message || "Não foi possível carregar o resumo.");
      })
      .finally(() => setLoading(false));
  }, []);

  const n = (v: unknown) => Number(v) || 0;
  const alerts: Alert[] = [];
  if (panel) {
    alerts.push({ value: n(panel.counts.overdue), text: "tarefas atrasadas", action: "Ver tarefas", page: "dashboard", tone: "danger" });
    alerts.push({ value: n(panel.counts.critical), text: "tarefas urgentes", action: "Ver tarefas", page: "dashboard", tone: "danger" });
    alerts.push({ value: n(panel.counts.blocked), text: "tarefas travadas", action: "Destravar", page: "dashboard", tone: "warn" });
  }
  if (ops) {
    const c = ops.counts;
    alerts.push({ value: n(c.glass_to_order), text: "vidros para pedir", action: "Fazer pedido", page: "work_purchases", tone: "warn" });
    alerts.push({ value: n(c.materials_to_buy), text: "materiais para comprar", action: "Comprar", page: "work_purchases", tone: "warn" });
    alerts.push({ value: n(c.awaiting_conference), text: "entregas para conferir", action: "Conferir", page: "receiving", tone: "info" });
    alerts.push({ value: n(c.awaiting_separation), text: "obras para separar material", action: "Separar", page: "receiving", tone: "info" });
    alerts.push({ value: n(c.awaiting_planning), text: "obras aguardando planejamento", action: "Planejar", page: "planning", tone: "info" });
    alerts.push({ value: n(c.near_incomplete), text: "obras próximas com algo faltando", action: "Ver obras", page: "works", tone: "danger" });
  }
  const pending = alerts.filter(a => a.value > 0);

  const shortcuts: Array<{ page: Page; title: string; text: string }> = [
    { page: "work_central", title: "Abrir uma obra", text: "Tudo de uma obra em um só lugar" },
    { page: "technical_report", title: "Fazer medição", text: "Preencher laudo e fotos no celular" },
    { page: "work_purchases", title: "Comprar para obra", text: "Pedir vidro e material" },
    { page: "receiving", title: "Receber material", text: "Conferir o que chegou" },
    { page: "work_schedule", title: "Agenda", text: "Instalações da semana" },
    { page: "work_finance", title: "Financeiro", text: "Lucro de cada obra" },
  ];

  return <>
    <header className="home-header">
      <h1>{greeting()}, {user.name.split(" ")[0]}!</h1>
      <p>{loading ? "Carregando o resumo do dia..." : pending.length ? `Você tem ${pending.length} ${pending.length === 1 ? "ponto" : "pontos"} que precisam de atenção.` : "Está tudo em dia. Nenhuma pendência no momento."}</p>
    </header>
    {error && <ErrorBox message={error} />}

    {pending.length > 0 && <section>
      <h2 className="section-title">Precisa da sua atenção</h2>
      <div className="alert-grid">
        {pending.map(a => <button key={a.text} className={`alert-card tone-${a.tone}`} onClick={() => go(a.page)}>
          <strong>{a.value}</strong><span>{a.text}</span><em>{a.action} →</em>
        </button>)}
      </div>
    </section>}

    <section>
      <h2 className="section-title">O que você quer fazer?</h2>
      <div className="shortcut-grid">
        {shortcuts.map(s => <button key={s.page} className="shortcut" onClick={() => go(s.page)}>
          <strong>{s.title}</strong><span>{s.text}</span>
        </button>)}
      </div>
    </section>

    {panel && panel.upcoming?.length > 0 && <section className="card">
      <div className="card-title-row"><h2>Próximas obras</h2><button className="link" onClick={() => go("work_schedule")}>Ver agenda</button></div>
      <div className="upcoming-list">
        {panel.upcoming.slice(0, 6).map(w => {
          const d = w.scheduled_date || w.planned_date;
          return <button key={w.id} className="upcoming-item" onClick={() => go("work_central")}>
            <div className="date-chip">{d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "—"}</div>
            <div><strong>{w.client_name || w.name}</strong><small>Obra {w.work_number} · {label(w.operational_stage)}{w.responsible_name ? ` · ${w.responsible_name}` : ""}</small></div>
            {n(w.open_tasks) > 0 && <span className="task-badge" title="Pendências abertas">{w.open_tasks}</span>}
          </button>;
        })}
      </div>
    </section>}
  </>;
}

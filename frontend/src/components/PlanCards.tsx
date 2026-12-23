import type { ReactNode } from "react";
import { money } from "./Common";
import type { Plan } from "../types";

const many = (n: number | null, one: string, plural: string, none: string) => n == null ? none : `${n} ${n === 1 ? one : plural}`;

export function PlanCards({ plans, current, action }: { plans: Plan[]; current?: string; action?: (p: Plan) => ReactNode }) {
  return <div className="plan-grid">{plans.map(p => <section key={p.id} className={`plan-card ${p.id === current ? "current" : ""}`}>
    <h3>{p.name}</h3>
    <p className="plan-price">{p.price_cents ? <><strong>{money.format(p.price_cents / 100)}</strong> por mês</> : <strong>Fale com a gente</strong>}</p>
    {p.description && <p>{p.description}</p>}
    <ul>
      <li>{many(p.max_users, "usuário", "usuários", "Usuários sem limite")}</li>
      <li>{many(p.max_projects, "projeto em aberto", "projetos em aberto", "Projetos sem limite")}</li>
    </ul>
    {action?.(p)}
  </section>)}</div>;
}

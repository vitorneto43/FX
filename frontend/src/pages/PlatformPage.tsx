import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, PageHeader } from "../components/Common";
import type { Plan } from "../types";

type Row = {
  id: string; name: string; phone?: string; plan_id: string; status: string; trial_ends_at?: string; period_ends_at?: string;
  created_at: string; has_subscription: boolean; admin_email?: string; users: number; projects: number;
};
type Data = { companies: Row[]; plans: Plan[]; payments_enabled: boolean };
const STATUS: Record<string, string> = { trial: "Em teste", active: "Ativa", past_due: "Pagamento pendente", blocked: "Bloqueada", canceled: "Cancelada" };
const day = (d?: string) => d ? new Date(d).toLocaleDateString("pt-BR") : "";

export function PlatformPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = () => api<Data>("/platform").then(setData);
  useEffect(() => { void load().catch(e => setError(e.message)); }, []);

  async function run(done: string, action: () => Promise<unknown>) {
    setError(""); setNotice("");
    try { await action(); await load(); setNotice(done); } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
  }
  const change = (r: Row, body: object) => run(`${r.name}: alterado.`, () => api(`/platform/companies/${r.id}`, { method: "PATCH", body: JSON.stringify(body) }));
  function savePlan(e: FormEvent<HTMLFormElement>, id?: string) {
    e.preventDefault(); const form = e.currentTarget, f = new FormData(form), name = String(f.get("name"));
    const key = id ?? name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!id && data?.plans.some(p => p.id === key)) return setError("Já existe um plano com este nome.");
    void run(`Plano ${name} salvo.`, async () => {
      await api(`/platform/plans/${key}`, { method: "PUT", body: JSON.stringify({ ...Object.fromEntries(f), active: f.has("active") }) });
      if (!id) form.reset();
    });
  }

  if (!data) return error ? <ErrorBox message={error} /> : <p>Carregando...</p>;
  const fields = (p?: Plan) => <>
    <label>Nome<input name="name" defaultValue={p?.name} maxLength={80} required /></label>
    <label>Preço por mês (R$)<input name="price" type="number" min="1" step="0.01" placeholder="Vazio: fale com a gente" defaultValue={p?.price_cents ? p.price_cents / 100 : ""} /></label>
    <label>Máximo de usuários<input name="max_users" type="number" min="1" placeholder="Vazio: sem limite" defaultValue={p?.max_users ?? ""} /></label>
    <label>Projetos em aberto<input name="max_projects" type="number" min="1" placeholder="Vazio: sem limite" defaultValue={p?.max_projects ?? ""} /></label>
    <label className="wide">Descrição<input name="description" defaultValue={p?.description ?? ""} /></label>
    <label className="check"><input name="active" type="checkbox" defaultChecked={p?.active ?? true} /> Aparece para os clientes</label>
  </>;

  return <><PageHeader title="Todas as vidraçarias" subtitle="Só você vê esta tela. Os dados internos de cada vidraçaria não aparecem aqui." />
    {error && <ErrorBox message={error} />}{notice && <div className="notice" role="status">{notice}</div>}
    {!data.payments_enabled && <div className="plan-notice"><span>Pagamento pelo site desligado. Confira a chave da Stripe (STRIPE_SECRET_KEY) no projeto fx, na Vercel.</span></div>}
    <Card><h2>{data.companies.length} {data.companies.length === 1 ? "vidraçaria" : "vidraçarias"}</h2><div className="table-wrap"><table>
      <thead><tr><th>Vidraçaria</th><th>Situação</th><th>Plano</th><th>Uso</th><th>Ação</th></tr></thead><tbody>
      {data.companies.map(r => <tr key={r.id}>
        <td><strong>{r.name}</strong><br /><small>{r.admin_email} {r.phone}<br />desde {day(r.created_at)}</small></td>
        <td>{STATUS[r.status] ?? r.status}<br /><small>{r.status === "trial" ? `até ${day(r.trial_ends_at)}` : r.has_subscription ? `Stripe, até ${day(r.period_ends_at)}` : r.status === "active" ? "liberada por você" : ""}</small></td>
        <td><select aria-label={`Plano de ${r.name}`} value={r.plan_id} disabled={r.has_subscription && r.status !== "canceled"} onChange={e => void change(r, { plan_id: e.target.value })}>{data.plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
        <td>{r.users} usuários<br />{r.projects} projetos</td>
        <td><div className="row-actions">
          {r.status !== "active" && <button onClick={() => void change(r, { status: "active" })}>Liberar</button>}
          {!r.has_subscription && <button onClick={() => void change(r, { status: "trial", trial_days: 14 })}>Teste de 14 dias</button>}
          {r.status !== "blocked" && <button className="ghost-button" onClick={() => { if (window.confirm(`Bloquear ${r.name}? Ela só vai poder consultar.`)) void change(r, { status: "blocked" }); }}>Bloquear</button>}
        </div></td></tr>)}
    </tbody></table></div></Card>
    <h2 className="section-title">Planos e preços</h2>
    <p>Mudar o preço vale para quem assinar a partir de agora. Quem já assina continua no preço antigo.</p>
    {data.plans.map(p => <Card key={p.id}><form className="form-grid" onSubmit={e => savePlan(e, p.id)}>{fields(p)}<button>Salvar {p.name}</button></form></Card>)}
    <Card><h2>Criar outro plano</h2><form className="form-grid" onSubmit={e => savePlan(e)}>{fields()}<button>Criar plano</button></form></Card>
  </>;
}

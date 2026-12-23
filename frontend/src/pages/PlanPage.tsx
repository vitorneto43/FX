import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, money, PageHeader } from "../components/Common";
import { PlanCards } from "../components/PlanCards";
import type { Company, Plan } from "../types";

type Data = {
  company: Company; plan: Plan; plans: Plan[]; usage: { users: number; projects: number };
  payments_enabled: boolean; has_subscription: boolean; changed?: boolean; url?: string;
};
const day = (d?: string | null) => d ? new Date(d).toLocaleDateString("pt-BR") : "";
const WHATSAPP = "5581992512747";

function situation(c: Company) {
  if (c.status === "trial") return c.can_write ? `Teste grátis até ${day(c.trial_ends_at)}` : "Teste encerrado";
  if (c.status === "active") return c.cancel_at_period_end ? `Cancelado, com acesso até ${day(c.period_ends_at)}` : c.period_ends_at ? `Ativo, renova em ${day(c.period_ends_at)}` : "Ativo";
  if (c.status === "past_due") return "Pagamento pendente";
  if (c.status === "canceled") return c.can_write ? `Cancelado, com acesso até ${day(c.period_ends_at)}` : "Cancelado";
  return "Bloqueado";
}

export function PlanPage({ onChange }: { onChange: () => Promise<unknown> }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Plan | "cancel" | null>(null);

  async function run(action: () => Promise<Data>, done?: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await action();
      if (r.url) { window.location.href = r.url; return; }
      setData(r); if (done) setNotice(done); setConfirm(null);
      await onChange().catch(() => {});
    } catch (e) { setError(e instanceof Error ? e.message : "Erro"); }
    finally { setBusy(false); }
  }
  const post = (path: string, body: object = {}) => () => api<Data>(path, { method: "POST", body: JSON.stringify(body) });

  useEffect(() => {
    if (window.location.hash.includes("pago=1")) {
      window.history.replaceState(null, "", "#/my_plan");
      void run(post("/billing/sync"), "Pagamento conferido. Veja a situação do seu plano abaixo.");
    } else void run(() => api<Data>("/billing"));
  }, []);

  if (!data) return error ? <ErrorBox message={error} /> : <p>Carregando...</p>;
  const { company: c, plan, usage } = data;

  function choose(p: Plan) {
    if (p.id === c.plan_id && data!.has_subscription && !c.cancel_at_period_end) return <span className="plan-current">Seu plano</span>;
    if (!p.price_cents || !data!.payments_enabled) {
      const text = encodeURIComponent(`Olá! Sou da vidraçaria ${c.name} e quero o plano ${p.name} do FX.`);
      return <a className="primary-button" href={`https://wa.me/${WHATSAPP}?text=${text}`} target="_blank" rel="noreferrer">Falar no WhatsApp</a>;
    }
    return <button className="primary-button" disabled={busy} onClick={() => data!.has_subscription ? setConfirm(p) : void run(post("/billing/checkout", { plan_id: p.id }))}>
      {data!.has_subscription ? "Mudar para este" : "Assinar"}</button>;
  }
  function saveCompany(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const body = JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)));
    void run(() => api<Data>("/billing/company", { method: "PUT", body }), "Dados salvos.");
  }

  return <><PageHeader title="Minha vidraçaria e plano" />
    {error && <ErrorBox message={error} />}{notice && <div className="notice" role="status">{notice}</div>}
    <Card><h2>Plano {plan.name}</h2>
      <p><strong>{situation(c)}</strong></p>
      <p>Em uso: {usage.users}{plan.max_users ? ` de ${plan.max_users}` : ""} usuários e {usage.projects}{plan.max_projects ? ` de ${plan.max_projects}` : ""} projetos em aberto.</p>
      {c.status === "past_due" && data.payments_enabled && <button className="primary-button" disabled={busy} onClick={() => void run(post("/billing/open-invoice"))}>Pagar agora</button>}
      {data.has_subscription && !c.cancel_at_period_end && <button className="ghost-button" disabled={busy} onClick={() => setConfirm("cancel")}>Cancelar assinatura</button>}
    </Card>
    {confirm && <Card className="confirm-card">{confirm === "cancel"
      ? <><h2>Cancelar a assinatura?</h2><p>Você usa até {day(c.period_ends_at)}. Depois, seus dados ficam guardados, só para consulta.</p>
        <div className="form-actions"><button className="primary-button" disabled={busy} onClick={() => void run(post("/billing/cancel"), "Assinatura cancelada.")}>Sim, cancelar</button><button className="ghost-button" onClick={() => setConfirm(null)}>Voltar</button></div></>
      : <><h2>Mudar para o plano {confirm.name}?</h2><p>Passa a custar {money.format((confirm.price_cents ?? 0) / 100)} por mês no mesmo cartão. A diferença dos dias restantes entra na próxima fatura.</p>
        <div className="form-actions"><button className="primary-button" disabled={busy} onClick={() => void run(post("/billing/checkout", { plan_id: confirm.id }), "Plano alterado.")}>Sim, mudar</button><button className="ghost-button" onClick={() => setConfirm(null)}>Voltar</button></div></>}
    </Card>}
    <h2 className="section-title">Planos</h2>
    <PlanCards plans={data.plans} current={c.plan_id} action={choose} />
    <Card><h2>Dados da vidraçaria</h2><form className="form-grid" onSubmit={saveCompany}>
      <label>Nome<input name="name" defaultValue={c.name} maxLength={160} required /></label>
      <label>CNPJ ou CPF<input name="document" defaultValue={c.document ?? ""} maxLength={30} /></label>
      <label>WhatsApp<input name="phone" type="tel" defaultValue={c.phone ?? ""} maxLength={40} /></label>
      <button disabled={busy}>Salvar</button>
    </form></Card></>;
}

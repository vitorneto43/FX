import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import type { User } from "../types";

export function AuthPage({ onAuth, isNew }: { isNew: boolean; onAuth: (token: string, user: User) => void }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const result = await api<{ token: string; user: User }>(isNew ? "/auth/register" : "/auth/login", { method: "POST", body: JSON.stringify(data) });
      onAuth(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-column">
        <form className="auth-card" onSubmit={submit}>
          <a className="auth-brand" href="#/" aria-label="FX, página inicial">FX</a>
          <h1>{isNew ? "Cadastre a sua vidraçaria" : "Entrar"}</h1>
          <p className="auth-hint">{isNew
            ? "Você testa grátis por 14 dias, sem cartão. Seus clientes, projetos e valores ficam separados: nenhuma outra vidraçaria vê."
            : "Sistema de gestão para vidraçarias: projetos, compras, estoque, agenda e financeiro."}</p>
          {isNew && <label>Nome da vidraçaria<input name="company_name" maxLength={160} autoComplete="organization" required /></label>}
          {isNew && <label>Seu nome<input name="name" maxLength={120} autoComplete="name" required /></label>}
          {isNew && <label>WhatsApp<input name="phone" type="tel" maxLength={40} autoComplete="tel" /></label>}
          <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
          <label>Senha{isNew && " (mínimo 8 caracteres)"}<input name="password" type="password" minLength={8} autoComplete={isNew ? "new-password" : "current-password"} required /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <button disabled={loading}>{loading ? "Aguarde..." : isNew ? "Começar teste grátis" : "Entrar"}</button>
          <a className="link-button" href={isNew ? "#/entrar" : "#/cadastro"}>{isNew ? "Já tenho conta" : "Cadastrar minha vidraçaria"}</a>
        </form>
      </div>
    </div>
  );
}

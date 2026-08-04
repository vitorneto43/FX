import { FormEvent, useState } from "react";
import { api } from "../api";
import type { User } from "../types";

export function AuthPage({onAuth}: {onAuth:(token:string,user:User)=>void}) {
  const [mode,setMode] = useState<"login"|"register">("login");
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(false);

  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const result = await api<{token:string; user:User}>(`/auth/${mode}`, {
        method:"POST", body:JSON.stringify(data)
      });
      onAuth(result.token,result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">FX</div>
        <h1>{mode==="login" ? "Entrar" : "Criar primeira conta"}</h1>
        {mode==="register" && <input name="name" placeholder="Nome completo" required />}
        <input name="email" type="email" placeholder="E-mail" required />
        <input name="password" type="password" minLength={8} placeholder="Senha" required />
        {error && <div className="error">{error}</div>}
        <button disabled={loading}>{loading ? "Aguarde..." : mode==="login" ? "Entrar" : "Criar conta"}</button>
        <button type="button" className="link-button" onClick={() => setMode(mode==="login"?"register":"login")}>
          {mode==="login" ? "Criar primeira conta" : "Já tenho conta"}
        </button>
      </form>
    </div>
  );
}

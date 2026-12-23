import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Card, ErrorBox, PageHeader } from "../components/Common";

type U = { id: string; name: string; email: string; role: string; active: boolean };
const roles = <><option value="operator">Operador</option><option value="manager">Gestor</option><option value="admin">Administrador</option></>;

export function UsersPage() {
  const [users, setUsers] = useState<U[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetting, setResetting] = useState("");
  const load = () => api<U[]>("/users").then(setUsers);
  useEffect(() => { void load().catch(e => setError(e.message)); }, []);

  async function run(done: string, action: () => Promise<unknown>) {
    setError(""); setNotice("");
    try { await action(); setNotice(done); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Erro"); return false; }
    finally { await load().catch(() => {}); }
  }
  const save = (u: U, change: Partial<U> & { password?: string }, done: string) =>
    run(done, () => api(`/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ role: u.role, active: u.active, ...change }) }));

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (await run("Pessoa cadastrada. Passe o e-mail e a senha para ela entrar.", () => api("/users", { method: "POST", body: JSON.stringify(data) }))) form.reset();
  }
  async function reset(e: FormEvent<HTMLFormElement>, u: U) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    if (await save(u, { password }, `Senha de ${u.name} trocada.`)) setResetting("");
  }

  return <><PageHeader title="Usuários e acessos" subtitle="Somente pessoas cadastradas aqui entram no sistema da sua vidraçaria." />
    {error && <ErrorBox message={error} />}{notice && <div className="notice" role="status">{notice}</div>}
    <Card><h2>Cadastrar pessoa</h2><form className="form-grid" onSubmit={create}>
      <label>Nome<input name="name" maxLength={120} required /></label>
      <label>E-mail<input name="email" type="email" required /></label>
      <label>Senha inicial (mínimo 8)<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
      <label>Papel<select name="role" defaultValue="operator">{roles}</select></label>
      <button>Cadastrar</button>
    </form></Card>
    <Card><div className="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Ativo</th><th>Senha</th></tr></thead><tbody>
      {users.map(u => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td>
        <td><select aria-label={`Papel de ${u.name}`} value={u.role} onChange={e => void save(u, { role: e.target.value }, "Papel alterado.")}>{roles}</select></td>
        <td><input aria-label={`${u.name} ativo`} type="checkbox" checked={u.active} onChange={e => void save(u, { active: e.target.checked }, e.target.checked ? "Acesso ligado." : "Acesso desligado.")} /></td>
        <td>{resetting === u.id
          ? <form className="inline-form" onSubmit={e => void reset(e, u)}><input name="password" type="password" minLength={8} placeholder="Nova senha" autoComplete="new-password" required /><button>Salvar</button></form>
          : <button onClick={() => setResetting(u.id)}>Trocar senha</button>}</td></tr>)}
    </tbody></table></div></Card></>;
}

import { useEffect, useState } from "react";
import { api } from "../api";
import { money } from "../components/Common";
import type { Plan } from "../types";
import "../landing.css";

const WHATSAPP = `https://wa.me/5581992512747?text=${encodeURIComponent("Olá! Quero conhecer o FX para a minha vidraçaria.")}`;

const SCREENS = [
  { img: "/tela-inicio.webp", title: "O que eu resolvo primeiro hoje?", alt: "Tela inicial do FX no celular, com tarefas urgentes e vidros para pedir" },
  { img: "/tela-obras.webp", title: "Em que pé está cada obra?", alt: "Tela de obras do FX no celular, separadas por etapa" },
  { img: "/tela-financeiro.webp", title: "Essa obra deu lucro?", alt: "Financeiro do FX no celular, com valores vendidos, recebidos e a receber" },
];

const STAGES = [
  { name: "Nova obra", items: ["Conferir proposta e medidas", "Conferir materiais", "Gerar pedido de vidro"] },
  { name: "Compras", items: ["Pedido enviado", "Material recebido e conferido", "Material separado"] },
  { name: "Agendamento", items: ["Cliente confirmado", "Equipe definida", "Veículo definido"] },
  { name: "Execução", items: ["Fotos antes e depois", "Recebimento", "Garantia entregue"] },
  { name: "Finalizada", items: ["Histórico e fotos guardados na obra"] },
];

const FAQ = [
  ["Preciso instalar alguma coisa?", "Não. O FX abre no navegador do celular, do tablet ou do computador, com o mesmo login."],
  ["Outra vidraçaria consegue ver os meus dados?", "Não. Clientes, projetos, estoque e valores ficam separados. Só entra quem você cadastrar na sua equipe."],
  ["O que acontece quando o teste acaba?", "Você escolhe um plano para continuar. Se não escolher, nada é apagado: você ainda consulta tudo, mas não grava coisas novas."],
  ["Posso mudar de plano ou cancelar?", "Pode, quando quiser, dentro do próprio FX. Se cancelar, usa até o fim do mês já pago."],
  ["O FX emite nota fiscal?", "Ainda não. Você pode guardar a nota junto da obra, na área de documentos."],
];

/** O vidraceiro faz a própria conta: o FX não promete nada, só multiplica o que ele escreveu. */
function LossPad() {
  const [cost, setCost] = useState(""), [times, setTimes] = useState("");
  const number = (v: string, max: number) => Math.min(Math.max(Number(v.replace(/\./g, "").replace(",", ".")) || 0, 0), max);
  const C = number(cost, 1_000_000), T = number(times, 200), year = C * T * 12;
  const reais = (v: number) => money.format(v).replace(",00", "");
  const field = (label: string, hint: string, value: string, set: (v: string) => void) =>
    <label>{label}<input type="text" inputMode="decimal" maxLength={10} placeholder={hint} value={value} onChange={e => set(e.target.value.replace(/[^\d.,]/g, ""))} /></label>;
  return <div className="lp-pad">
    <svg viewBox="0 0 350 190" aria-hidden="true">
      <rect className="glass" x="75" y="14" width="200" height="162" />
      {year ? <path className="crack" d="M182 88L236 14M182 88L275 104M182 88L214 176M182 88L112 176M182 88L75 122M182 88L128 14M209 51L226 92L198 132L147 132L128 105L155 51Z" />
        : <path className="shine" d="M111 82L165 28M111 105L188 28" />}
    </svg>
    <div className="lp-pad-fields">
      {field("Quanto custou? (R$)", "Ex.: 800", cost, setCost)}{field("Vezes por mês?", "Ex.: 2", times, setTimes)}
    </div>
    <div aria-live="polite">{year ? <>
      <p className="lp-pad-total"><strong>{reais(year)}</strong> por ano</p>
      <p className="lp-pad-note">Conta sua: {reais(C)}, {T.toLocaleString("pt-BR")} {T === 1 ? "vez" : "vezes"} por mês, em 12 meses. O que você faria com esse dinheiro?</p>
    </> : <p className="lp-pad-note">Escreva os dois números e veja quanto dá num ano.</p>}</div>
  </div>;
}

export function LandingPage() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { api<Plan[]>("/plans").then(setPlans).catch(() => setFailed(true)); }, []);
  const go = (id: string) => (e: { preventDefault(): void }) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return <div className="lp">
    <header className="lp-top"><div className="lp-in">
      <span className="lp-name"><span className="lp-logo">FX</span> Para vidraçarias</span>
      <nav aria-label="Página"><a href="#precos" onClick={go("precos")}>Preços</a><a href="#/entrar">Entrar</a></nav>
    </div></header>

    <main>
      <section className="lp-hero"><div className="lp-in">
        <div className="lp-hero-text">
          <h1>Quanto custou a última obra que deu errado?</h1>
          <p>Vidro pedido errado, viagem perdida, retrabalho, desconto para o cliente não reclamar. Qual foi a sua?</p>
          <div className="lp-cta">
            <a className="lp-btn" href="#/cadastro">Testar grátis por 14 dias</a>
            <a className="lp-btn alt" href="#precos" onClick={go("precos")}>Ver preços</a>
          </div>
          <p className="lp-small">Não pede cartão. Funciona no celular e no computador.</p>
        </div>
        <LossPad />
      </div></section>

      <section className="lp-screens"><div className="lp-in">
        <h2>E hoje, você sabe responder?</h2>
        <div className="lp-shots">{SCREENS.map(s => <figure key={s.img}>
          <figcaption><h3>{s.title}</h3></figcaption>
          <img src={s.img} alt={s.alt} width={780} height={1240} loading="lazy" />
        </figure>)}</div>
        <p className="lp-small">Telas reais do FX, com dados de exemplo.</p>
      </div></section>

      <section className="lp-flow"><div className="lp-in">
        <h2>Em qual etapa a sua obra costuma travar?</h2>
        <ol>{STAGES.map(s => <li key={s.name}><h3>{s.name}</h3><ul>{s.items.map(i => <li key={i}>{i}</li>)}</ul></li>)}</ol>
      </div></section>

      <section className="lp-prices" id="precos"><div className="lp-in">
        <h2>Preços</h2>
        <p className="lp-lead">Quantas pessoas trabalham com você, e quantos projetos estão em aberto agora? O preço depende só disso. Todos os planos têm todas as funções, e projeto finalizado não conta.</p>
        {plans ? <div className="lp-plans">{plans.map(p => <div key={p.id} className="lp-plan">
          <h3>{p.name}</h3>
          <p className="lp-price">{p.price_cents ? <><strong>{money.format(p.price_cents / 100).replace(",00", "")}</strong> por mês</> : <strong>Fale com a gente</strong>}</p>
          <ul>
            <li>{p.max_users ? `Até ${p.max_users} usuários` : "Usuários sem limite"}</li>
            <li>{p.max_projects ? `Até ${p.max_projects} projetos em aberto` : "Projetos sem limite"}</li>
          </ul>
          {p.description && <p>{p.description}</p>}
          <a className="lp-btn" href="#/cadastro">Testar grátis</a>
        </div>)}</div>
          : <p className="lp-wait" role="status">{failed ? <>Os preços não carregaram. <a href={WHATSAPP}>Peça pelo WhatsApp</a>.</> : "Carregando os preços..."}</p>}
        <p className="lp-small">O teste começa no plano Pro. Você escolhe o plano depois, dentro do sistema.</p>
      </div></section>

      <section className="lp-faq"><div className="lp-in">
        <h2>Antes de começar</h2>
        <div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </div></section>

      <section className="lp-end"><div className="lp-in">
        <h2>Qual obra você cadastraria primeiro?</h2>
        <div className="lp-cta">
          <a className="lp-btn" href="#/cadastro">Testar grátis por 14 dias</a>
          <a className="lp-btn alt" href={WHATSAPP} target="_blank" rel="noreferrer">Tirar dúvida no WhatsApp</a>
        </div>
      </div></section>
    </main>
    <footer className="lp-foot"><div className="lp-in">FX é um software da <a href="https://www.veigasoftwares.com.br">Veiga Softwares</a>.</div></footer>
  </div>;
}

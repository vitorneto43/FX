import { useEffect, useState } from "react";
import { api } from "../api";
import { money } from "../components/Common";
import type { Plan } from "../types";
import "../landing.css";

const WHATSAPP = `https://wa.me/5581992512747?text=${encodeURIComponent("Olá! Quero conhecer o FX para a minha vidraçaria.")}`;

const SCREENS = [
  { img: "/tela-inicio.webp", title: "O que eu resolvo primeiro hoje?", text: "A tela inicial mostra o que está atrasado, os vidros que faltam pedir e as obras próximas com algo faltando.", alt: "Tela inicial do FX no celular, com tarefas urgentes e vidros para pedir" },
  { img: "/tela-obras.webp", title: "Em que pé está cada obra?", text: "Cada projeto anda da medição até a entrega. Um cliente pode ter vários, e cada um guarda as próprias medidas, compras, fotos e documentos.", alt: "Tela de obras do FX no celular, separadas por etapa" },
  { img: "/tela-financeiro.webp", title: "Essa obra deu lucro?", text: "O FX junta o que você vendeu, recebeu e gastou em cada obra. As compras entram sozinhas no custo.", alt: "Financeiro do FX no celular, com valores vendidos, recebidos e a receber" },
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

/** Prancheta: a pessoa digita a medida e vê a peça cotada, como no projeto técnico do FX. */
function MeasurePad() {
  const [w, setW] = useState("1200"), [h, setH] = useState("1900"), [n, setN] = useState("2");
  const clamp = (v: string, max: number) => Math.min(Math.max(Math.round(Number(v)) || 0, 0), max);
  const W = clamp(w, 6000), H = clamp(h, 6000), N = clamp(n, 999);
  const scale = Math.min(230 / Math.max(W, 1), 230 / Math.max(H, 1));
  const pw = Math.max(W * scale, 14), ph = Math.max(H * scale, 14);
  const x = 60 + (230 - pw) / 2, y = 22 + (230 - ph) / 2;
  const area = (W * H * N) / 1_000_000;
  const field = (label: string, value: string, set: (v: string) => void, max: number) =>
    <label>{label}<input type="number" inputMode="numeric" min={1} max={max} value={value} onChange={e => set(e.target.value)} /></label>;
  return <div className="lp-pad">
    <svg viewBox="0 0 350 310" role="img" aria-label={`Vidro de ${W} por ${H} milímetros`}>
      <rect className="glass" x={x} y={y} width={pw} height={ph} />
      <path className="shine" d={`M${x + pw * .18} ${y + ph * .42}L${x + pw * .5} ${y + ph * .1}M${x + pw * .18} ${y + ph * .56}L${x + pw * .66} ${y + ph * .1}`} />
      <g className="dim">
        <path d={`M${x} ${y + ph + 6}V${y + ph + 26}M${x + pw} ${y + ph + 6}V${y + ph + 26}M${x} ${y + ph + 18}H${x + pw}`} />
        <path d={`M${x - 6} ${y}H${x - 26}M${x - 6} ${y + ph}H${x - 26}M${x - 18} ${y}V${y + ph}`} />
        <text x={x + pw / 2} y={y + ph + 40} textAnchor="middle">{W}</text>
        <text x={x - 28} y={y + ph / 2} textAnchor="middle" transform={`rotate(-90 ${x - 28} ${y + ph / 2})`}>{H}</text>
      </g>
    </svg>
    <div className="lp-pad-fields">
      {field("Largura (mm)", w, setW, 6000)}{field("Altura (mm)", h, setH, 6000)}{field("Peças", n, setN, 999)}
    </div>
    <p className="lp-pad-total" aria-live="polite"><strong>{area.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</strong> de vidro</p>
    <p className="lp-pad-note">No FX, a medida vira peça do projeto e entra na lista de material da obra.</p>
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
      <span className="lp-logo">FX</span>
      <nav aria-label="Página"><a href="#precos" onClick={go("precos")}>Preços</a><a href="#/entrar">Entrar</a></nav>
    </div></header>

    <main>
      <section className="lp-hero"><div className="lp-in">
        <div className="lp-hero-text">
          <h1>O sistema da sua vidraçaria, da medição ao lucro</h1>
          <p>Projetos, pedidos de vidro, estoque, agenda de instalação e financeiro no mesmo lugar. Feito só para vidraçaria.</p>
          <div className="lp-cta">
            <a className="lp-btn" href="#/cadastro">Testar grátis por 14 dias</a>
            <a className="lp-btn alt" href="#precos" onClick={go("precos")}>Ver preços</a>
          </div>
          <p className="lp-small">Não pede cartão. Funciona no celular e no computador.</p>
        </div>
        <MeasurePad />
      </div></section>

      <section className="lp-screens"><div className="lp-in">
        <h2>Três perguntas que o FX responde na hora</h2>
        <div className="lp-shots">{SCREENS.map(s => <figure key={s.img}>
          <figcaption><h3>{s.title}</h3><p>{s.text}</p></figcaption>
          <img src={s.img} alt={s.alt} width={780} height={1240} loading="lazy" />
        </figure>)}</div>
        <p className="lp-small">Telas reais do FX, com dados de exemplo.</p>
      </div></section>

      <section className="lp-flow"><div className="lp-in">
        <h2>Cada etapa com a sua conferência</h2>
        <p className="lp-lead">Antes de passar a obra adiante, você confere a lista da etapa. Toda a equipe vê o que já foi feito e o que falta.</p>
        <ol>{STAGES.map(s => <li key={s.name}><h3>{s.name}</h3><ul>{s.items.map(i => <li key={i}>{i}</li>)}</ul></li>)}</ol>
      </div></section>

      <section className="lp-prices" id="precos"><div className="lp-in">
        <h2>Todas as funções em todos os planos</h2>
        <p className="lp-lead">Você paga pelo tamanho da equipe e pela quantidade de projetos em aberto. Projeto finalizado não conta.</p>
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
        <h2>Cadastre a primeira obra hoje</h2>
        <div className="lp-cta">
          <a className="lp-btn" href="#/cadastro">Testar grátis por 14 dias</a>
          <a className="lp-btn alt" href={WHATSAPP} target="_blank" rel="noreferrer">Tirar dúvida no WhatsApp</a>
        </div>
      </div></section>
    </main>
    <footer className="lp-foot"><div className="lp-in">FX é um software da <a href="https://www.veigasoftwares.com.br">Veiga Softwares</a>.</div></footer>
  </div>;
}

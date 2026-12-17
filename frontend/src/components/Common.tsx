import type { ReactNode } from "react";

export const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function PageHeader({title, subtitle}: {title:string; subtitle?:string}) {
  return <header className="page-header"><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</header>;
}

export function Card({children, className=""}: {children:ReactNode; className?:string}) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function ErrorBox({message}: {message:string}) {
  return <div className="error" role="alert">{message}</div>;
}

export function Empty({text}: {text:string}) {
  return <div className="empty">{text}</div>;
}

/**
 * Traduz os códigos internos do sistema (status, prioridade, tipo, categoria...)
 * para palavras que o cliente entende. Se o código não estiver aqui, ele
 * vira um texto legível em vez de aparecer como "in_progress".
 */
const LABELS: Record<string,string> = {
  // situação geral
  open:"Aberta", in_progress:"Em andamento", blocked:"Bloqueada", resolved:"Resolvida", closed:"Fechada",
  done:"Feito", completed:"Concluída", finished:"Concluída", cancelled:"Cancelada", canceled:"Cancelada",
  pending:"Pendente", active:"Ativa", inactive:"Inativa", draft:"Rascunho", posted:"Lançada no estoque",
  approved:"Aprovada", rejected:"Recusada", requested:"Solicitada", confirmed:"Confirmada", processing:"Em processamento",
  ready:"Pronta", planned:"Planejada", overdue:"Atrasada", paid:"Paga", ok:"OK", na:"Não se aplica", missing:"Faltando",
  // prioridade
  critical:"Urgente", high:"Alta", normal:"Normal", low:"Baixa",
  // etapas da obra
  budget:"Orçamento", planning:"Planejamento", review:"Revisão", purchases:"Compras",
  awaiting_delivery:"Aguardando entrega", conference:"Conferência", separation:"Separação",
  ready_to_schedule:"Pronta para agendar", scheduled:"Agendada", execution:"Em execução", installation:"Instalação",
  // materiais
  loaded:"Carregado", separated:"Separado", reserved:"Reservado", received:"Recebido", partial:"Parcial",
  returned:"Devolvido", used:"Usado", reused:"Reaproveitado", short:"Em falta",
  // estoque
  entry:"Entrada", exit:"Saída", adjustment_in:"Ajuste (entrada)", adjustment_out:"Ajuste (saída)", return:"Devolução",
  consume:"Consumo", reserve:"Reserva", release:"Liberação",
  // origem / categoria
  automatic:"Automática", manual:"Manual", other:"Outro", waste:"Desperdício", rework:"Retrabalho",
  damage:"Material danificado", planning_error:"Erro de planejamento", supplier_delay:"Atraso do fornecedor",
  emergency_purchase:"Compra emergencial", revenue:"Receita", expense:"Despesa", freight:"Frete", tax:"Imposto",
  survey:"Medição", structural:"Estrutural", environment:"Ambiente", before:"Antes", during:"Durante", after:"Depois",
  // perfis
  admin:"Administrador", manager:"Gestor", operator:"Operador",
};

export function label(code?: string|null) {
  if (!code) return "—";
  return LABELS[code] ?? (code.charAt(0).toUpperCase() + code.slice(1)).replace(/_/g, " ");
}

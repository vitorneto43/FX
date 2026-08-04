import type { ReactNode } from "react";

export const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function PageHeader({title, subtitle}: {title:string; subtitle?:string}) {
  return <header className="page-header"><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</header>;
}

export function Card({children, className=""}: {children:ReactNode; className?:string}) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function ErrorBox({message}: {message:string}) {
  return <div className="error">{message}</div>;
}

export function Empty({text}: {text:string}) {
  return <div className="empty">{text}</div>;
}

import { useEffect, useState } from "react";
import { api } from "../api";
import { Card, money, PageHeader ,label as tr} from "../components/Common";

type Dashboard = {
  products:number; stock_value:string; low_stock:number; active_works:number;
  purchases_month:string;
  recent_movements:Array<{created_at:string;type:string;quantity:string;product_name:string;unit:string}>;
};

export function DashboardPage() {
  const [data,setData] = useState<Dashboard|null>(null);
  useEffect(() => { api<Dashboard>("/dashboard").then(setData); }, []);
  if (!data) return <p>Carregando...</p>;
  return <>
    <PageHeader title="Painel" subtitle="Visão geral do FX." />
    <div className="metrics">
      <Card><span>Produtos</span><strong>{data.products}</strong></Card>
      <Card><span>Valor do estoque</span><strong>{money.format(Number(data.stock_value))}</strong></Card>
      <Card><span>Estoque baixo</span><strong>{data.low_stock}</strong></Card>
      <Card><span>Obras ativas</span><strong>{data.active_works}</strong></Card>
      <Card><span>Compras no mês</span><strong>{money.format(Number(data.purchases_month))}</strong></Card>
    </div>
    <Card>
      <h2>Movimentações recentes</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Quantidade</th></tr></thead>
        <tbody>{data.recent_movements.map((m,i)=><tr key={i}>
          <td>{new Date(m.created_at).toLocaleString("pt-BR")}</td><td>{m.product_name}</td>
          <td>{tr(m.type)}</td><td>{m.quantity} {m.unit}</td>
        </tr>)}</tbody>
      </table></div>
    </Card>
  </>;
}

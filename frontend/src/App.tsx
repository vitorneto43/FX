import { useState } from "react";
import { Layout,type Page } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { OperationalDashboardPage } from "./pages/OperationalDashboardPage";
import { OperationalWorksPage } from "./pages/OperationalWorksPage";
import { PlanningPage } from "./pages/PlanningPage";
import { PurchasesPage } from "./pages/PurchasesPage";
import { ReceivingSeparationPage } from "./pages/ReceivingSeparationPage";
import { ContactsPage } from "./pages/ContactsPage";
import { ProductsPage } from "./pages/ProductsPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { QualityPage } from "./pages/QualityPage";
import { UsersPage } from "./pages/UsersPage";
import type { User } from "./types";
import { OperationalPanelPage } from "./pages/OperationalPanelPage";
import { TechnicalProjectsPage } from "./pages/TechnicalProjectsPage";
import { ProjectEngineeringPage } from "./pages/ProjectEngineeringPage";
import { WorkCentralPage } from "./pages/WorkCentralPage";
import { TechnicalReportPage } from "./pages/TechnicalReportPage";
import { WorkStockPage } from "./pages/WorkStockPage";
import { WorkPurchasesPage } from "./pages/WorkPurchasesPage";
import { WorkSchedulePage } from "./pages/WorkSchedulePage";
import { OperationalIndicatorsPage } from "./pages/OperationalIndicatorsPage";
import { WorkFinancePage } from "./pages/WorkFinancePage";

function Placeholder({title}:{title:string}){return <div className="card"><h1>{title}</h1><p>Módulo preparado para a próxima etapa.</p></div>}

export default function App(){
  const[user,setUser]=useState<User|null>(()=>{const raw=localStorage.getItem("fx_user");return raw?JSON.parse(raw):null});
  const[page,setPage]=useState<Page>("dashboard");
  function onAuth(token:string,u:User){localStorage.setItem("fx_token",token);localStorage.setItem("fx_user",JSON.stringify(u));setUser(u)}
  function logout(){localStorage.removeItem("fx_token");localStorage.removeItem("fx_user");setUser(null)}
  if(!user)return <AuthPage onAuth={onAuth}/>;
  return <Layout user={user} page={page} setPage={setPage} logout={logout}>
    {page==="dashboard"&&<OperationalPanelPage/>}
    {page==="work_central"&&<WorkCentralPage/>}
    {page==="technical_report"&&<TechnicalReportPage/>}
    {page==="work_stock"&&<WorkStockPage/>}
    {page==="work_purchases"&&<WorkPurchasesPage/>}
    {page==="work_schedule"&&<WorkSchedulePage/>}
    {page==="operational_indicators"&&<OperationalIndicatorsPage/>}
    {page==="work_finance"&&<WorkFinancePage/>}
    {page==="works"&&<OperationalWorksPage/>}
    {page==="technical_projects"&&<TechnicalProjectsPage/>}
    {page==="project_engineering"&&<ProjectEngineeringPage/>}
    {page==="planning"&&<PlanningPage/>}
    {page==="purchases"&&<PurchasesPage/>}
    {page==="receiving"&&<ReceivingSeparationPage/>}
    {page==="clients"&&<ContactsPage kind="clients"/>}
    {page==="suppliers"&&<ContactsPage kind="suppliers"/>}
    {page==="products"&&<ProductsPage/>}
    {page==="documents"&&<DocumentsPage/>}
    {page==="quality"&&<QualityPage/>}
    {page==="reports"&&<Placeholder title="Relatórios"/>}
    {page==="settings"&&<Placeholder title="Configurações"/>}
    {page==="users"&&user.role==="admin"&&<UsersPage/>}
  </Layout>;
}

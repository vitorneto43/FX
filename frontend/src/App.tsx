import { useEffect, useState } from "react";
import { Layout, findItem, type Page } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { LandingPage } from "./pages/LandingPage";
import { HomePage } from "./pages/HomePage";
import { OperationalWorksPage } from "./pages/OperationalWorksPage";
import { PlanningPage } from "./pages/PlanningPage";
import { PurchasesPage } from "./pages/PurchasesPage";
import { ReceivingSeparationPage } from "./pages/ReceivingSeparationPage";
import { ContactsPage } from "./pages/ContactsPage";
import { ProductsPage } from "./pages/ProductsPage";
import { StockPage } from "./pages/StockPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { QualityPage } from "./pages/QualityPage";
import { UsersPage } from "./pages/UsersPage";
import { PlanPage } from "./pages/PlanPage";
import { PlatformPage } from "./pages/PlatformPage";
import { api } from "./api";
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

/** A tela atual fica no endereço (#/obras...), então atualizar a página ou usar o botão Voltar funciona. */
function pageFromHash(): Page {
  const p = window.location.hash.replace(/^#\/?/, "").split("?")[0] as Page;
  return findItem(p) ? p : "home";
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => { const raw = localStorage.getItem("fx_user"); return raw ? JSON.parse(raw) : null; });
  const [page, setPageState] = useState<Page>(pageFromHash);

  // Sem login: #/entrar e #/cadastro abrem o formulário; o resto é a página de apresentação
  const [entry, setEntry] = useState(() => window.location.hash.replace(/^#\/?/, "").split("?")[0]);

  useEffect(() => {
    const onHash = () => { setPageState(pageFromHash()); setEntry(window.location.hash.replace(/^#\/?/, "").split("?")[0]); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Busca de novo a vidraçaria e o plano, que podem ter mudado desde o último acesso
  const refreshUser = () => api<{ user: User }>("/auth/me").then(r => { localStorage.setItem("fx_user", JSON.stringify(r.user)); setUser(r.user); });
  useEffect(() => {
    const onLogout = () => { setUser(null); window.location.hash = "/entrar"; };
    window.addEventListener("fx-logout", onLogout);
    if (user) void refreshUser().catch(() => {});
    return () => window.removeEventListener("fx-logout", onLogout);
  }, [user?.id]);

  function setPage(p: Page) { if (p !== page) window.location.hash = `/${p}`; }
  function onAuth(token: string, u: User) { localStorage.setItem("fx_token", token); localStorage.setItem("fx_user", JSON.stringify(u)); if (["entrar", "cadastro"].includes(entry)) window.location.hash = "/home"; setUser(u); }
  function logout() { localStorage.removeItem("fx_token"); localStorage.removeItem("fx_user"); setUser(null); window.location.hash = ""; }

  if (!user) {
    // Endereço de uma tela interna sem login (link salvo, sessão vencida) vai para o login
    const wantsForm = entry === "entrar" || entry === "cadastro" || Boolean(findItem(entry as Page));
    return wantsForm ? <AuthPage key={entry} isNew={entry === "cadastro"} onAuth={onAuth} /> : <LandingPage />;
  }
  return <Layout user={user} page={page} setPage={setPage} logout={logout}>
    {page === "home" && <HomePage user={user} go={setPage} />}
    {page === "dashboard" && <OperationalPanelPage />}
    {page === "work_central" && <WorkCentralPage />}
    {page === "technical_report" && <TechnicalReportPage />}
    {page === "work_stock" && <WorkStockPage />}
    {page === "work_purchases" && <WorkPurchasesPage />}
    {page === "work_schedule" && <WorkSchedulePage />}
    {page === "operational_indicators" && <OperationalIndicatorsPage />}
    {page === "work_finance" && <WorkFinancePage />}
    {page === "works" && <OperationalWorksPage />}
    {page === "technical_projects" && <TechnicalProjectsPage />}
    {page === "project_engineering" && <ProjectEngineeringPage />}
    {page === "planning" && <PlanningPage />}
    {page === "purchases" && <PurchasesPage />}
    {page === "receiving" && <ReceivingSeparationPage />}
    {page === "clients" && <ContactsPage kind="clients" />}
    {page === "suppliers" && <ContactsPage kind="suppliers" />}
    {page === "products" && <ProductsPage />}
    {page === "stock" && <StockPage />}
    {page === "documents" && <DocumentsPage />}
    {page === "quality" && <QualityPage />}
    {page === "users" && (user.role === "admin" ? <UsersPage /> : <p>Somente administradores podem ver esta tela.</p>)}
    {page === "my_plan" && (user.role === "admin" ? <PlanPage onChange={refreshUser} /> : <p>Somente administradores podem ver esta tela.</p>)}
    {page === "platform" && (user.platform_admin ? <PlatformPage /> : <p>Você não tem acesso a esta tela.</p>)}
  </Layout>;
}

import { useState } from "react";
import { Layout, type Page } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ProductsPage } from "./pages/ProductsPage";
import { StockPage } from "./pages/StockPage";
import { ContactsPage } from "./pages/ContactsPage";
import { WorksPage } from "./pages/WorksPage";
import { PurchasesPage } from "./pages/PurchasesPage";
import { UsersPage } from "./pages/UsersPage";
import type { User } from "./types";

export default function App(){
  const [user,setUser]=useState<User|null>(()=>{const raw=localStorage.getItem("fx_user");return raw?JSON.parse(raw):null});
  const [page,setPage]=useState<Page>("dashboard");

  function onAuth(token:string,u:User){localStorage.setItem("fx_token",token);localStorage.setItem("fx_user",JSON.stringify(u));setUser(u);}
  function logout(){localStorage.removeItem("fx_token");localStorage.removeItem("fx_user");setUser(null);}

  if(!user)return <AuthPage onAuth={onAuth}/>;
  return <Layout user={user} page={page} setPage={setPage} logout={logout}>
    {page==="dashboard"&&<DashboardPage/>}
    {page==="products"&&<ProductsPage/>}
    {page==="stock"&&<StockPage/>}
    {page==="clients"&&<ContactsPage kind="clients"/>}
    {page==="suppliers"&&<ContactsPage kind="suppliers"/>}
    {page==="works"&&<WorksPage/>}
    {page==="purchases"&&<PurchasesPage/>}
    {page==="users"&&user.role==="admin"&&<UsersPage/>}
  </Layout>;
}

import React,{useEffect,useRef,useState} from "react";
import {QueryClient,QueryClientProvider,useQuery} from "@tanstack/react-query";
import {Toaster} from "sonner";
import OrdersBoard from "@/components/delivery/orders/OrdersBoard";
import PosPanel from "@/components/delivery/PosPanel";
import PosReportPanel from "@/components/delivery/PosReportPanel";
import CatalogWorkspace from "@/components/delivery/catalog/CatalogWorkspace";
import StoreSettings from "./store-settings.jsx";
import Team from "./team.jsx";
import OrderAlerts from "./order-alerts.jsx";
import {useTenantPermissions} from "@/components/delivery/users/useTenantPermissions.js";
import {signIn,signOut,onSessionEnded,checkSession,getFinance} from "./client.mjs";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
function Finance(){
 const r=useQuery({queryKey:["lab-finance"],queryFn:getFinance,refetchInterval:8000,retry:false});
 return <section><h2>Recebimentos confirmados</h2>{r.isError?<p role="alert">Não foi possível consultar os recebimentos.</p>:r.isLoading?<p>Carregando...</p>:<div><p>Total: {money.format(r.data.total)}</p><p>Vendas pagas: {r.data.count}</p><p>Ticket médio: {money.format(r.data.average)}</p><p>Somente vendas nativas e PDV. Despesas e conciliação externa ainda não migradas.</p></div>}</section>;
}
function Workspace({user}){
 const [tab,setTab]=useState("orders"),exitGuardRef=useRef(null);
 const {permissions,loading,error}=useTenantPermissions(user.organization_id,user);
 const owner=user.access_role==="owner",canPOS=permissions.can_operate_pos===true;
 const canOrders=user.can_read_orders||canPOS||permissions.can_operate_kitchen===true;
 const navigate=next=>{if(tab==="pos"&&exitGuardRef.current&&exitGuardRef.current()===false)return;setTab(next);};
 const selected=tab==="pos"&&canPOS?"pos":tab==="report"&&owner?"report":tab==="finance"&&owner?"finance":tab==="catalog"&&owner?"catalog":tab==="stock"&&owner?"stock":tab==="settings"&&owner?"settings":tab==="team"&&owner?"team":"orders";
 return <main style={{background:"#0b0f16",minHeight:"100vh",color:"#e2e8f0",padding:16}}>
 <header style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:12,marginBottom:16}}><div><strong style={{fontSize:22}}>Faturê</strong><div style={{fontSize:12}}>Laboratório independente · apenas dados fictícios</div></div><button type="button" onClick={()=>{if(selected==="pos"&&exitGuardRef.current&&exitGuardRef.current()===false)return;signOut().catch(()=>{});}} className="rounded-xl border border-white/15 px-4 py-2">Sair</button></header>
 {!loading&&!error&&canOrders&&<OrderAlerts key={user.organization_id+":"+user.id} user={user} onOpenOrders={()=>navigate("orders")}/>}
 <nav aria-label="Operação" className="mb-4 flex flex-wrap gap-2">
 {[[ "orders","Pedidos",canOrders],["pos","PDV",canPOS],["report","Relatório PDV",owner],["finance","Recebimentos",owner],["catalog","Catálogo",owner],["stock","Estoque",owner],["settings","Loja",owner],["team","Equipe",owner]].filter(x=>x[2]).map(([key,label])=><button key={key} type="button" onClick={()=>navigate(key)} aria-pressed={selected===key} className={"rounded-xl px-4 py-2 "+(selected===key?"bg-cyan-400 text-slate-950":"bg-[#151922] text-slate-200")}>{label}</button>)}
 </nav>
 {loading?<p>Carregando permissões...</p>:error?<p role="alert">Não foi possível validar as permissões.</p>:selected==="pos"?<PosPanel selectedOrganization={user.organization_id} currentUser={user} exitGuardRef={exitGuardRef}/>:selected==="report"?<PosReportPanel selectedOrganization={user.organization_id}/>:selected==="finance"?<Finance/>:selected==="settings"?<StoreSettings organizationId={user.organization_id}/>:selected==="team"?<Team organizationId={user.organization_id}/>:(selected==="catalog"||selected==="stock")?<CatalogWorkspace key={selected} selectedOrganization={user.organization_id} currentUser={user} workspace={selected==="stock"?"stock":"catalog"} onOpenStock={()=>navigate("stock")} standaloneCatalog/>:canOrders?<OrdersBoard organizationId={user.organization_id} currentUser={user} onOpenPos={()=>navigate("pos")}/>:<p>Seu perfil não tem acesso à operação.</p>}
 <Toaster richColors/>
 </main>;
}
export default function Operator(){
 const [user,setUser]=useState(null),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:true}}}));
 useEffect(()=>onSessionEnded(()=>{client.clear();setUser(null);setPassword("");setError("Sessão encerrada.");}),[client]);
 useEffect(()=>{if(!user)return;const t=setInterval(()=>checkSession().catch(()=>{}),5000);return()=>clearInterval(t);},[user]);
 async function login(e){e.preventDefault();if(busy)return;setBusy(true);setError("");try{client.clear();setUser(await signIn(email,password));setPassword("");}catch(e){setError(e.message);}finally{setBusy(false);}}
 if(user)return <QueryClientProvider client={client}><Workspace user={user}/></QueryClientProvider>;
 return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#0b0f16",color:"#e2e8f0",padding:16}}><form onSubmit={login} style={{width:"min(100%,380px)",background:"#151922",border:"1px solid #333b4c",padding:24,borderRadius:20,display:"grid",gap:16}}><h1 style={{fontSize:24,fontWeight:700}}>Faturê · Acesso ao laboratório</h1><p>Entre com uma conta fictícia de teste.</p><label>E-mail<input type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg bg-[#0c1018] p-3"/></label><label>Senha<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg bg-[#0c1018] p-3"/></label>{error&&<p role="alert">{error}</p>}<button type="submit" disabled={busy} className="rounded-xl bg-cyan-400 p-3 font-bold text-slate-950">{busy?"Entrando...":"Entrar"}</button></form></main>;
}


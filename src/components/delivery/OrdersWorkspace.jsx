import { useState } from "react";
import { ClipboardList, PlugZap } from "lucide-react";
import OrdersBoard from "@/components/delivery/orders/OrdersBoard";
import OnlineChannelControl from "@/components/delivery/store/OnlineChannelControl";

const tabs = [
  {id:"board",label:"Painel de pedidos",icon:ClipboardList},
  {id:"external",label:"InstaDelivery · histórico",icon:PlugZap},
];
export default function OrdersWorkspace({ selectedOrganization, currentUser, renderExternalOrders, onOpenPos, onExternalVisibleChange, externalLoading, externalError }) {
  const [tab,setTab] = useState("board");
  return <section className="space-y-3">
    <OnlineChannelControl organizationId={selectedOrganization} currentUser={currentUser} compact/>
    <div className="flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-white/[0.035] p-2" role="tablist" aria-label="Visualizações de pedidos">
      {tabs.map(({id,label,icon:Icon})=><button key={id} role="tab" aria-selected={tab===id} onClick={()=>{setTab(id);onExternalVisibleChange?.(id==="external");}} className={"inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition "+(tab===id?"bg-cyan-400/15 text-cyan-100 ring-1 ring-cyan-400/30":"text-slate-400 hover:bg-white/5 hover:text-white")}><Icon className="h-4 w-4"/>{label}</button>)}
    </div>
    {tab==="board"&&<OrdersBoard organizationId={selectedOrganization} currentUser={currentUser} onOpenPos={onOpenPos}/>}
    {tab==="external"&&<div className="space-y-3"><p className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs text-slate-400">Consulta e histórico dos pedidos recebidos do InstaDelivery. Esta integração permanece separada e não modifica os pedidos no fornecedor.</p>
      {externalLoading?<div role="status" className="rounded-xl border border-white/10 p-5 text-sm text-slate-300">Carregando histórico do InstaDelivery...</div>:
        externalError?<div role="alert" className="rounded-xl border border-amber-400/20 p-4 text-sm text-amber-200">Não foi possível carregar o histórico. Você pode voltar ao painel de pedidos e tentar novamente.</div>:
        renderExternalOrders()}
    </div>}
  </section>;
}
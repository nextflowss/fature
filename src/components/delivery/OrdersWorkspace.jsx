import { useState } from "react";
import { ChefHat, ClipboardList, PlugZap } from "lucide-react";
import KitchenPanel from "@/components/delivery/kitchen/KitchenPanel";
import NativeOrdersPanel from "@/components/delivery/NativeOrdersPanel";

const tabs = [
  { id: "production", label: "Em operação", icon: ChefHat },
  { id: "online", label: "Cardápio Next", icon: ClipboardList },
  { id: "external", label: "InstaDelivery", icon: PlugZap },
];

export default function OrdersWorkspace({ selectedOrganization, currentUser, renderExternalOrders }) {
  const [tab, setTab] = useState("production");
  return <section className="space-y-5">
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:p-4">
      <h2 className="text-base font-bold text-white">Central de pedidos</h2>
      <p className="mt-1 text-xs text-slate-400">Acompanhe o preparo, os pedidos do cardápio próprio e as vendas recebidas por integração.</p>
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Origens e operação dos pedidos">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${tab === id ? "border-cyan-400/30 bg-cyan-400/15 text-cyan-100" : "border-white/10 bg-white/[0.025] text-slate-400 hover:text-white"}`}><Icon className="h-4 w-4" />{label}</button>)}
      </div>
    </div>
    {tab === "production" && <KitchenPanel selectedOrganization={selectedOrganization} currentUser={currentUser} />}
    {tab === "online" && <NativeOrdersPanel selectedOrganization={selectedOrganization} />}
    {tab === "external" && <div className="space-y-3"><p className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-xs text-slate-400">Pedidos sincronizados do InstaDelivery. A configuração, o diagnóstico e as credenciais permanecem em Integrações.</p>{renderExternalOrders()}</div>}
  </section>;
}

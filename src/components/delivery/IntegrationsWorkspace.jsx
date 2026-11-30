import {useState} from "react";
import {MessageCircle, PlugZap, ShieldCheck, Sparkles} from "lucide-react";
import NexOpenAIStatus from "./nex/NexOpenAIStatus";
import NexWhatsAppPanel from "./nex/NexWhatsAppPanel";
import {useTenantPermissions} from "./users/useTenantPermissions.js";

/**
 * Integrações são independentes da personalidade do Nex.
 */
export default function IntegrationsWorkspace({organizationId,currentUser,agentActive=false}){
  const [activeTab,setActiveTab]=useState("whatsapp");
  const selectedTab=agentActive?activeTab:"whatsapp";
  const {permissions,loading}=useTenantPermissions(organizationId,currentUser);
  const mayManageWhatsApp=permissions.can_edit_store===true;
  // Roving focus: only available tabs participate; no hidden OpenAI access.
  const navigateTabs=event=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
    const tabs=/** @type {HTMLButtonElement[]} */ (Array.from(event.currentTarget.querySelectorAll('button[role="tab"]')));
    const index=tabs.indexOf(event.target.closest('button[role="tab"]'));
    if(index<0||!tabs.length)return;
    const next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(index+(event.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
    event.preventDefault();
    tabs[next].focus();tabs[next].click();
  };

  return <section className="nd-page min-w-0 space-y-3 sm:space-y-4">
    <div className="flex min-w-0 items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:gap-3 sm:rounded-2xl sm:p-4">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-300 sm:h-10 sm:w-10"><PlugZap className="h-5 w-5"/></div>
      <div className="min-w-0">
        <h2 className="text-sm font-bold text-white sm:text-base">Integrações da empresa</h2>
        <p className="mt-0.5 text-xs leading-5 text-slate-400">WhatsApp gratuito para avisos de pedidos. O agente de vendas e a OpenAI exigem contratação separada.</p>
      </div>
    </div>

    <nav aria-label="Serviços integrados" className="nd-tabs" role="tablist" aria-orientation="horizontal" onKeyDown={navigateTabs}>
      <button type="button" role="tab" id="integration-tab-whatsapp" aria-selected={selectedTab==="whatsapp"} tabIndex={selectedTab==="whatsapp"?0:-1}
        aria-controls="integration-panel-whatsapp" onClick={()=>setActiveTab("whatsapp")}
        className={"nd-tab "+(selectedTab==="whatsapp"?"nd-tab--active":"")}>
        <MessageCircle className="h-4 w-4 shrink-0"/>WhatsApp
      </button>
      {agentActive&&<button type="button" role="tab" id="integration-tab-openai" aria-selected={selectedTab==="openai"} tabIndex={selectedTab==="openai"?0:-1}
        aria-controls="integration-panel-openai" onClick={()=>setActiveTab("openai")}
        className={"nd-tab "+(selectedTab==="openai"?"nd-tab--active":"")}>
        <Sparkles className="h-4 w-4 shrink-0"/>OpenAI
      </button>}
    </nav>

    {selectedTab==="openai"?<div role="tabpanel" id="integration-panel-openai" aria-labelledby="integration-tab-openai" className="mx-auto max-w-3xl">
        {loading?<p role="status" className="p-4 text-xs text-slate-400">Verificando acesso...</p>:
          mayManageWhatsApp?<NexOpenAIStatus organizationId={organizationId}/>:
          <p className="rounded-xl border border-amber-400/20 p-4 text-sm text-amber-200">Somente o responsável da empresa pode configurar o Nex IA.</p>}
      </div>:
      <div role="tabpanel" id="integration-panel-whatsapp" aria-labelledby="integration-tab-whatsapp" className="min-w-0">
        {loading?<p role="status" className="rounded-xl border border-white/10 p-4 text-sm text-slate-400">Verificando o acesso da empresa...</p>:
          mayManageWhatsApp?<NexWhatsAppPanel key={organizationId} organizationId={organizationId} agentActive={agentActive}/>:
          <p className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0"/>Somente o proprietário da empresa ou administrador pode conectar, consultar e desconectar números WhatsApp.
          </p>}
      </div>}
  </section>;
}

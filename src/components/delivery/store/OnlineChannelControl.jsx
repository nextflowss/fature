import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { CalendarClock, ChevronDown, CirclePause, Clock3, Copy, ExternalLink, RotateCcw, ShieldAlert, Truck, UtensilsCrossed, X } from "lucide-react";
import { effectiveChannels } from "./availabilityModel.mjs";

const asArray=value=>Array.isArray(value)?value:(value?.items||[]);
const compactBtn="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#141821] px-3 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-40";
const errorText=e=>e?.response?.data?.error||e?.message||"Não foi possível atualizar o funcionamento.";
function AvailabilityPill({ label,open }) {
  return <span className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold "+(open?"border-emerald-400/20 bg-emerald-400/10 text-emerald-200":"border-rose-400/20 bg-rose-400/10 text-rose-200")}>
    <span className={"h-1.5 w-1.5 rounded-full "+(open?"bg-emerald-300":"bg-rose-300")}/>{label} {open?"aberto":"fechado"}
  </span>;
}
export default function OnlineChannelControl({organizationId,currentUser,compact=false}) {
  const cache=useQueryClient();
  const [menu,setMenu]=useState(false);
  const [scheduleOpen,setScheduleOpen]=useState(false);
  const [externalOpen,setExternalOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [scheduledAt,setScheduledAt]=useState("");
  const [scheduledMode,setScheduledMode]=useState("delivery");
  const [reason,setReason]=useState("");
  const membership=useQuery({
    queryKey:["availability-owner",organizationId,currentUser?.email],
    enabled:Boolean(organizationId&&currentUser?.email&&currentUser?.role!=="admin"),
    queryFn:async()=>asArray(await base44.entities.TenantMembership.filter({
      organization_id:organizationId,user_email:currentUser.email.toLowerCase(),access_role:"owner",active:true,
    },{limit:2})),
    staleTime:120000,
  });
  const canEdit=currentUser?.role==="admin"||Boolean(membership.data?.length);
  const query=useQuery({
    queryKey:["store-profile",organizationId],enabled:!!organizationId,
    queryFn:async()=>asArray(await base44.entities.StoreProfile.filter({organization_id:organizationId},{limit:2}))[0]||null,
    staleTime:6000,refetchInterval:20000,
  });
  const profile=query.data;
  const state=effectiveChannels(profile);
  const slug=String(profile?.public_slug||profile?.slug||"").trim();
  const links=useMemo(()=>{
    // The public published app origin is stable even when the admin is using
    // a temporary Base44 preview domain.
    const base=(import.meta.env.VITE_PUBLIC_STORE_ORIGIN||"https://nextdeliverycontrol.base44.app").replace(/\/$/,"");
    return {delivery:slug?base+"/"+slug:"",table:slug?base+"/"+slug+"/mesa":""};
  },[slug]);
  const copy=async url=>{
    if(!url)return;
    try{await navigator.clipboard.writeText(url);toast.success("Link copiado.");}
    catch{window.prompt("Copie o link:",url);}
  };
  const execute=async(action,extra={})=>{
    if(!canEdit||busy||!profile)return false;
    if(action==="close_all"&&!window.confirm("Fechar todo o cardápio online? Delivery, retirada e pedidos por mesa deixarão de receber novos pedidos. O PDV seguirá funcionando."))return false;
    if(action==="close_delivery"&&!window.confirm("Fechar apenas delivery online? Retirada e mesa continuarão disponíveis."))return false;
    setBusy(true);
    try{
      const res=await base44.functions.invoke("manageStoreAvailability",{
        organization_id:organizationId,
        expected_updated_date:profile.updated_date,
        action,...extra,
      });
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Operação não confirmada.");
      await Promise.all([
        cache.invalidateQueries({queryKey:["store-profile",organizationId]}),
        cache.invalidateQueries({queryKey:["order-board-store",organizationId]}),
        cache.invalidateQueries({queryKey:["pos-store",organizationId]}),
      ]);
      toast.success(({close_delivery:"Delivery online fechado.",close_all:"Cardápio online fechado.",reopen:"Canais online reabertos.",schedule:"Fechamento agendado.",cancel_schedule:"Agendamento cancelado."})[action]||"Atualizado.");
      setMenu(false);setScheduleOpen(false);setReason("");
      return true;
    }catch(e){toast.error(errorText(e));return false;}
    finally{setBusy(false);}
  };
  const schedule=()=>{
    const parsed=Date.parse(scheduledAt);
    if(!Number.isFinite(parsed)||parsed<=Date.now()+30000){toast.error("Escolha uma data e hora futuras.");return;}
    execute("schedule",{scheduled_closure_at:new Date(parsed).toISOString(),scheduled_closure_mode:scheduledMode,reason});
  };
  const isClosed=state.mode!=="open" || profile?.is_open===false;
  return <section id="funcionamento-cardapio" className={"rounded-2xl border border-white/10 bg-[#151922] "+(compact?"p-3 sm:p-4":"p-4 sm:p-5")}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white"><CirclePause className="h-4 w-4 text-cyan-300"/>Funcionamento do cardápio online</h3>
        <p className="mt-1 text-[11px] leading-5 text-slate-400">Fechamento apenas dos canais próprios. PDV e pedidos já recebidos permanecem funcionando.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {query.isLoading?<span className="text-xs text-slate-500">Conferindo funcionamento...</span>:<>
            <AvailabilityPill label="Delivery" open={state.delivery}/>
            <AvailabilityPill label="Retirada" open={state.pickup}/>
            <AvailabilityPill label="Mesa" open={state.table}/>
          </>}
        </div>
      </div>
      {canEdit&&<div className="relative">
        <button aria-haspopup="menu" aria-expanded={menu} onClick={()=>setMenu(v=>!v)} disabled={busy||query.isLoading||!profile} className={compactBtn+" font-bold"}>
          {state.mode==="open"?"Fechar":"Gerenciar"} <ChevronDown className="h-3.5 w-3.5"/>
        </button>
        {menu&&<div role="menu" className="absolute right-0 top-12 z-50 w-[min(340px,80vw)] rounded-xl border border-white/15 bg-[#202631] p-1.5 shadow-2xl">
          <button role="menuitem" onClick={()=>execute("close_delivery")} className="block w-full rounded-lg px-3 py-2.5 text-left text-xs text-slate-200 hover:bg-white/10">
            <strong className="block text-white">Fechar delivery</strong><span className="mt-1 block text-[11px] text-slate-400">Retirada e mesas continuam recebendo pedidos.</span>
          </button>
          <button role="menuitem" onClick={()=>execute("close_all")} className="block w-full rounded-lg px-3 py-2.5 text-left text-xs text-rose-200 hover:bg-rose-400/10">
            <strong className="block">Fechar tudo online</strong><span className="mt-1 block text-[11px] text-slate-400">Bloqueia novos pedidos próprios dos três canais.</span>
          </button>
          <button role="menuitem" onClick={()=>{setMenu(false);setScheduleOpen(true);}} className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-xs text-slate-200 hover:bg-white/10"><CalendarClock className="h-4 w-4"/>Agendar fechamento</button>
          <button role="menuitem" onClick={()=>{setMenu(false);setExternalOpen(true);}} className="block w-full rounded-lg px-3 py-2.5 text-left text-xs text-slate-200 hover:bg-white/10">
            <strong className="block">Fechar InstaDelivery + iFood</strong><span className="mt-1 block text-[11px] text-amber-300">Exige acesso às plataformas externas</span>
          </button>
          <div className="my-1 border-t border-white/10"/>
          <button role="menuitem" onClick={()=>execute("reopen")} className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-xs font-semibold text-emerald-200 hover:bg-emerald-400/10"><RotateCcw className="h-4 w-4"/>Reabrir canais próprios</button>
        </div>}
      </div>}
    </div>
    {query.isError&&<p role="alert" className="mt-2 text-xs text-rose-300">Não foi possível conferir o funcionamento atual. Atualize a página.</p>}
    {!query.isLoading&&!profile&&<p className="mt-3 text-xs text-amber-200">Configure os dados da loja para gerar os links.</p>}
    {profile?.is_open===false&&<p className="mt-3 text-xs text-amber-200">O controle geral “Loja aberta” está desligado nas Configurações. Todos os canais online estão fechados até a reabertura.</p>}
    {state.scheduled&&<div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-2.5 text-[11px] text-amber-100"><Clock3 className="h-3.5 w-3.5"/>{state.scheduledActive?"Fechamento agendado já em vigor desde":"Fechamento programado para"} {new Date(state.scheduledAt).toLocaleString("pt-BR")} · {state.scheduledMode==="delivery"?"Delivery":"Tudo online"}{canEdit&&<button disabled={busy} onClick={()=>execute("cancel_schedule")} className="ml-auto rounded-lg border border-amber-400/20 px-2 py-1 font-bold">Cancelar agendamento</button>}</div>}
    <div className="mt-4 grid gap-2 sm:grid-cols-2">
      {[{key:"delivery",title:"Delivery e retirada",note:"O cliente escolhe entrega ou retirada",icon:Truck},{key:"table",title:"Pedido autônomo na mesa",note:"Link para divulgar por QR Code na mesa",icon:UtensilsCrossed}].map(entry=><div key={entry.key} className="min-w-0 rounded-xl border border-white/10 bg-[#0c1017] p-3">
        <div className="flex items-start gap-2"><entry.icon className="mt-0.5 h-4 w-4 text-cyan-300"/><div><p className="text-xs font-semibold text-white">{entry.title}</p><p className="mt-1 text-[11px] text-slate-500">{entry.note}</p></div></div>
        <p className="mt-3 break-all rounded-lg bg-black/30 px-2 py-2 text-[11px] text-slate-300">{links[entry.key]||"Cadastre o link da loja."}</p>
        <div className="mt-2 flex gap-2"><button disabled={!links[entry.key]} onClick={()=>copy(links[entry.key])} className={compactBtn+" flex-1"}><Copy className="h-3.5 w-3.5"/>Copiar</button><button disabled={!links[entry.key]} onClick={()=>window.open(links[entry.key],"_blank","noopener,noreferrer")} className={compactBtn+" flex-1"}><ExternalLink className="h-3.5 w-3.5"/>Abrir</button></div>
      </div>)}
    </div>
    {isClosed&&<p className="mt-3 text-[11px] text-slate-500">Ao reabrir, cada canal volta a respeitar as permissões configuradas para a loja.</p>}
    {scheduleOpen&&<div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setScheduleOpen(false);}}>
      <div role="dialog" aria-modal="true" aria-label="Agendar fechamento" className="w-full max-w-md rounded-2xl border border-white/15 bg-[#171d28] p-5 shadow-2xl">
        <div className="flex items-center justify-between"><h3 className="text-base font-bold text-white">Agendar fechamento</h3><button aria-label="Fechar" onClick={()=>setScheduleOpen(false)} className="p-2 text-slate-400"><X className="h-4 w-4"/></button></div>
        <p className="mt-1 text-xs leading-5 text-slate-400">O bloqueio começa automaticamente na data escolhida, mesmo sem o painel estar aberto. Para retomar, use Reabrir.</p>
        <label className="mt-4 block text-xs text-slate-300">Data e hora<input type="datetime-local" value={scheduledAt} onChange={e=>setScheduledAt(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1018] p-3 text-sm text-white [color-scheme:dark]"/></label>
        <label className="mt-3 block text-xs text-slate-300">O que fechar?<select value={scheduledMode} onChange={e=>setScheduledMode(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1018] p-3 text-sm text-white"><option value="delivery">Somente delivery (retirada e mesa continuam)</option><option value="all">Tudo online (delivery, retirada e mesa)</option></select></label>
        <label className="mt-3 block text-xs text-slate-300">Motivo (opcional)<input maxLength={180} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ex.: Fim do expediente" className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1018] p-3 text-sm text-white"/></label>
        <button disabled={busy||!scheduledAt} onClick={schedule} className="mt-5 min-h-11 w-full rounded-xl bg-cyan-300 text-sm font-bold text-slate-950 disabled:opacity-40">{busy?"Salvando...":"Confirmar agendamento"}</button>
      </div>
    </div>}
    {externalOpen&&<div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3" onMouseDown={e=>{if(e.target===e.currentTarget)setExternalOpen(false);}}>
      <div role="dialog" aria-modal="true" aria-label="Fechamento das integrações" className="w-full max-w-md rounded-2xl border border-amber-400/20 bg-[#171d28] p-5">
        <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-sm font-bold text-white"><ShieldAlert className="h-4 w-4 text-amber-300"/>InstaDelivery e iFood</h3><button aria-label="Fechar" onClick={()=>setExternalOpen(false)} className="p-2 text-slate-400"><X className="h-4 w-4"/></button></div>
        <p className="mt-3 text-xs leading-5 text-slate-300">Esta integração recebe pedidos, mas ainda não tem autorização para enviar comandos de fechamento para InstaDelivery ou iFood. Fechar apenas o Next Delivery não impede que as plataformas externas continuem vendendo.</p>
        <p className="mt-3 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-xs text-amber-200">Para realmente suspender novos pedidos externos, feche cada loja no painel do InstaDelivery e no Portal do Parceiro iFood.</p>
        <button onClick={()=>setExternalOpen(false)} className="mt-4 min-h-10 w-full rounded-xl border border-white/15 text-xs font-semibold text-white">Entendi</button>
      </div>
    </div>}
  </section>;
}

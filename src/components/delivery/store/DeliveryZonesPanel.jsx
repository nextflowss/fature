import {useMemo,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {Check,Clock3,MapPin,Plus,RefreshCcw,Search,Truck,X} from "lucide-react";
import {useTenantPermissions} from "../users/useTenantPermissions.js";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const input="mt-1 min-h-10 w-full rounded-xl border border-white/10 bg-black px-3 text-sm text-white outline-none focus:border-cyan-300/40";
const blank=()=>({name:"",city:"",fee:"0",estimated_minutes:"30",sort_order:"0"});
export default function DeliveryZonesPanel({organizationId,currentUser,profile}){
  const cache=useQueryClient();
  const {permissions}=useTenantPermissions(organizationId,currentUser);
  const canEdit=permissions.can_edit_store===true;
  const [search,setSearch]=useState("");
  const [showInactive,setShowInactive]=useState(false);
  const [modal,setModal]=useState(null);
  const [saving,setSaving]=useState(false);
  const query=useQuery({
    queryKey:["delivery-zones",organizationId,currentUser?.email],
    enabled:Boolean(organizationId&&canEdit),
    queryFn:async()=>{
      const res=await base44.functions.invoke("manageDeliveryZones",{action:"list",organization_id:organizationId});
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível consultar as regiões.");
      return res.data.zones||[];
    },
    staleTime:10000,refetchOnWindowFocus:true,
  });
  const filtered=useMemo(()=>(query.data||[]).filter(zone=>
    (showInactive||zone.active)&&(!search||((zone.name||"")+" "+(zone.city||"")).toLowerCase().includes(search.toLowerCase()))
  ),[query.data,search,showInactive]);
  const edit=zone=>setModal({id:zone.id,expected_updated_date:zone.updated_date,active:zone.active,
    values:{name:zone.name,city:zone.city||"",fee:String(zone.fee),estimated_minutes:String(zone.estimated_minutes||30),sort_order:String(zone.sort_order||0)}});
  const change=(key,value)=>setModal(old=>({...old,values:{...old.values,[key]:value}}));
  const perform=async(action,extra,success,close=true)=>{
    if(saving)return;
    setSaving(true);
    try{
      const res=await base44.functions.invoke("manageDeliveryZones",{action,organization_id:organizationId,...extra});
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Operação não confirmada.");
      await Promise.all([
        cache.invalidateQueries({queryKey:["delivery-zones",organizationId]}),
        cache.invalidateQueries({queryKey:["store-profile",organizationId]})
      ]);
      if(close)setModal(null);
      toast.success(success);
    }catch(e){toast.error(e?.response?.data?.error||e?.message||"Não foi possível salvar.");}
    finally{setSaving(false);}
  };
  const submit=()=>{
    if(!modal)return;
    const v=modal.values;
    const amount=Number(String(v.fee).replace(",","."));
    const minutes=Number(v.estimated_minutes),order=Number(v.sort_order);
    if(!v.name.trim()||v.name.length>100||!Number.isFinite(amount)||amount<0||amount>1000||!Number.isSafeInteger(minutes)||minutes<0||minutes>240||
      !Number.isSafeInteger(order)||Math.abs(order)>10000){toast.error("Confira o bairro, a taxa, o tempo e a ordem.");return;}
    perform(modal.id?"update":"create",{...v,fee:amount,estimated_minutes:minutes,sort_order:order,
      ...(modal.id?{id:modal.id,expected_updated_date:modal.expected_updated_date}:{}),active:modal.active},
      modal.id?"Região atualizada.":"Região cadastrada.");
  };
  const toggle=zone=>{
    if(!window.confirm((zone.active?"Pausar":"Reativar")+" entregas para "+zone.name+"?"))return;
    perform("toggle",{id:zone.id,expected_updated_date:zone.updated_date,active:!zone.active},
      zone.active?"Bairro pausado.":"Bairro reativado.",false);
  };
  const mode=profile?.delivery_fee_mode==="zone"?"zone":"fixed";
  const hasActiveZones=(query.data||[]).some(zone=>zone.active);
  const changeMode=next=>{
    if(next===mode||saving||!canEdit)return;
    if(next==="zone"&&!hasActiveZones){toast.error("Cadastre e ative pelo menos um bairro primeiro.");return;}
    if(!window.confirm(next==="zone"?"Utilizar taxas por bairro nos próximos pedidos?":"Usar a taxa fixa nos próximos pedidos, preservando os bairros cadastrados?"))return;
    perform("set_mode",{mode:next,expected_updated_date:profile?.updated_date},next==="zone"?"Taxa por bairro ativada.":"Taxa fixa ativada.",false);
  };
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="flex items-center gap-2 text-base font-bold text-white"><Truck className="h-5 w-5 text-cyan-300"/>Taxas de entrega</h2>
        <p className="mt-1 text-xs leading-5 text-slate-400">Defina o preço e o tempo para cada bairro ou condomínio. Regiões pausadas não aceitam novos pedidos.</p></div>
      {canEdit&&<button onClick={()=>setModal({id:null,values:blank(),active:true})} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950"><Plus className="h-4 w-4"/>Adicionar bairro</button>}
    </header>
    <div className="space-y-3 rounded-xl border border-white/10 bg-[#0e141e] p-3">
      <p className="text-xs font-semibold text-slate-200">Como calcular a entrega?</p>
      <div className="grid grid-cols-2 gap-2">
        {[["fixed","Taxa fixa"],["zone","Por bairro"]].map(([key,label])=><button key={key} type="button" aria-pressed={mode===key}
          disabled={!canEdit||saving||(key==="zone"&&!hasActiveZones)} onClick={()=>changeMode(key)}
          className={"min-h-11 rounded-xl border px-2 text-xs font-semibold disabled:opacity-40 "+(mode===key?"border-cyan-300 bg-cyan-300/15 text-cyan-200":"border-white/10 text-slate-300")}>{label}</button>)}
      </div>
      <p className="text-[11px] leading-5 text-slate-400"><MapPin className="mr-1 inline h-3.5 w-3.5 text-cyan-300"/>
        {mode==="fixed"?"Todos os pedidos de entrega usam a taxa padrão de "+money.format(Number(profile?.delivery_fee_default||0))+". Altere este valor na aba Gerais.":"O cliente escolhe um bairro atendido e a taxa é cobrada conforme o cadastro abaixo."}
      </p>
      {mode==="fixed"&&Boolean(query.data?.length)&&<p className="text-[11px] text-slate-500">Os bairros continuam guardados para quando você ativar Por bairro.</p>}
      {!hasActiveZones&&<p className="text-[11px] text-amber-200">Cadastre e ative uma região antes de selecionar o modo Por bairro.</p>}
    </div>
    {!canEdit&&<p className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">Somente o proprietário ou administrador pode alterar regiões e taxas.</p>}
    {canEdit&&<div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-[170px] flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar bairro ou condomínio" className={input+" mt-0 pl-10"}/></label>
      <label className="flex items-center gap-1.5 text-xs text-slate-300"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)} className="accent-cyan-300"/>Exibir pausados</label>
      <button disabled={query.isFetching} onClick={()=>query.refetch()} aria-label="Atualizar regiões" className="rounded-xl border border-white/10 p-3 text-slate-300 disabled:opacity-40"><RefreshCcw className="h-4 w-4"/></button>
    </div>}
    {query.isError&&<p role="alert" className="rounded-xl bg-rose-400/10 p-3 text-xs text-rose-200">{query.error?.message||"Erro ao consultar regiões."}</p>}
    {query.isLoading&&<p className="p-5 text-center text-xs text-slate-400">Consultando regiões...</p>}
    {canEdit&&!query.isLoading&&!query.isError&&!filtered.length&&<p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">Nenhuma região nesta seleção. Clique em “Adicionar bairro” para começar.</p>}
    <div className="grid gap-2 md:grid-cols-2">
      {filtered.map(zone=><article key={zone.id} className="rounded-xl border border-white/10 bg-[#0e141e] p-3">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-sm font-bold text-white">{zone.name}</h3><p className="mt-1 text-xs text-slate-500">{zone.city||"Cidade da loja"}</p></div>
          <span className={"shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold "+(zone.active?"bg-emerald-400/10 text-emerald-300":"bg-rose-400/10 text-rose-300")}>{zone.active?"Ativo":"Pausado"}</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-sm"><strong className="text-cyan-200">{money.format(Number(zone.fee||0))}</strong><span className="inline-flex items-center gap-1 text-xs text-slate-400"><Clock3 className="h-3.5 w-3.5"/>{zone.estimated_minutes} min</span></div>
        <div className="mt-3 flex gap-2"><button onClick={()=>edit(zone)} disabled={saving} className="min-h-9 flex-1 rounded-lg border border-white/10 px-3 text-xs font-semibold text-slate-200 disabled:opacity-40">Editar</button><button onClick={()=>toggle(zone)} disabled={saving} className={"min-h-9 flex-1 rounded-lg border px-3 text-xs font-semibold disabled:opacity-40 "+(zone.active?"border-rose-400/20 text-rose-300":"border-emerald-400/20 text-emerald-300")}>{zone.active?"Pausar":"Reativar"}</button></div>
      </article>)}
    </div>
    <p className="text-[11px] leading-5 text-slate-500">A taxa é definida e conferida no servidor na confirmação do pedido. Alterar ou pausar uma região não modifica pedidos anteriores.</p>
    {modal&&<div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 p-2 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setModal(null);}}>
      <div role="dialog" aria-modal="true" aria-label={modal.id?"Editar taxa de entrega":"Nova taxa de entrega"} className="w-full max-w-md rounded-2xl border border-white/15 bg-[#151a24] p-4 shadow-2xl">
        <div className="flex items-center justify-between"><h3 className="text-base font-bold text-white">{modal.id?"Editar região":"Nova região de entrega"}</h3><button aria-label="Fechar" disabled={saving} onClick={()=>setModal(null)} className="p-2 text-slate-300"><X className="h-5 w-5"/></button></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2 text-xs text-slate-300">Bairro ou condomínio *<input autoFocus maxLength={100} value={modal.values.name} onChange={e=>change("name",e.target.value)} placeholder="Ex.: Centro" className={input}/></label>
          <label className="sm:col-span-2 text-xs text-slate-300">Cidade (opcional)<input maxLength={100} value={modal.values.city} onChange={e=>change("city",e.target.value)} placeholder={profile?.address_city||"Ex.: Vargem Grande"} className={input}/></label>
          <label className="text-xs text-slate-300">Taxa (R$) *<input inputMode="decimal" value={modal.values.fee} onChange={e=>change("fee",e.target.value)} placeholder="0,00" className={input}/></label>
          <label className="text-xs text-slate-300">Prazo estimado (min)<input inputMode="numeric" type="number" min="0" max="240" value={modal.values.estimated_minutes} onChange={e=>change("estimated_minutes",e.target.value)} className={input}/></label>
          <label className="sm:col-span-2 text-xs text-slate-300">Ordem de exibição<input type="number" step="1" value={modal.values.sort_order} onChange={e=>change("sort_order",e.target.value)} className={input}/></label>
        </div>
        <div className="mt-5 flex justify-end gap-2"><button disabled={saving} onClick={()=>setModal(null)} className="min-h-10 rounded-xl border border-white/10 px-4 text-xs text-slate-300">Cancelar</button><button disabled={saving||!modal.values.name.trim()} onClick={submit} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"><Check className="h-4 w-4"/>{saving?"Salvando...":"Salvar região"}</button></div>
      </div>
    </div>}
  </section>;
}

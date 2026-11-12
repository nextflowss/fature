import {useEffect,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {toast} from "sonner";
import {base44} from "@/api/base44Client";
import {Check,Settings2,ShieldCheck} from "lucide-react";
import {useTenantPermissions} from "../users/useTenantPermissions.js";

const controls=/** @type {Array<[string,string,string,boolean]>} */ ([
  ["show_whatsapp_button","Exibir contato por WhatsApp","Mostra o botão de conversa no cardápio público.",true],
  ["show_order_notes","Permitir observações nos pedidos","Cliente pode informar observações na finalização e na personalização.",true],
  ["show_delivery_fee_on_menu","Mostrar taxa de entrega no cardápio","Exibe taxa padrão ou aviso de valores por bairro; o valor continua sendo cobrado mesmo oculto.",true],
  ["require_delivery_minimum","Exigir pedido mínimo no delivery","O pedido mínimo configurado será validado antes de enviar o pedido.",true],
  ["auto_accept_online_orders","Aceitar pedidos online automaticamente","Pedido novo entra diretamente Em preparo, sem aprovação manual.",false],
  ["show_whatsapp_after_order","Mostrar WhatsApp após finalizar","Exibe o botão para falar com a loja no comprovante do pedido.",true],
  ["require_table_phone","Exigir telefone no pedido da mesa","Sem telefone informado, o cliente não poderá confirmar a comanda.",false],
]);
export default function GeneralSettingsFlagsPanel({organizationId,currentUser,profile}){
  const cache=useQueryClient();
  const {permissions}=useTenantPermissions(organizationId,currentUser);
  const [flags,setFlags]=useState(null);
  const [saving,setSaving]=useState(false);
  useEffect(()=>{setFlags(profile?.id?Object.fromEntries(controls.map(([key,,,fallback])=>[key,profile[key]??fallback])):null);},[profile?.id,profile?.updated_date]);
  if(!profile?.id)return <p className="rounded-xl border border-amber-400/20 p-4 text-xs text-amber-200">Salve os dados da loja antes de definir as regras.</p>;
  if(!flags)return <p className="p-4 text-xs text-slate-400">Carregando configurações...</p>;
  const canEdit=permissions.can_edit_store===true;
  const save=async()=>{
    if(!canEdit||saving)return;
    setSaving(true);
    try{
      const res=await base44.functions.invoke("manageGeneralSettings",{organization_id:organizationId,expected_updated_date:profile.updated_date,flags});
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Alteração não confirmada.");
      await cache.invalidateQueries({queryKey:["store-profile",organizationId]});
      toast.success("Regras gerais atualizadas.");
    }catch(e){toast.error(e?.response?.data?.error||e?.message||"Falha ao salvar.");}
    finally{setSaving(false);}
  };
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="flex items-center gap-2 text-sm font-bold text-white"><Settings2 className="h-4 w-4 text-cyan-300"/>Regras de funcionamento</h2><p className="mt-1 text-xs text-slate-400">Marcado = ativado. Desmarcado = desativado, depois de salvar.</p></div>
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-2 py-1 text-[11px] text-emerald-200"><ShieldCheck className="h-3.5 w-3.5"/>Validado no servidor</span>
    </header>
    <div className="grid gap-2 md:grid-cols-2">
      {controls.map(([key,label,description])=><label key={key} className="flex min-h-[80px] cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-[#0e131c] p-3 transition hover:border-white/20">
        <input type="checkbox" aria-label={label} disabled={!canEdit||saving} checked={flags[key]===true} onChange={e=>setFlags(old=>({...old,[key]:e.target.checked}))} className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-cyan-300 disabled:opacity-40"/>
        <div className="flex-1"><strong className="block text-xs text-white">{label}</strong><p className="mt-1 text-[11px] leading-5 text-slate-400">{description}</p></div>
      </label>)}
    </div>
    <p className="text-[11px] leading-5 text-slate-500">Regras deste grupo se aplicam somente ao cardápio Next Delivery. Não alteram configurações de InstaDelivery e iFood.</p>
    <button onClick={save} disabled={!canEdit||saving} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"><Check className="h-4 w-4"/>{saving?"Salvando...":"Salvar regras"}</button>
    {!canEdit&&<p className="text-xs text-amber-300">Somente o proprietário ou administrador pode editar estas opções.</p>}
  </section>;
}

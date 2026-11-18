import {useEffect,useRef,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {
  Bot,Brain,Check,ChevronRight,Edit3,MessageCircle,
  RotateCcw,Save,Send,ShieldCheck,Sparkles,Trash2,X
} from "lucide-react";
import {NEX_DEFAULTS,NEX_TONE_LABELS,nexGreeting,nexName} from "./nexModel.mjs";
import NexOpenAIStatus from "./NexOpenAIStatus";
import NexCommercePreview from "./NexCommercePreview";
import {useTenantPermissions} from "../users/useTenantPermissions.js";

const input="mt-1 w-full min-w-0 rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/50 disabled:opacity-50";
const errorMessage=e=>e?.response?.data?.error||e?.message||"Não foi possível concluir esta operação.";
const toneOptions=[
 {value:"natural",title:"Natural e amigável",description:"Gentil, próximo e claro"},
 {value:"professional",title:"Profissional e objetivo",description:"Direto, educado e organizado"},
 {value:"casual",title:"Descontraído",description:"Leve e simpático, sem exageros"}
];
function ProfileEditor({initial,storeName,onSave,saving,onCancel=()=>{},firstTime}){
 const [form,setForm]=useState(()=>{
   const p=initial||NEX_DEFAULTS;return {display_name:p.display_name||"Lia",tone:p.tone||"natural",
     use_emojis:p.use_emojis!==false,short_replies:p.short_replies!==false,
     greeting:p.greeting||"",whatsapp_phone:p.whatsapp_phone||""};
 });
 const greeting=nexGreeting(form,storeName);
 const valid=nexName(form.display_name)!=="";
 return <section className="nd-page space-y-3 rounded-xl border border-white/10 bg-[#151923] p-3 sm:space-y-5 sm:rounded-2xl sm:p-5">
   <header className="flex items-start gap-3">
     <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-300"><Bot className="h-6 w-6"/></div>
     <div><h2 className="text-base font-bold text-white">{firstTime?"Vamos criar seu atendente":"Identidade e personalidade"}</h2>
       <p className="mt-1 text-xs leading-5 text-slate-400">Ele terá uma maneira própria de conversar, mas sempre poderá esclarecer que é um assistente virtual.</p></div>
   </header>
   <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(230px,.8fr)] lg:gap-4">
     <div className="min-w-0 space-y-4">
       <label className="block text-xs font-semibold text-slate-300">Nome público do atendente *
         <input autoComplete="off" maxLength={36} value={form.display_name} onChange={e=>setForm(old=>({...old,display_name:e.target.value}))}
           placeholder="Ex.: Lia, Ana, Lucas" className={input}/>
       </label>
       <div><p className="mb-2 text-xs font-semibold text-slate-300">Como ele deve conversar?</p>
         <div className="space-y-2">{toneOptions.map(item=><button type="button" key={item.value} aria-pressed={form.tone===item.value} disabled={saving}
           onClick={()=>setForm(old=>({...old,tone:item.value}))}
           className={"flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition "+
             (form.tone===item.value?"border-cyan-300/70 bg-cyan-300/10":"border-white/10 bg-black/15 hover:bg-white/5")}>
           <span><strong className="block text-xs text-white">{item.title}</strong><span className="mt-1 block text-[11px] text-slate-400">{item.description}</span></span>
           {form.tone===item.value&&<Check className="h-4 w-4 shrink-0 text-cyan-300"/>}
         </button>)}</div>
       </div>
       <div className="space-y-2 rounded-xl border border-white/10 p-3">
         <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs text-slate-200">
           <input type="checkbox" disabled={saving} checked={form.use_emojis} onChange={e=>setForm(old=>({...old,use_emojis:e.target.checked}))} className="h-4 w-4 accent-cyan-300"/>Emojis com moderação
         </label>
         <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs text-slate-200">
           <input type="checkbox" disabled={saving} checked={form.short_replies} onChange={e=>setForm(old=>({...old,short_replies:e.target.checked}))} className="h-4 w-4 accent-cyan-300"/>Respostas curtas e naturais
         </label>
       </div>
       <label className="block text-xs font-semibold text-slate-300">Mensagem inicial (opcional)
         <textarea rows={2} maxLength={240} disabled={saving} value={form.greeting} onChange={e=>setForm(old=>({...old,greeting:e.target.value}))}
           placeholder="Se deixar vazio, o Nex cria uma saudação com o nome da loja." className={input+" resize-none"}/>
       </label>

     </div>
     <div className="min-w-0">
       <div className="rounded-xl border border-white/10 bg-[#0a111b] p-3 sm:p-4 lg:sticky lg:top-5 lg:rounded-2xl">
         <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-300"><MessageCircle className="h-4 w-4 text-emerald-300"/>Prévia de atendimento</p>
         <div className="rounded-2xl rounded-bl-sm border border-emerald-300/15 bg-[#113125] p-3 text-sm leading-6 text-slate-100">
           <p className="mb-1 text-[11px] font-bold text-emerald-200">{nexName(form.display_name)||"Atendente"}</p>{greeting}
         </div>
         <p className="mt-3 text-xs leading-5 text-slate-500">O nome pode ser alterado depois, inclusive ensinando o Nex pelo chat do administrador.</p>
         <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-[11px] leading-5 text-amber-100">
           <MessageCircle className="h-4 w-4 shrink-0"/>Para conectar o número, acesse Integrações → WhatsApp no menu do sistema.
         </div>
       </div>
     </div>
   </div>
   <footer className="flex flex-wrap justify-end gap-2 border-t border-white/10 pt-4">
     {!firstTime&&<button type="button" disabled={saving} onClick={onCancel} className="min-h-11 rounded-xl border border-white/10 px-4 text-xs font-semibold text-slate-200">Cancelar</button>}
     <button type="button" disabled={!valid||saving} onClick={()=>onSave(form)}
       className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40">
       <Save className="h-4 w-4"/>{saving?"Salvando...":firstTime?"Salvar e começar":"Salvar personalidade"}
     </button>
   </footer>
 </section>;
}
function HistoryBubble({role,text}){
 const user=role==="admin"||role==="customer";
 return <div className={"flex "+(user?"justify-end":"justify-start")}>
   <div className={"max-w-[95%] whitespace-pre-wrap rounded-2xl px-3 py-2.5 text-sm leading-6 sm:max-w-[87%] "+
     (user?"rounded-br-sm bg-cyan-400/12 text-slate-100":"rounded-bl-sm border border-white/10 bg-[#1d2530] text-slate-200")}>
     <p className={"mb-1 text-[10px] font-bold "+(user?"text-cyan-200":"text-emerald-300")}>{user?"Você":"Nex IA"}</p>
     {text}
   </div>
 </div>;
}
function ProposedChange({proposal,onApprove,onReject,busy}){
 if(!proposal||proposal.state!=="pending")return null;
 const detail=[
   proposal.suggested_name?"Nome: "+proposal.suggested_name:"",
   proposal.suggested_tone?"Estilo: "+(NEX_TONE_LABELS[proposal.suggested_tone]||proposal.suggested_tone):"",
   typeof proposal.suggested_emojis==="boolean"?"Emojis: "+(proposal.suggested_emojis?"ativados":"desativados"):"",
   typeof proposal.suggested_concise==="boolean"?"Respostas: "+(proposal.suggested_concise?"curtas":"detalhadas"):"",
   proposal.new_rule_text?"Memória permanente: "+proposal.new_rule_text:""
 ].filter(Boolean);
 return <section className="rounded-xl border border-cyan-300/25 bg-cyan-300/5 p-3">
   <p className="text-xs font-bold text-cyan-200">Orientação aguardando sua confirmação</p>
   <div className="mt-2 space-y-1">{detail.map((item,i)=><p key={i} className="text-xs leading-5 text-slate-300">• {item}</p>)}</div>
   <div className="mt-3 flex flex-wrap gap-2">
     <button disabled={busy} onClick={()=>onApprove(proposal.id)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-300 px-3 text-xs font-bold text-slate-950 disabled:opacity-50"><Check className="h-4 w-4"/>Confirmar e aprender</button>
     <button disabled={busy} onClick={()=>onReject(proposal.id)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-bold text-slate-300 disabled:opacity-50"><X className="h-4 w-4"/>Cancelar</button>
   </div>
 </section>;
}
function LearningPanel({organizationId,profile,data,refresh}){
 const [draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false);
 const messages=Array.isArray(data?.messages)?data.messages:[];
 const pending=data?.pending||null;
 const scroll=useRef(null);
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[messages.length,pending?.id]);
 const send=async()=>{
   const text=draft.trim();
   if(text.length<3||text.length>700||busy||pending){return;}
   setBusy(true);
   try{
     const res=await base44.functions.invoke("manageNex",{action:"admin_message",organization_id:organizationId,message:text,request_id:crypto.randomUUID()});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível interpretar.");
     setDraft("");await refresh();
   }catch(e){toast.error(errorMessage(e));}
   finally{setBusy(false);}
 };
 const resolve=async(action,id)=>{
   if(busy)return;
   setBusy(true);
   try{
     const res=await base44.functions.invoke("manageNex",{action,organization_id:organizationId,proposal_id:id});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível salvar.");
     toast.success(action==="confirm"?"Aprendizado salvo para sua empresa.":"Orientação cancelada.");
     await refresh();
   }catch(e){toast.error(errorMessage(e));}
   finally{setBusy(false);}
 };
 const disable=async(rule)=>{
   if(!window.confirm("Desativar esta orientação da memória do Nex? Ela será preservada no histórico."))return;
   setBusy(true);
   try{
     const res=await base44.functions.invoke("manageNex",{action:"disable_rule",organization_id:organizationId,rule_id:rule.id,expected_updated_date:profile.updated_date});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Operação não confirmada.");
     toast.success("Orientação desativada.");await refresh();
   }catch(e){toast.error(errorMessage(e));}finally{setBusy(false);}
 };
 const rules=Array.isArray(profile?.rules)?profile.rules.filter(r=>r.active):[];
 const followupEnabled=rules.some(r=>r.id==="nex_link_followup");
 const toggleFollowup=async()=>{
  if(busy||!profile?.updated_date)return;
  setBusy(true);
  try{
   const res=await base44.functions.invoke("manageNex",{
    action:"set_followup",organization_id:organizationId,
    enabled:!followupEnabled,expected_updated_date:profile.updated_date
   });
   if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível atualizar o lembrete.");
   toast.success(followupEnabled?"Lembrete pausado.":"Lembrete ativado para cardápio e carrinho sem resposta.");
   await refresh();
  }catch(e){toast.error(errorMessage(e));}finally{setBusy(false);}
 };
 return <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(240px,1fr)] xl:gap-4">
   <section className="flex min-h-[390px] min-w-0 flex-col rounded-xl border border-white/10 bg-[#111720] sm:min-h-[520px] sm:rounded-2xl">
     <header className="flex items-start gap-2 border-b border-white/10 p-4">
       <Brain className="mt-0.5 h-5 w-5 text-cyan-300"/><div><h3 className="text-sm font-bold text-white">Converse e ensine o Nex</h3>
         <p className="mt-1 text-xs leading-5 text-slate-400">Somente o proprietário pode mudar a memória. Cada alteração precisa ser confirmada.</p></div>
     </header>
     <div ref={scroll} className="min-h-[180px] flex-1 space-y-3 overflow-y-auto p-3 sm:min-h-[230px] sm:p-4">
       {messages.length===0&&<div className="rounded-xl border border-dashed border-white/10 p-4 text-xs leading-6 text-slate-400">
         Experimente: <strong className="text-slate-200">“Nex, de agora em diante seu nome será Lia. Quero respostas mais curtas, amigáveis e com poucos emojis.”</strong>
       </div>}
       {messages.map(msg=><HistoryBubble key={msg.id} role={msg.role} text={msg.text}/>)}
       {pending&&<ProposedChange proposal={pending} onApprove={id=>resolve("confirm",id)} onReject={id=>resolve("reject",id)} busy={busy}/>}
     </div>
     <div className="border-t border-white/10 p-3">
       <div className="flex items-end gap-2">
         <textarea rows={2} maxLength={700} value={draft} onChange={e=>setDraft(e.target.value)}
           onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}}}
           disabled={busy||Boolean(pending)} placeholder={pending?"Confirme ou cancele a orientação antes de continuar.":"Ensine uma regra, um estilo ou um novo nome..."}
           className={input+" mt-0 max-h-32 flex-1 resize-none"}/>
         <button aria-label="Enviar orientação" disabled={busy||Boolean(pending)||draft.trim().length<3}
           onClick={send} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-300 text-slate-950 disabled:opacity-40"><Send className="h-4 w-4"/></button>
       </div>
       <p className="mt-2 text-[11px] leading-5 text-slate-500">Ensinar muda o atendimento, não o preço ou os dados do cardápio. Essas alterações continuam exigindo os módulos próprios e suas permissões.</p>
     </div>
   </section>
   <section className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-[#151923] p-3 sm:rounded-2xl sm:p-4">
     <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-bold text-white"><ShieldCheck className="h-4 w-4 text-emerald-300"/>Memória permanente</h3><span className="rounded-full bg-white/10 px-2 py-1 text-xs text-slate-200">{rules.length}</span></div>
     <p className="text-xs leading-5 text-slate-400">Orientações que o Nex usa nos próximos atendimentos da sua empresa.</p>
     <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/5 p-3">
      <p className="text-xs font-semibold text-slate-100">Retomar quem abriu o cardápio ou abandonou o carrinho</p>
      <p className="mt-1 text-[11px] leading-5 text-slate-300">Uma mensagem de ajuda após 5 minutos sem resposta, para quem recebeu o link ou começou o pedido. Antes de enviar, confere se houve compra; respeita o horário da loja, pedidos concluídos e clientes que recusaram lembretes.</p>
      <button type="button" aria-pressed={followupEnabled} disabled={busy} onClick={toggleFollowup}
       className={"mt-3 min-h-9 rounded-lg px-3 text-xs font-semibold disabled:opacity-50 "+(followupEnabled?"border border-amber-300/30 bg-amber-300/10 text-amber-100":"bg-cyan-300 text-slate-950")}>
       {followupEnabled?"Pausar lembrete automático":"Ativar lembrete automático"}
      </button>
     </div>
     {rules.length===0&&<p className="rounded-xl border border-dashed border-white/10 p-4 text-xs text-slate-500">Ainda não existem regras ensinadas. Comece pelo chat ao lado.</p>}
     <div className="max-h-[460px] space-y-2 overflow-y-auto">
       {rules.map(rule=><article key={rule.id} className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
         <p className="whitespace-pre-wrap break-words text-xs leading-5 text-slate-200">{rule.text}</p>
         <div className="flex flex-wrap items-center justify-between gap-1">
           <span className="text-[10px] text-slate-500">{rule.created_at?new Date(rule.created_at).toLocaleDateString("pt-BR"):"Salvo"}</span>
           <button disabled={busy} onClick={()=>disable(rule)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-400/10 disabled:opacity-40"><Trash2 className="h-3 w-3"/>Desativar</button>
         </div>
       </article>)}
     </div>
   </section>
 </div>;
}
function PreviewPanel({organizationId,profile,storeName}){
 const [draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false);
 const [history,setHistory]=useState([]);
 const [loading,setLoading]=useState(true);
 const scroll=useRef(null);
 const load=async()=>{
   setLoading(true);
   try{
     const res=await base44.functions.invoke("previewNex",{action:"history",organization_id:organizationId,store_name:storeName});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível consultar histórico.");
     setHistory(Array.isArray(res.data.history)?res.data.history:[]);
   }catch(e){toast.error(errorMessage(e));}
   finally{setLoading(false);}
 };
 useEffect(()=>{load();},[organizationId]);
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[history.length,loading]);
 const send=async()=>{
   if(busy||draft.trim().length<2)return;
   const message=draft.trim();const requestId=crypto.randomUUID();
   setBusy(true);setDraft("");
   setHistory(h=>[...h,{id:requestId,role:"customer",text:message}]);
   try{
     const res=await base44.functions.invoke("previewNex",{action:"message",organization_id:organizationId,message,request_id:requestId});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"IA não respondeu.");
     await load();
   }catch(e){
     // Keep the unsent draft when the provider is misconfigured or unavailable.
     setDraft(message);toast.error(errorMessage(e));await load();
   }
   finally{setBusy(false);}
 };
 const reset=async()=>{
   if(busy||!window.confirm("Iniciar uma nova conversa de teste? O histórico anterior ficará arquivado."))return;
   setBusy(true);
   try{
     const res=await base44.functions.invoke("previewNex",{action:"reset",organization_id:organizationId});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível reiniciar.");
     setHistory([]);toast.success("Nova conversa de teste iniciada.");
   }catch(e){toast.error(errorMessage(e));}finally{setBusy(false);}
 };
 return <section className="nd-page mx-auto flex min-h-[410px] max-w-3xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111720] sm:min-h-[540px] sm:rounded-2xl">
   <header className="flex items-center justify-between gap-2 border-b border-white/10 p-4">
     <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-cyan-300"/><div><p className="text-sm font-bold text-white">Simular atendimento</p><p className="mt-1 text-xs text-slate-400">Cliente fictício · sem envio pelo WhatsApp</p></div></div>
     <button disabled={busy} onClick={reset} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold text-slate-200 disabled:opacity-40"><RotateCcw className="h-4 w-4"/>Novo teste</button>
   </header>
   <div className="border-b border-white/10 p-3 sm:p-4"><NexOpenAIStatus organizationId={organizationId} compact/></div>
   <div ref={scroll} className="min-h-[220px] flex-1 space-y-3 overflow-y-auto p-3 sm:min-h-[300px] sm:p-4">
     <HistoryBubble role="assistant" text={nexGreeting(profile,storeName)}/>
     {history.map((msg,i)=><HistoryBubble key={msg.id||i} role={msg.role} text={msg.text}/>)}
     {busy&&<p className="animate-pulse text-xs text-slate-400">{profile.display_name} está preparando a resposta...</p>}
     {loading&&!history.length&&<p className="text-xs text-slate-500">Carregando conversa anterior...</p>}
   </div>
   <div className="border-t border-white/10 p-3">
     <div className="flex gap-2">
       <input maxLength={1500} value={draft} onChange={e=>setDraft(e.target.value)}
         onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();send();}}}
         disabled={busy} placeholder="Finja ser um cliente e pergunte sobre o cardápio..." className={input+" mt-0 flex-1"}/>
       <button onClick={send} disabled={busy||draft.trim().length<2} aria-label="Enviar mensagem de teste" className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-300 text-slate-950 disabled:opacity-40"><Send className="h-4 w-4"/></button>
     </div>
     <p className="mt-2 text-[11px] leading-5 text-slate-500">O Nex consulta os dados disponíveis do cardápio e o histórico deste teste. Não cria pedidos ou pagamentos.</p>
   </div>
 </section>;
}
export default function NexPanel({organizationId,currentUser}){
 const cache=useQueryClient();
 const {permissions,loading:loadingRights}=useTenantPermissions(organizationId,currentUser);
 const canEdit=permissions.can_edit_store===true;
 const [tab,setTab]=useState("learning");
 const [editing,setEditing]=useState(false);
 const [saving,setSaving]=useState(false);
 const query=useQuery({
   queryKey:["nex-state",organizationId,currentUser?.email],
   enabled:Boolean(organizationId&&currentUser?.email&&canEdit),
   queryFn:async()=>{
     const res=await base44.functions.invoke("manageNex",{action:"state",organization_id:organizationId});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Nex indisponível.");
     return res.data;
   },staleTime:6000,refetchOnWindowFocus:true
 });
 const store=useQuery({
   queryKey:["store-profile",organizationId],enabled:Boolean(organizationId&&canEdit),
   queryFn:async()=>{const r=await base44.entities.StoreProfile.filter({organization_id:organizationId},{limit:2});return Array.isArray(r)?r[0]||null:r.items?.[0]||null;},
   staleTime:30000
 });
 const data=query.data;
 const profile=data?.profile||null;
 const storeName=store.data?.display_name||"sua empresa";
 const refresh=async()=>cache.invalidateQueries({queryKey:["nex-state",organizationId]});
 const save=async(form)=>{
   setSaving(true);
   try{
     const res=await base44.functions.invoke("manageNex",{action:"save_profile",organization_id:organizationId,
       expected_updated_date:profile?.updated_date||"",profile:form});
     if(res.data?.ok!==true)throw new Error(res.data?.error||"Salvar não confirmado.");
     toast.success(profile?"Personalidade atualizada.":"Nex configurado para sua empresa.");
     setEditing(false);await refresh();
   }catch(e){toast.error(errorMessage(e));}
   finally{setSaving(false);}
 };
 if(loadingRights)return <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">Verificando seu acesso...</p>;
 if(!canEdit)return <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-5 text-sm text-amber-200">Somente o proprietário ou administrador pode configurar e ensinar o Nex IA.</div>;
 if(query.isLoading)return <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">Preparando o Nex da sua empresa...</p>;
 if(query.isError)return <div role="alert" className="rounded-xl border border-rose-400/20 p-4 text-sm text-rose-200">Erro ao consultar o Nex: {query.error?.message} <button onClick={()=>query.refetch()} className="ml-2 underline">Tentar novamente</button></div>;
 if(!profile?.setup_completed)return <div className="nd-page mx-auto max-w-5xl space-y-3 sm:space-y-4">
   <div><h1 className="text-xl font-bold text-white">Seu atendente Nex IA</h1><p className="mt-1 text-sm text-slate-400">Primeiro acesso · personalize nome, jeito de conversar e saudação.</p></div>
   <ProfileEditor initial={null} storeName={storeName} onSave={save} saving={saving} firstTime/>
 </div>;
 if(editing)return <div className="nd-page mx-auto max-w-5xl space-y-3 sm:space-y-4">
   <button onClick={()=>setEditing(false)} className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-200"><ChevronRight className="h-3 w-3 rotate-180"/>Voltar ao Nex</button>
   <ProfileEditor key={profile.updated_date} initial={profile} storeName={storeName} onSave={save} saving={saving} onCancel={()=>setEditing(false)} firstTime={false}/>
 </div>;
 return <div className="nd-page space-y-3 sm:space-y-4">
   <header className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:gap-3 sm:rounded-2xl sm:p-5">
     <div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-300/10 text-cyan-200"><Bot className="h-7 w-7"/></div>
       <div><h2 className="text-lg font-bold text-white">{profile.display_name} <span className="ml-2 rounded-full border border-cyan-300/20 px-2 py-1 text-[10px] font-bold text-cyan-200">Nex IA</span></h2>
         <p className="mt-1 text-xs text-slate-400">{NEX_TONE_LABELS[profile.tone]||"Natural"} · {profile.short_replies?"Respostas curtas":"Respostas detalhadas"} · {profile.use_emojis?"Com emojis":"Sem emojis"}</p>
       </div>
     </div>
     <button onClick={()=>setEditing(true)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 px-3 text-xs font-bold text-slate-200 hover:bg-white/5"><Edit3 className="h-4 w-4"/>Editar personalidade</button>
   </header>
   <nav aria-label="Seções do Nex" className="nd-tabs">
     {[["learning","Aprendizado"],["preview","Testar atendimento"]].map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}
       className={"nd-tab "+(tab===key?"nd-tab--active":"")}>{label}</button>)}
   </nav>
   {tab==="learning"&&<LearningPanel organizationId={organizationId} profile={profile} data={data} refresh={refresh}/>}
   {tab==="preview"&&<div className="space-y-3">
     <NexCommercePreview organizationId={organizationId}/>
     <details className="rounded-xl border border-white/10 bg-[#111720] p-3">
       <summary className="cursor-pointer text-xs font-semibold text-slate-200">Testar perguntas livres com IA (sem criar pedido)</summary>
       <div className="mt-3"><PreviewPanel key={organizationId} organizationId={organizationId} profile={profile} storeName={storeName}/></div>
     </details>
   </div>}
 </div>;
}

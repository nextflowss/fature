import {useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {AlertTriangle,ClipboardCheck,RefreshCcw,ShieldAlert} from "lucide-react";
import SofiaPendingBacklogReview from "./SofiaPendingBacklogReview";

const DEFAULT_CHECK={verified_session:false,verified_orders:false,verified_provider:false,acknowledge_no_replay:false};
const OUTCOMES=[
 {value:"",label:"Selecione o resultado confirmado"},
 {value:"order_and_reply_verified",label:"Pedido e resposta já realizados"},
 {value:"order_only_verified",label:"Pedido realizado, resposta não confirmada"},
 {value:"reply_only_verified",label:"Resposta realizada, nenhum pedido"},
 {value:"neither_executed_verified",label:"Pedido e resposta não realizados"}
];
const ERROR_LABELS={
 LOGIN_REQUIRED:"Entre novamente na plataforma.",
 FORBIDDEN:"Apenas o proprietário da empresa ou administrador pode analisar incidentes.",
 PAUSE_AUTOMATION_FIRST:"Pause as respostas automáticas antes de encerrar a ocorrência.",
 PAUSE_SETTLING:"Aguarde a estabilização da pausa antes de encerrar.",
 AUTOMATION_CHANGED:"A configuração de automação mudou; atualize os dados e verifique novamente.",
 BACKLOG_REQUIRES_REVIEW:"Há outras mensagens pendentes ou em processamento. Analise a fila antes de encerrar.",
 INCIDENT_VERSION_CONFLICT:"O incidente mudou. Atualize e repita a conferência.",
 STALE_WORKER_NEEDS_INVESTIGATION:"Este processamento pode ainda estar executando. Não pode ser encerrado por aqui.",
 INCIDENT_ALREADY_HANDLED:"A ocorrência já foi concluída ou deixou de exigir revisão.",
 EVIDENCE_CHECKLIST_REQUIRED:"Preencha as evidências e todos os itens de conferência.",
 SERVICE_UNAVAILABLE:"O servidor não confirmou a operação. Verifique o estado antes de repetir."
};
const statusLabel=row=>row.stale_processing?"Processamento antigo":row.status==="failed"?"Falha bloqueada":"Em processamento";
const when=value=>value?new Date(value).toLocaleString("pt-BR"):"Horário não disponível";
const apiError=e=>ERROR_LABELS[e?.response?.data?.error||e?.message]||"Não foi possível verificar a operação. Atualize o painel antes de tentar novamente.";

export default function SofiaInboxIncidentPanel({organizationId,automationMode}){
 const [items,setItems]=useState(null);
 const [partial,setPartial]=useState(false);
 const [busy,setBusy]=useState("");
 const [chosen,setChosen]=useState(null);
 const [outcome,setOutcome]=useState("");
 const [evidence,setEvidence]=useState("");
 const [check,setCheck]=useState(DEFAULT_CHECK);
 const [error,setError]=useState("");
 const paused=automationMode==="off";
 const reset=()=>{setChosen(null);setOutcome("");setEvidence("");setCheck(DEFAULT_CHECK);};
 const load=async()=>{
  if(!organizationId)return;
  setBusy("load");setError("");
  try{
   const res=await base44.functions.invoke("nexWhatsAppCommerce",{
    action:"inbox_incidents",organization_id:organizationId
   });
   if(res.data?.ok!==true)throw Error(res.data?.error||"SERVICE_UNAVAILABLE");
   setItems(res.data.incidents||[]);
   setPartial(Boolean(res.data.sample_partial));
   reset();
  }catch(e){setError(apiError(e));}
  finally{setBusy("");}
 };
 const close=async()=>{
  if(!chosen||!paused||busy)return;
  if(!OUTCOMES.some(o=>o.value&&o.value===outcome)||!evidence.trim()||
   !Object.values(check).every(Boolean)){
   return toast.error("Complete a conferência e informe uma evidência verificável.");
  }
  if(!window.confirm("Encerrar somente esta falha, sem reenviar mensagens nem criar pedidos? Você confirma ter conferido o pedido, a sessão e a UAZAPI?"))return;
  setBusy("close");setError("");
  try{
   const res=await base44.functions.invoke("nexWhatsAppCommerce",{
    action:"inbox_incident_close",organization_id:organizationId,inbox_id:chosen.id,
    decision:{
     expected_updated_date:chosen.expected_updated_date,
     outcome,evidence_reference:evidence.trim(),
     ...check
    }
   });
   if(res.data?.ok!==true||res.data?.closed!==true)throw Error(res.data?.error||"SERVICE_UNAVAILABLE");
   toast.success("Ocorrência encerrada e auditada. Nenhum pedido foi reenviado.");
   setBusy("");await load();
  }catch(e){setError(apiError(e));setBusy("");}
 };
 return <section className="space-y-3 rounded-xl border border-amber-300/20 bg-[#111820] p-3 sm:p-4" aria-label="Incidentes de atendimento da Sofia">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div>
    <h4 className="flex items-center gap-2 text-sm font-bold text-white"><ShieldAlert className="h-4 w-4 text-amber-300"/>Ocorrências do atendimento</h4>
    <p className="mt-1 text-xs leading-5 text-slate-400">Revisão manual de mensagens bloqueadas. Nenhum botão aqui cria pedidos ou envia WhatsApp.</p>
   </div>
   <button type="button" onClick={()=>void load()} disabled={Boolean(busy)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs text-white disabled:opacity-40">
    <RefreshCcw className="h-4 w-4"/>{busy==="load"?"Consultando...":"Ver ocorrências"}
   </button>
  </div>
  {error&&<p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-400/5 p-3 text-xs text-rose-200">{error}</p>}
  {!paused&&<p role="status" className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-100">Antes de encerrar qualquer falha, pause as respostas automáticas e aguarde ao menos um minuto. A pausa também é verificada pelo servidor.</p>}
  {items&&<div className="space-y-2">
   {partial&&<p className="text-xs text-amber-200">A consulta mostra apenas uma amostra das ocorrências mais recentes.</p>}
   {items.length===0?<p className="text-xs text-slate-300">Nenhuma ocorrência de reconciliação nesta amostra. Isso não comprova que todas as mensagens foram entregues.</p>:
    items.map(row=><div key={row.id} className="rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-slate-200">
     <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-white">{statusLabel(row)}</strong>
      <span>{when(row.received_at)}</span>
     </div>
     <p className="mt-1 text-slate-400">Contato: final {row.contact_last4||"não identificado"} · Classe: {row.failure_class||"sem classificação"}</p>
     <p className="mt-1 break-all text-[11px] text-slate-400">Identificador da mensagem: {row.provider_message_id||"indisponível"}</p>
     {row.closure_supported?<button type="button" disabled={Boolean(busy)} onClick={()=>{setChosen(row);setOutcome("");setEvidence("");setCheck(DEFAULT_CHECK);setError("");}} className="mt-2 min-h-9 rounded-lg border border-amber-300/25 px-3 font-semibold text-amber-100 disabled:opacity-40">Revisar para encerramento</button>:
      <p className="mt-2 text-amber-200"><AlertTriangle className="mr-1 inline h-3.5 w-3.5"/>Processamento sem confirmação de término: exige investigação técnica. A liberação por este painel está bloqueada.</p>}
    </div>)
   }
  </div>}
  {chosen&&<div className="space-y-3 rounded-lg border border-amber-300/25 bg-black/20 p-3">
   <div className="flex flex-wrap items-center justify-between gap-3">
    <strong className="flex items-center gap-2 text-sm text-white"><ClipboardCheck className="h-4 w-4"/>Conferência da ocorrência</strong>
    <button type="button" onClick={reset} className="text-xs text-slate-300 underline">Cancelar revisão</button>
   </div>
   <p className="text-xs leading-5 text-slate-300">Confirme o resultado usando os registros reais da sessão, dos pedidos e da UAZAPI. Este formulário registra sua declaração, mas não verifica automaticamente o provedor.</p>
   <SofiaPendingBacklogReview key={chosen.id} organizationId={organizationId} incident={chosen} paused={paused}/>
   <label className="block text-xs text-slate-200">Resultado confirmado
    <select value={outcome} onChange={e=>setOutcome(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-white/20 bg-[#0b1017] p-2 text-sm text-white">
     {OUTCOMES.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
   </label>
   <label className="block text-xs text-slate-200">Referência da evidência (código de pedido, protocolo ou registro de auditoria)
    <input value={evidence} onChange={e=>setEvidence(e.target.value)} maxLength={90} placeholder="Ex.: ND-20261119-12345" className="mt-1 min-h-11 w-full rounded-lg border border-white/20 bg-[#0b1017] px-3 text-sm text-white"/>
   </label>
   {[
    ["verified_session","Conferi a sessão e as mensagens registradas"],
    ["verified_orders","Conferi se o pedido já existe no Next Delivery"],
    ["verified_provider","Conferi o envio no histórico da UAZAPI"],
    ["acknowledge_no_replay","Entendo que esta ação NÃO reenviará mensagens nem repetirá pedidos"]
   ].map(([key,label])=><label key={key} className="flex items-start gap-2 text-xs leading-5 text-slate-200">
    <input type="checkbox" checked={check[key]} onChange={e=>setCheck(current=>({...current,[key]:e.target.checked}))} className="mt-1 accent-amber-300"/>
    <span>{label}</span>
   </label>)}
   <button type="button" disabled={!paused||Boolean(busy)||!outcome||!evidence.trim()||!Object.values(check).every(Boolean)} onClick={()=>void close()} className="min-h-11 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 text-xs font-semibold text-amber-100 disabled:opacity-40">
    {busy==="close"?"Registrando...":"Encerrar falha sem replay"}
   </button>
  </div>}
 </section>;
}

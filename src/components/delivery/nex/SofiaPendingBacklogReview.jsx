import {useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {AlertTriangle,ClipboardCheck,RefreshCcw} from "lucide-react";

const INITIAL_CHECK={verified_session:false,verified_orders:false,verified_provider:false,
 verified_customer_contact:false,acknowledge_no_replay:false};
const OUTCOMES=[
 {value:"",label:"Selecione o resultado"},
 {value:"handled_by_human",label:"Mensagem atendida manualmente, sem replay"},
 {value:"obsolete_after_review",label:"Mensagem obsoleta após verificação, sem replay"}
];
const ERRORS={
 FORBIDDEN:"Somente o proprietário da loja ou administrador autorizado pode revisar.",
 PAUSE_AUTOMATION_FIRST:"Pause o atendimento automático antes de fechar qualquer mensagem.",
 PAUSE_SETTLING:"A pausa ainda não está estabilizada. Verifique novamente.",
 AUTOMATION_CHANGED:"A automação foi alterada; recarregue e revise novamente.",
 WORKER_MAY_STILL_BE_ACTIVE:"Existe processamento ativo ou não confirmado. A recuperação continua bloqueada.",
 PENDING_SAMPLE_INCOMPLETE:"A fila excede a amostra de segurança. Solicite revisão técnica.",
 REVIEW_OLDEST_PENDING_FIRST:"Uma mensagem anterior precisa ser revisada primeiro.",
 PENDING_QUEUE_CHANGED:"A ordem da fila mudou; atualize a consulta.",
 PENDING_VERSION_CONFLICT:"Esta mensagem foi modificada; verifique novamente.",
 PENDING_ALREADY_HANDLED:"Esta mensagem já foi tratada.",
 BLOCKING_INCIDENT_CHANGED:"O incidente bloqueador foi alterado.",
 BLOCKING_INCIDENT_REQUIRED:"Selecione um incidente de falha ainda não resolvido.",
 EVIDENCE_CHECKLIST_REQUIRED:"Informe um protocolo de evidência e confirme todas as verificações."
};
const msg=e=>ERRORS[e?.response?.data?.error||e?.message]||
 "Não foi possível confirmar o registro. Consulte novamente antes de tentar.";
const dateLabel=v=>v?new Date(v).toLocaleString("pt-BR"):"Horário indisponível";

export default function SofiaPendingBacklogReview({organizationId,incident,paused}){
 const [data,setData]=useState(null);
 const [selected,setSelected]=useState(null);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [outcome,setOutcome]=useState("");
 const [evidence,setEvidence]=useState("");
 const [check,setCheck]=useState(INITIAL_CHECK);
 const reset=()=>{setSelected(null);setOutcome("");setEvidence("");setCheck(INITIAL_CHECK);};
 const load=async()=>{
  if(!incident?.id||busy)return;
  setBusy("load");setError("");
  try{
   const r=await base44.functions.invoke("nexWhatsAppCommerce",{
    action:"inbox_pending_list",organization_id:organizationId,blocker_id:incident.id
   });
   if(r.data?.ok!==true)throw Error(r.data?.error||"SERVICE_UNAVAILABLE");
   setData(r.data);reset();
  }catch(e){setError(msg(e));}
  finally{setBusy("");}
 };
 const close=async()=>{
  if(!selected||!paused||busy||data?.has_processing||data?.sample_partial)return;
  if(!OUTCOMES.some(x=>x.value&&x.value===outcome)||
   !/^[A-Za-z0-9][A-Za-z0-9_.:-]{7,89}$/.test(evidence.trim())||
   !Object.values(check).every(Boolean))return toast.error("Complete todas as verificações e informe um protocolo válido.");
  if(!window.confirm("Marcar esta mensagem como revisada SEM enviar WhatsApp ou criar pedidos? Confirme que o cliente foi tratado ou que a mensagem é obsoleta."))return;
  setBusy("close");setError("");
  try{
   const r=await base44.functions.invoke("nexWhatsAppCommerce",{
    action:"inbox_pending_close",organization_id:organizationId,
    blocker_id:incident.id,pending_id:selected.id,
    decision:{expected_updated_date:selected.expected_updated_date,
     outcome,evidence_reference:evidence.trim(),...check}
   });
   if(r.data?.ok!==true||r.data?.closed!==true)throw Error(r.data?.error||"SERVICE_UNAVAILABLE");
   toast.success("Pendência encerrada com auditoria, sem reenviar ou repetir pedido.");
   setBusy("");await load();
  }catch(e){setError(msg(e));setBusy("");}
 };
 return <div className="space-y-3 rounded-lg border border-cyan-300/20 bg-[#0d1720] p-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div>
    <strong className="text-sm text-white">Mensagens pendentes desta conversa</strong>
    <p className="mt-1 text-xs text-slate-300">Revise da mais antiga para a mais recente. O sistema não executará nenhuma dessas mensagens.</p>
   </div>
   <button type="button" disabled={Boolean(busy)} onClick={()=>void load()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs text-white disabled:opacity-40">
    <RefreshCcw className="h-4 w-4"/>{busy==="load"?"Consultando...":"Consultar pendências"}
   </button>
  </div>
  {error&&<p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-2 text-xs text-rose-200">{error}</p>}
  {!paused&&<p role="status" className="text-xs text-amber-200">Pause o atendimento automático e aguarde a estabilização antes de concluir pendências.</p>}
  {data&&<div className="space-y-2 text-xs">
   {data.sample_partial&&<p role="alert" className="text-amber-200">Amostra incompleta. Encerramento bloqueado até revisão técnica da fila.</p>}
   {data.has_processing&&<p role="alert" className="flex items-start gap-1 text-amber-200"><AlertTriangle className="h-4 w-4 shrink-0"/>Há um processamento ativo ou sem confirmação de término. Nenhuma pendência poderá ser liberada.</p>}
   {data.pending?.length===0?<p className="text-slate-300">Não há mensagens pendentes nesta conversa. Confira o incidente principal para encerrar sua investigação.</p>:
    data.pending?.map((item,index)=><div key={item.id} className="rounded-lg border border-white/10 bg-black/20 p-3 text-slate-200">
     <p className="font-semibold text-white">Pendência {index+1} · {dateLabel(item.received_at)}</p>
     <p className="mt-1 break-all text-slate-400">ID da mensagem: {item.provider_message_id||"Indisponível"}</p>
     <p className="mt-1 text-slate-400">Idade: {item.age_minutes??"—"} minutos</p>
     <button type="button" onClick={()=>{setSelected(item);setOutcome("");setEvidence("");setCheck(INITIAL_CHECK);setError("");}}
      disabled={Boolean(busy)||!paused||data.has_processing||data.sample_partial||index!==0}
      className="mt-2 min-h-9 rounded-lg border border-cyan-300/20 px-3 font-semibold text-cyan-100 disabled:opacity-40">
      {index===0?"Revisar esta mensagem":"Aguardando mensagens anteriores"}
     </button>
    </div>)
   }
  </div>}
  {selected&&<div className="space-y-3 rounded-lg border border-cyan-300/20 p-3 text-xs text-slate-200">
   <div className="flex items-center justify-between gap-2">
    <strong className="flex items-center gap-1 text-white"><ClipboardCheck className="h-4 w-4"/>Encerramento manual sem replay</strong>
    <button type="button" onClick={reset} className="underline">Cancelar</button>
   </div>
   <p className="leading-5 text-slate-300">Verifique a mensagem pelo identificador no WhatsApp e confira a sessão e os pedidos. As caixas não fazem uma checagem automática na UAZAPI.</p>
   <label className="block">Resultado da investigação
    <select value={outcome} onChange={e=>setOutcome(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-white/20 bg-[#0b1017] p-2 text-white">
     {OUTCOMES.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
   </label>
   <label className="block">Referência de evidência (protocolo ou registro)
    <input value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="Ex.: ND-REVISAO-20261119" maxLength={90}
     className="mt-1 min-h-11 w-full rounded-lg border border-white/20 bg-[#0b1017] px-3 text-white"/>
   </label>
   {[
    ["verified_session","Conferi a sessão e o contexto anterior"],
    ["verified_orders","Conferi os pedidos e confirmei o resultado"],
    ["verified_provider","Conferi o histórico da UAZAPI"],
    ["verified_customer_contact","Verifiquei o atendimento do cliente e a necessidade de resposta humana"],
    ["acknowledge_no_replay","Estou ciente de que NÃO haverá processamento ou reenvio automático"]
   ].map(([field,label])=><label key={field} className="flex items-start gap-2 leading-5">
    <input className="mt-1 accent-cyan-300" type="checkbox" checked={check[field]}
     onChange={e=>setCheck(prev=>({...prev,[field]:e.target.checked}))}/>
    <span>{label}</span>
   </label>)}
   <button type="button" disabled={Boolean(busy)||!paused||data?.has_processing||data?.sample_partial||
    !outcome||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{7,89}$/.test(evidence.trim())||!Object.values(check).every(Boolean)}
    onClick={()=>void close()} className="min-h-11 rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 font-semibold text-cyan-100 disabled:opacity-40">
    {busy==="close"?"Registrando...":"Encerrar somente esta pendência"}
   </button>
  </div>}
 </div>;
}

import {useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {AlertTriangle,RefreshCcw,ShieldCheck} from "lucide-react";

const reason={
 WAIT_FOR_QUIET:"Aguardando a janela de seguranca",
 SIGNATURE_EXPIRED:"Assinatura vencida; requer investigacao",
 MISSING_SIGNED_DISPATCH:"Evento sem assinatura verificavel",
 MAX_ATTEMPTS_REACHED:"Limite atingido, exige investigacao",
 SAFE_TO_EVALUATE:"Elegivel para verificacao",
 NOT_PENDING_ASYNC:"Mensagem ja tratada ou nao assincrona",
 UNRESOLVED_FAILED_MESSAGE:"Falha anterior bloqueia a conversa",
 PROCESSING_MAY_BE_ACTIVE:"Outro processamento pode estar ativo",
 CONCURRENT_ATTEMPT:"Outra tentativa iniciou",
 MISSING_VERSION:"Nao foi possivel confirmar a versao da mensagem",
 AUTOMATION_PAUSED:"Atendimento pausado",
 ASYNC_DISPATCH_DENIED:"Conexao ou numero de teste nao validado"
};
const label=key=>reason[key]||"Verificacao necessaria";
export default function SofiaAsyncRecoveryPanel({organizationId,mode}){
 const [report,setReport]=useState(null);
 const [busy,setBusy]=useState("");
 const [failure,setFailure]=useState("");
 const load=async(force=false)=>{
  if(!organizationId||(busy&&!force))return;
  setBusy("health");setFailure("");
  try{
   const response=await base44.functions.invoke("nexWhatsAppCommerce",{
    action:"inbox_async_health",organization_id:organizationId
   });
   if(response.data?.ok!==true)throw Error("Diagnostico indisponivel.");
   setReport(response.data);
  }catch{setFailure("Nao foi possivel consultar a fila. Atualize e tente novamente.");}
  finally{setBusy("");}
 };
 const run=async(row)=>{
  if(busy||mode!=="test"||row.retry_eligible!==true)return;
  if(!window.confirm("Executar uma unica verificacao desta mensagem apenas no numero de teste? Ela podera gerar uma resposta simulada ao WhatsApp de teste. Nao repete pedidos com estado incerto."))return;
  setBusy(row.id);setFailure("");
  try{
   const r=await base44.functions.invoke("nexWhatsAppCommerce",{
    action:"inbox_async_manual_recovery",organization_id:organizationId,
    inbox_id:row.id,confirm_test_recovery:true
   });
   if(r.data?.ok!==true)throw Error("RETRY_FAILED");
   const status=r.data?.processing;
   toast.success(status==="delivered"?"Mensagem de teste processada.":
    "Verificacao concluida. Confira o estado da mensagem.");
  }catch{setFailure("Nao foi possivel confirmar a verificacao. Consulte o estado antes de tentar de novo.");}
  finally{setBusy("");await load(true);}
 };
 return <section className="space-y-3 rounded-xl border border-cyan-300/20 bg-[#0e1620] p-3 sm:p-4" aria-label="Recuperacao de mensagens assincronas">
  <div className="flex flex-wrap items-start justify-between gap-2">
   <div>
    <h4 className="flex items-center gap-2 text-sm font-bold text-white"><ShieldCheck className="h-4 w-4 text-cyan-300"/>Monitor de processamento assíncrono</h4>
    <p className="mt-1 text-xs leading-5 text-slate-400">Somente teste. Consulta mensagens pendentes sem mostrar conteúdo, contato ou assinatura.</p>
   </div>
   <button type="button" onClick={()=>void load()} disabled={Boolean(busy)}
    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs text-white disabled:opacity-40">
    <RefreshCcw className="h-4 w-4"/>{busy==="health"?"Consultando...":"Verificar fila"}
   </button>
  </div>
  {mode!=="test"&&<p className="text-xs text-amber-200">A recuperação manual só fica disponível no modo teste. O atendimento de clientes reais não será alterado.</p>}
  {failure&&<p role="alert" className="rounded-lg border border-rose-300/20 p-3 text-xs text-rose-200">{failure}</p>}
  {report&&<div className="space-y-2 text-xs text-slate-200">
   <p>Na amostra: <strong>{report.counts?.pending??0} pendentes</strong>, {report.counts?.eligible??0} elegíveis e {report.counts?.exhausted??0} com limite de tentativas.</p>
   {report.sample_partial&&<p role="alert" className="text-amber-200"><AlertTriangle className="mr-1 inline h-4 w-4"/>Amostra incompleta. A análise de toda a fila exige revisão técnica.</p>}
   {(report.candidates||[]).length===0?<p className="text-slate-400">Nenhuma mensagem assíncrona pendente nesta amostra.</p>:
    (report.candidates||[]).map(row=><div key={row.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
     <p className="font-semibold text-white">Mensagem pendente · {row.received_at?new Date(row.received_at).toLocaleString("pt-BR"):"Horario indisponivel"}</p>
     <p className="mt-1 text-slate-400">Idade: {row.age_seconds??"—"} segundos · Tentativas: {row.attempts??0} · {label(row.reason)}</p>
     <button type="button" onClick={()=>void run(row)}
      disabled={Boolean(busy)||mode!=="test"||!row.retry_eligible||report.sample_partial}
      className="mt-2 min-h-9 rounded-lg border border-cyan-300/25 px-3 text-cyan-100 disabled:opacity-40">
      {busy===row.id?"Verificando...":"Verificar e processar (teste)"}
     </button>
    </div>)
   }
  </div>}
  <p className="text-[11px] leading-5 text-slate-500">Nenhum processamento com resultado incerto será repetido automaticamente. Verificações em staging e confirmação do provedor ainda são obrigatórias.</p>
 </section>;
}

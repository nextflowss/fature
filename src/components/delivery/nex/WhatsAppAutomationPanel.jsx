import {useCallback,useEffect,useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {CirclePause,ShieldCheck,FlaskConical,CheckCircle2,AlertTriangle,RefreshCcw,Power} from "lucide-react";
import NexCommercePreview from "./NexCommercePreview";
import {connectionUiMessage} from "./connectionUiText.mjs";

const errorText=e=>connectionUiMessage(e?.response?.data?.error||e?.message||"Não foi possível completar a configuração.");
const input="min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-[#0b1017] px-3 text-base text-white outline-none focus:border-cyan-300/40";

export default function WhatsAppAutomationPanel({organizationId,connection,onConnectionChange}){
 const [details,setDetails]=useState(null);
 const [phone,setPhone]=useState("");
 const [busy,setBusy]=useState("");
 const [loading,setLoading]=useState(true);
 const [failure,setFailure]=useState("");
 const [webhookErrors,setWebhookErrors]=useState(null);
 const [checkingErrors,setCheckingErrors]=useState(false);
 const mode=connection?.webhookMode||"off";
 const fetchState=useCallback(async()=>{
  setLoading(true);setFailure("");
  try{
   const res=await base44.functions.invoke("manageNexWhatsApp",{operation:"webhook_state",organization_id:organizationId});
   if(res.data?.ok!==true)throw new Error(res.data?.error||"Webhook não confirmado.");
   setDetails(res.data.webhook||null);onConnectionChange?.(res.data);
  }catch(e){setFailure(errorText(e));}
  finally{setLoading(false);}
 },[organizationId,onConnectionChange]);
 useEffect(()=>{void fetchState();},[fetchState]);
 const run=async(operation,extra={})=>{
  if(busy||loading)return;
  setBusy(operation);
  try{
   const res=await base44.functions.invoke("manageNexWhatsApp",{organization_id:organizationId,operation,...extra});
   if(res.data?.ok!==true)throw new Error(res.data?.error||"O serviço de conexão não confirmou a ação.");
   onConnectionChange?.(res.data);
   if(operation==="enable_test"){setPhone("");toast.success("Modo teste ativado! Agora envie um novo Oi pelo número autorizado.");}
   if(operation==="disable_auto")toast.success("Atendimento automático pausado. A conexão WhatsApp continua ativa.");
   if(operation==="enable_live")toast.success("Atendimento liberado para os clientes.");
   if(operation==="enable_typing")toast.success("Detecção de digitação habilitada no WhatsApp desta empresa.");
   if(operation==="enable_debounce_test")toast.success("Espera inteligente ativada em modo teste. Envie nome e Pix em mensagens separadas.");
   if(operation==="disable_debounce")toast.success("Espera inteligente desligada. O atendimento anterior continua funcionando.");
   await fetchState();
  }catch(e){toast.error(errorText(e));}
  finally{setBusy("");}
 };
 const inspectDelivery=async()=>{
  if(checkingErrors)return;
  setCheckingErrors(true);
  try{
   const r=await base44.functions.invoke("manageNexWhatsApp",{operation:"webhook_errors",organization_id:organizationId});
   if(r.data?.ok!==true)throw new Error(r.data?.error||"Diagnóstico indisponível.");
   setWebhookErrors(r.data.recentErrors||[]);
  }catch(e){toast.error(errorText(e));}
  finally{setCheckingErrors(false);}
 };
 const enableTest=()=>{
  const digits=phone.replace(/\D/g,"");
  if(!/^55\d{10,11}$/.test(digits))return toast.error("Comece com 55 + DDD + número de telefone, sem espaços.");
  if(!window.confirm("Ativar respostas AUTOMÁTICAS APENAS para o telefone informado? Nenhum pedido do teste será registrado de verdade."))return;
  void run("enable_test",{test_phone:digits});
 };
 const live=()=>{
  if(!window.confirm("Liberar o atendimento automático para TODOS os clientes deste número? A confirmação de pedidos reais ficará habilitada. Confirme somente após todos os testes."))return;
  void run("enable_live",{confirm_live:true});
 };
 return <div className="space-y-3">
  <section className="min-w-0 space-y-3 rounded-xl border border-cyan-300/20 bg-[#0e1620] p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
     <div>
      <h4 className="flex items-center gap-2 text-sm font-bold text-white"><ShieldCheck className="h-4 w-4 text-cyan-300"/>Atendimento automático</h4>
      <p className="mt-1 text-xs leading-5 text-slate-400">Instância independente: a IA só responde quando o webhook desta empresa estiver validado e o modo de atendimento estiver ativo.</p>
     </div>
     <span className={"rounded-full border px-2.5 py-1 text-xs font-bold "+(mode==="live"?"border-emerald-400/25 bg-emerald-400/10 text-emerald-200":mode==="test"?"border-cyan-400/25 bg-cyan-400/10 text-cyan-200":"border-white/15 bg-white/5 text-slate-300")}>
       {mode==="live"?"Atendendo clientes":mode==="test"?"Modo teste":"Desativado"}
     </span>
    </div>
    {loading&&<p className="text-xs text-slate-400">Verificando webhook e requisitos...</p>}
    {mode==="off"&&<div role="status" className="rounded-xl border border-amber-300/25 bg-amber-300/5 p-3 text-xs leading-5 text-amber-100">
      <strong className="block">WhatsApp conectado, respostas automáticas desligadas.</strong>
      Para o Nex responder ao seu "Oi", preencha abaixo o número de onde está enviando as mensagens e clique em <strong>Ativar teste no WhatsApp</strong>. O sistema vai configurar o webhook desta empresa. Apenas esse número receberá respostas, sem registrar pedidos reais.
    </div>}
    {failure&&<div role="alert" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-5 text-amber-200">Não foi possível conferir o webhook: {failure}.<button type="button" onClick={()=>void fetchState()} className="ml-2 underline">Tentar novamente</button></div>}
    {details&&<div className="grid grid-cols-1 gap-2 text-xs text-slate-300 sm:grid-cols-2">
      <span className="flex items-center gap-2">{details.ready?<CheckCircle2 className="h-3.5 w-3.5 text-emerald-300"/>:<AlertTriangle className="h-3.5 w-3.5 text-amber-200"/>}Webhook de mensagens: {details.ready?"verificado":"não configurado"}</span>
      <span>Indicador de digitação: {details.presenceReady?"habilitado":"não habilitado"}</span>
      <span>Identidade do Nex: {details.profileReady?"pronta":"configurar em Nex IA"}</span>
      {details.serviceMode?<span>Agendamentos: {details.paymentsReady&&details.deliveryReady?"fluxo habilitado":"configurar"}</span>:<>
        <span>Formas de pagamento: {details.paymentsReady?"cadastradas":"pendentes"}</span>
        <span>Taxas de entrega: {details.deliveryReady?"cadastradas":"pendentes"}</span>
      </>}
      <span>{details.serviceMode?"Atendimento de teste":"Pedido completo de teste"}: {details.tested?"sim":"ainda não"}</span>
      <span>Última mensagem recebida: {connection?.lastInboundAt?new Date(connection.lastInboundAt).toLocaleString("pt-BR"):"nenhuma confirmada"}</span>
      <span>Última resposta enviada: {connection?.lastOutboundAt?new Date(connection.lastOutboundAt).toLocaleString("pt-BR"):"nenhuma confirmada"}</span>
      <button type="button" onClick={()=>void fetchState()} className="inline-flex min-h-9 w-fit items-center gap-2 rounded-lg border border-white/15 px-2.5 text-xs text-slate-200"><RefreshCcw className="h-3.5 w-3.5"/>Verificar novamente</button>
      <button type="button" disabled={checkingErrors} onClick={()=>void inspectDelivery()} className="inline-flex min-h-9 w-fit items-center gap-2 rounded-lg border border-white/15 px-2.5 text-xs text-slate-200 disabled:opacity-40">Ver últimas falhas</button>
      {details.ready&&!details.presenceReady&&mode!=="off"&&<button type="button" disabled={Boolean(busy)} onClick={()=>void run("enable_typing")} className="inline-flex min-h-9 w-fit items-center gap-2 rounded-lg border border-cyan-300/25 px-2.5 text-xs font-semibold text-cyan-200 disabled:opacity-50">{busy==="enable_typing"?"Habilitando...":"Habilitar detecção de digitação"}</button>}
    </div>}
    {webhookErrors&&<div className="rounded-lg border border-white/10 bg-black/15 p-3 text-xs text-slate-300">
      <strong className="text-white">Entregas do webhook</strong>
      {webhookErrors.length===0?<p className="mt-1">Nenhuma falha recente informada pelo servidor. Isso não garante que mensagens já tenham sido recebidas.</p>:
      webhookErrors.map((entry,i)=><p key={i} className="mt-2 border-t border-white/10 pt-2">{entry.at||"Sem horário"} · {entry.event||"Evento"} · HTTP {entry.http_status||"—"} · {entry.category||"Falha de entrega"}</p>)}
    </div>}
    {details?.warning&&<p role="status" className="rounded-lg border border-amber-400/15 bg-amber-400/5 p-3 text-xs text-amber-100">{details.warning}</p>}
    {details?.checkErrorCode&&<p role="alert" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-5 text-amber-200">A consulta segura do webhook falhou (código: <strong>{details.checkErrorCode}</strong>). Não é um problema com o cadastro da Lia. A ativação permanece bloqueada até o servidor responder corretamente. <button type="button" className="underline" onClick={()=>void fetchState()}>Verificar novamente</button></p>}
    {mode==="test"&&<p className="rounded-lg border border-cyan-300/20 bg-cyan-300/5 p-3 text-xs leading-5 text-cyan-100">
      Respostas automáticas habilitadas <strong>apenas para o número de teste</strong> final {connection?.testPhoneLast4||"****"}. Envie um novo <strong>Oi</strong> para a instância conectada. Pedidos são simulados, sem lançamento no caixa.
    </p>}
    {mode==="live"&&<p className="rounded-lg border border-emerald-300/20 bg-emerald-300/5 p-3 text-xs leading-5 text-emerald-100">Atendimento em produção habilitado. Acompanhe Pedidos e pausas pelo painel.</p>}
    {mode!=="live"&&<div className="space-y-2">
      <label htmlFor="nex-test-phone" className="block text-xs font-semibold text-slate-300">Telefone autorizado para o teste (com 55 + DDD)</label>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
       <input id="nex-test-phone" type="tel" autoComplete="off" maxLength={19} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Ex.: 5598999999999" className={input}/>
       <button disabled={Boolean(busy)||loading||!details?.profileReady||Boolean(details?.checkErrorCode)} onClick={enableTest} type="button" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40">
         <FlaskConical className="h-4 w-4"/>{busy==="enable_test"?"Ativando teste...":mode==="test"?"Trocar número de teste":"Ativar teste no WhatsApp"}
       </button>
      </div>
      {details?.profileReady===false&&<p className="text-xs text-amber-200">Primeiro salve a identidade e personalidade em <strong>Nex IA</strong>, no menu lateral.</p>}
      {phone.replace(/\D/g,"").slice(-4)===connection?.connection?.numberLast4&&phone.trim()&&<p className="text-xs text-amber-200">Atenção: o número digitado termina igual ao WhatsApp da loja. Escolha outra linha para receber o teste.</p>}
    </div>}
    <div className="flex flex-wrap gap-2">
     {mode==="test"&&!connection?.debounceEnabled&&<button type="button" disabled={Boolean(busy)} onClick={()=>void run("enable_debounce_test")} className="inline-flex min-h-11 items-center rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-3 text-xs font-bold text-cyan-200 disabled:opacity-50">Ativar espera inteligente (teste)</button>}
     {connection?.debounceEnabled&&<button type="button" disabled={Boolean(busy)} onClick={()=>void run("disable_debounce")} className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-3 text-xs font-semibold text-slate-300 disabled:opacity-50">Desligar espera inteligente</button>}
     {mode!=="off"&&<button disabled={Boolean(busy)} onClick={()=>void run("disable_auto")} type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 text-xs font-bold text-amber-200 disabled:opacity-50"><CirclePause className="h-4 w-4"/>Pausar respostas</button>}
     {mode==="test"&&<button disabled={Boolean(busy)||!details?.canGoLive} onClick={live} type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 text-xs font-bold text-emerald-200 disabled:opacity-40"><Power className="h-4 w-4"/>Ativar atendimento para clientes</button>}
    </div>
    <p className="text-[11px] leading-5 text-slate-500">Espera inteligente: {connection?.debounceEnabled?"ativa, aguarda o cliente concluir mensagens rápidas":"desativada, mantém o atendimento anterior"}. Primeiro valide em modo teste antes de liberar clientes.</p>
    <p className="text-[11px] leading-5 text-slate-500">O teste não envia mensagens para outros contatos nem cria pedidos. Para ativar produção, conclua o fluxo de teste até CONFIRMAR e configure taxas e pagamentos reais.</p>
    {connection?.lastAutomationError&&<p role="alert" className="text-xs text-rose-300">Última falha automatizada: {connection.lastAutomationError}</p>}
  </section>
  <NexCommercePreview organizationId={organizationId}/>
 </div>;
}

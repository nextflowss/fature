import {useCallback,useEffect,useRef,useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {QRCodeSVG} from "qrcode.react";
import WhatsAppAutomationPanel from "./WhatsAppAutomationPanel";
import {connectionUiMessage} from "./connectionUiText.mjs";
import {CheckCircle2,Copy,Link2,MessageCircle,QrCode,RefreshCcw,ShieldCheck,Smartphone,Unplug} from "lucide-react";

const errorText=e=>connectionUiMessage(e?.response?.data?.error||e?.message||"Não foi possível concluir a operação.");
const stateInfo={
 connected:{label:"Conectado",className:"border-emerald-400/25 bg-emerald-400/10 text-emerald-300"},
 connecting:{label:"Aguardando pareamento",className:"border-amber-400/25 bg-amber-400/10 text-amber-200"},
 pending:{label:"Aguardando conexão",className:"border-amber-400/25 bg-amber-400/10 text-amber-200"},
 disconnected:{label:"Desconectado",className:"border-white/15 bg-white/5 text-slate-300"},
 hibernated:{label:"Pausado pelo provedor",className:"border-amber-400/25 bg-amber-400/10 text-amber-200"},
 error:{label:"Erro de conexão",className:"border-rose-400/25 bg-rose-400/10 text-rose-300"}
};
const input="min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-[#0b1017] px-3 text-sm text-white outline-none focus:border-cyan-300/40";
function QRPreview({pairing}){
 const qr=String(pairing?.qrCode||"");
 const validQR=/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(qr)&&qr.length<=300100;
 const code=String(pairing?.pairingCode||"");
 const qrText=String(pairing?.qrText||"");
 const [copied,setCopied]=useState(false);
 const copy=async()=>{
   try{await navigator.clipboard.writeText(code);setCopied(true);toast.success("Código copiado.");}
   catch{toast.error("Selecione o código para copiar.");}
 };
 if(!validQR&&!qrText&&!code)return <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-xs text-slate-400">Conexão iniciada. Se o QR Code não aparecer, clique em <strong className="text-white">Atualizar status</strong> ou gere um novo código.</p>;
 return <div className="space-y-3 rounded-xl border border-cyan-300/15 bg-cyan-300/[0.04] p-4">
   {validQR&&<div className="flex flex-col items-center gap-3">
     <img src={qr} alt="QR Code de pareamento WhatsApp" className="aspect-square h-auto w-full max-w-[240px] rounded-xl bg-white p-2 sm:max-w-[256px]"/>
     <p className="max-w-sm text-center text-xs leading-5 text-slate-400">No WhatsApp, abra <strong>Aparelhos conectados</strong>, toque em <strong>Conectar aparelho</strong> e leia o código.</p>
   </div>}
   {!validQR&&qrText&&<div className="flex flex-col items-center gap-3">
     <div className="w-full max-w-[256px] rounded-xl bg-white p-3"><QRCodeSVG value={qrText} size={232} marginSize={1} className="h-auto w-full max-w-full"/></div>
     <p className="max-w-sm text-center text-xs leading-5 text-slate-400">No WhatsApp, abra <strong>Aparelhos conectados</strong>, toque em <strong>Conectar aparelho</strong> e escaneie o QR Code.</p>
   </div>}
   {code&&<div className="flex flex-col items-center gap-2">
     <p className="text-xs font-semibold text-slate-300">Código de pareamento</p>
     <p className="select-all break-all text-center text-2xl font-black tracking-[0.12em] text-white">{code}</p>
     <button onClick={copy} type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-bold text-slate-100"><Copy className="h-3.5 w-3.5"/>{copied?"Copiado":"Copiar código"}</button>
     <p className="text-center text-xs leading-5 text-slate-400">No WhatsApp, acesse <strong>Aparelhos conectados → Conectar aparelho → Conectar com número de telefone</strong> e informe o código recebido.</p>
   </div>}
 </div>;
}
export default function NexWhatsAppPanel({organizationId,agentActive=false}){
 const [data,setData]=useState(null);
 const [diagnostics,setDiagnostics]=useState(null);
 const [pairing,setPairing]=useState(null);
 const [phone,setPhone]=useState("");
 const [showPhone,setShowPhone]=useState(false);
 const [busy,setBusy]=useState("");
 const [loading,setLoading]=useState(true);
 const fetching=useRef(false);
 const call=useCallback(async(operation,extra={})=>{
   const res=await base44.functions.invoke("manageNexWhatsApp",{organization_id:organizationId,operation,...extra});
   if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível confirmar a operação no WhatsApp.");
   return res.data;
 },[organizationId]);
 const load=useCallback(async(silent=false)=>{
   if(fetching.current)return;
   fetching.current=true;
   if(!silent)setLoading(true);
   try{
     const state=await call("status");
     setData(state);
     if(state.connection?.connected&&state.statusVerified!==false)setPairing(null);
     else if(state.pairing?.qrCode||state.pairing?.qrText||state.pairing?.pairingCode)setPairing(state.pairing);
   }catch(e){if(!silent)toast.error(errorText(e));}
   finally{fetching.current=false;if(!silent)setLoading(false);}
 },[call]);
 useEffect(()=>{setPairing(null);setData(null);setDiagnostics(null);setShowPhone(false);setPhone("");void load(false);},[organizationId,load]);
 const status=data?.statusVerified===false&&data?.connection?.status==="connected"?"error":(data?.connection?.status||"disconnected");
 const connected=data?.connection?.connected===true&&data?.statusVerified!==false;
 const pending=Boolean(data?.connection)&&["pending","connecting"].includes(status);
 const refresh=useCallback(async(silent=false)=>{
   if(fetching.current)return;
   fetching.current=true;
   if(!silent)setBusy("refresh");
   try{
     const result=await call(data?.connection?"refresh":"status");
     setData(result);
     if(result.connection?.connected){
       setPairing(null);
       if(!connected)toast.success("WhatsApp conectado!");
     }else if(result.pairing?.qrCode||result.pairing?.qrText||result.pairing?.pairingCode){setPairing(result.pairing);}
   }catch(e){setData(previous=>previous?{...previous,statusVerified:false,warning:"Não foi possível confirmar o status agora."}:previous);if(!silent)toast.error(errorText(e));}
   finally{fetching.current=false;if(!silent)setBusy("");}
 },[call,data?.connection,connected]);
 // Poll only during pairing; avoids needless requests and stopping reconnection.
 useEffect(()=>{
   if(!pending||!pairing)return undefined;
   const timer=window.setInterval(()=>{void refresh(true);},5000);
   return ()=>window.clearInterval(timer);
 },[pending,pairing,refresh]);
 const act=async(op,extra={})=>{
   if(busy||fetching.current)return;
   setBusy(op);
   fetching.current=true;
   try{
     const result=await call(op,extra);
     setData(result);
     if(result.connection?.connected)setPairing(null);
     else if(op==="connect")setPairing(result.pairing||null);
     else if(op==="disconnect"){setPairing(null);setShowPhone(false);}
     if(op==="disconnect")toast.success("WhatsApp desconectado.");
   }catch(e){toast.error(errorText(e));}
   finally{fetching.current=false;setBusy("");}
 };
 const diagnose=async()=>{
   if(busy||fetching.current)return;
   setBusy("diagnose");fetching.current=true;
   try{
     const result=await call("diagnose");
     setDiagnostics(result.diagnostics||null);
     if(result.diagnostics?.code==="READY")toast.success("Servidor e credenciais validados.");
   }catch(e){toast.error(errorText(e));}
   finally{fetching.current=false;setBusy("");}
 };
 const startNew=async()=>{
   if(busy||fetching.current)return;
   setBusy("provision");
   fetching.current=true;
   try{
     // Never create an instance before a read-only check of host and admin token.
     const checked=await call("diagnose");
     setDiagnostics(checked.diagnostics||null);
     if(checked.diagnostics?.code!=="READY")throw new Error(checked.diagnostics?.message||"A conexão ainda não está pronta para cadastrar números.");
     const created=await call("provision");
     setData(created);
     const result=await call("connect",{mode:"qr"});
     setData(result);setPairing(result.pairing||null);setShowPhone(false);
     toast.success("Instância preparada. Faça o pareamento.");
   }catch(e){toast.error(errorText(e));}
   finally{fetching.current=false;setBusy("");void load(true);}
 };
 const startPairing=()=>{
   if(!phone.trim())return toast.error("Informe um número com DDD.");
   void act("connect",{mode:"pairing",phone});
 };
 const disconnect=()=>{
   if(!window.confirm("Desconectar este número do Next Delivery? A sessão WhatsApp será encerrada e um novo QR Code ou código será necessário para reconectar."))return;
   void act("disconnect");
 };
 const details=stateInfo[status]||stateInfo.disconnected;
 const hasInstance=Boolean(data?.connection);
 const canProvision=data?.provisioningConfigured===true;
 return <section className="nd-page mx-auto max-w-3xl space-y-3 rounded-xl border border-white/10 bg-[#151923] p-3 sm:space-y-4 sm:rounded-2xl sm:p-5">
   <header className="flex min-w-0 flex-wrap items-start justify-between gap-2 sm:gap-3">
     <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
       <div className="shrink-0 rounded-xl bg-emerald-400/10 p-2.5 text-emerald-300"><MessageCircle className="h-5 w-5"/></div>
       <div className="min-w-0"><h3 className="text-sm font-bold text-white sm:text-base">Conexão do WhatsApp</h3>
         <p className="mt-1 max-w-xl text-xs leading-5 text-slate-400">Conecte o número da empresa por QR Code ou código. O acesso é exclusivo desta empresa e suas credenciais ficam protegidas.</p>
       </div>
     </div>
     {loading?<span className="text-xs text-slate-400">Verificando...</span>:
       <span className={"rounded-full border px-3 py-1.5 text-xs font-semibold "+details.className}>
         {connected&&<CheckCircle2 className="mr-1 inline h-3.5 w-3.5"/>}{hasInstance?details.label:"Não conectado"}
       </span>}
   </header>
   {!data&&!loading&&<button onClick={()=>void load()} className="min-h-10 rounded-xl border border-white/10 px-4 text-xs text-slate-200">Consultar conexão</button>}
   {data&&!canProvision&&!hasInstance&&<div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs leading-6 text-amber-200">
     A conexão do WhatsApp ainda precisa ser habilitada pelo administrador do Next Delivery. Nenhuma credencial técnica precisa ser preenchida nesta tela.
   </div>}
   {hasInstance&&<div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
     <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-2.5 sm:p-3"><p className="text-[11px] text-slate-400">Canal</p><p className="mt-1 text-sm font-bold text-white">WhatsApp</p></div>
     <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-2.5 sm:p-3"><p className="text-[11px] text-slate-400">Número</p><p className="mt-1 truncate text-sm font-bold text-white">{data.connection.numberLast4?"Final "+data.connection.numberLast4:"Aguardando pareamento"}</p></div>
     <div className="col-span-2 min-w-0 rounded-xl border border-white/10 bg-black/20 p-2.5 sm:col-span-1 sm:p-3"><p className="text-[11px] text-slate-400">Instância</p><p className="mt-1 truncate text-sm font-bold text-white" title={data.connection.instanceName}>{data.connection.instanceName||"—"}</p></div>
   </div>}
   {!hasInstance&&canProvision&&<div className="rounded-xl border border-white/10 bg-black/20 p-4">
     <p className="text-sm font-semibold text-white">Conectar o número desta empresa</p>
     <p className="mt-1 text-xs leading-5 text-slate-400">Prepara uma conexão exclusiva para esta empresa e gera o QR Code para conectar seu WhatsApp.</p>
     <button disabled={Boolean(busy)||loading} onClick={startNew} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"><QrCode className="h-4 w-4"/>{busy==="provision"?"Preparando instância...":"Conectar WhatsApp"}</button>
   </div>}
   {hasInstance&&!connected&&<div className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4">
     <p className="text-sm font-semibold text-white">Vincular WhatsApp à instância</p>
     <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
       <button disabled={Boolean(busy)} onClick={()=>{setShowPhone(false);void act("connect",{mode:"qr"});}} className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-2 text-xs font-bold text-slate-950 disabled:opacity-40 sm:px-3"><QrCode className="h-4 w-4"/>Gerar QR Code</button>
       <button disabled={Boolean(busy)} onClick={()=>setShowPhone(v=>!v)} className="inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-white/15 px-2 text-xs font-bold text-slate-200 disabled:opacity-40 sm:px-3"><Link2 className="h-4 w-4"/>Usar código</button>
     </div>
     {showPhone&&<div className="flex flex-col gap-2 sm:flex-row">
       <input inputMode="tel" maxLength={19} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Ex.: 5598999999999" aria-label="Número para pareamento" className={input}/>
       <button disabled={Boolean(busy)||phone.replace(/\D/g,"").length<10} onClick={startPairing} className="min-h-11 shrink-0 rounded-xl bg-emerald-400 px-4 text-xs font-bold text-slate-950 disabled:opacity-40">Gerar código</button>
     </div>}
     {pairing&&<QRPreview key={pairing.requestId||pairing.pairingCode||pairing.qrText?.slice(0,25)||pairing.qrCode?.slice(0,25)} pairing={pairing}/>}
   </div>}
   {connected&&<div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4 text-xs leading-6 text-emerald-100">
     <p className="flex items-center gap-2 font-bold"><Smartphone className="h-4 w-4"/>Número pareado com sucesso</p>
     <p className="mt-1">Seu número está conectado. Ative os avisos de status gratuitos abaixo. {agentActive?"Você também pode configurar o agente contratado.":"O atendimento de vendas por IA permanece desativado."}</p>
   </div>}
   {connected&&<section className="rounded-xl border border-white/10 bg-white/[0.035] p-4 text-sm">
     <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-white">Avisos automáticos gratuitos</h3><p className="mt-1 text-xs text-slate-400">Mensagens somente ao aceitar, marcar pronto (ou pronto para retirada), sair para entrega ou cancelar um pedido.</p></div><button type="button" role="switch" aria-label="Avisos de status" aria-checked={data?.statusNotificationsEnabled===true} disabled={Boolean(busy)||loading} onClick={()=>act("set_status_notifications",{enabled:data?.statusNotificationsEnabled!==true})} className={"min-h-10 rounded-xl border px-4 text-xs font-bold "+(data?.statusNotificationsEnabled?"border-emerald-400/30 bg-emerald-400/10 text-emerald-200":"border-white/10 bg-black/20 text-slate-300")}>{data?.statusNotificationsEnabled?"Ativados":"Ativar avisos"}</button></div>
     <p className="mt-2 text-xs text-slate-500">Não inclui resposta a conversas, vendas automáticas, follow-up ou mensagens promocionais.</p>
   </section>}
   {connected&&agentActive&&<WhatsAppAutomationPanel organizationId={organizationId} connection={data} onConnectionChange={setData}/>}
   {connected&&!agentActive&&<p className="rounded-xl border border-white/10 p-3 text-xs text-slate-400">Para habilitar o agente de vendas, acesse Configurações → Plano e mensalidade. Adicional de R$ 189,90/mês nas faixas pagas.</p>}
   {diagnostics&&<section role="status" aria-live="polite" className={"rounded-xl border p-3 text-xs leading-5 "+(diagnostics.code==="READY"?"border-emerald-400/25 bg-emerald-400/5":"border-amber-400/25 bg-amber-400/5")}>
     <p className={"font-bold "+(diagnostics.code==="READY"?"text-emerald-200":"text-amber-200")}>Diagnóstico da conexão: {diagnostics.code==="READY"?"Conexão validada":"Atenção — "+diagnostics.code}</p>
     <p className="mt-1 text-slate-200">{connectionUiMessage(diagnostics.message)}</p>
     <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] text-slate-300 sm:grid-cols-2">
       <span>Servidor: {diagnostics.baseUrlValid&&diagnostics.targetMatchesPanel?"correto":"verificar URL"}</span>
       <span>Admin Token: {diagnostics.adminAuthenticated?"autenticado":diagnostics.code==="AUTH_REJECTED"?"recusado pelo serviço":diagnostics.adminTokenPresent?"ainda não validado":"não configurado"}</span>
       <span>Chave criptográfica: {diagnostics.encryptionKeyValid&&diagnostics.encryptionKeyDistinct?"independente e válida":"corrigir"}</span>
       <span>Comunicação: {diagnostics.providerReachable?"alcançável":"não confirmada"}</span>
     </div>
   </section>}
   {data?.warning&&<p role="alert" className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">{connectionUiMessage(data.warning)}</p>}
   {data?.connection?.lastError&&<p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-xs text-rose-200">Última falha: {connectionUiMessage(data.connection.lastError)}</p>}
   <div className="flex flex-wrap gap-2">
     <button disabled={Boolean(busy)||loading||!data} onClick={diagnose} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 text-xs font-semibold text-cyan-100 disabled:opacity-40">
       <ShieldCheck className="h-4 w-4"/>{busy==="diagnose"?"Verificando...":"Verificar conexão"}
     </button>
     <button disabled={Boolean(busy)||loading||!data} onClick={()=>void refresh(false)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 text-xs font-semibold text-slate-200 disabled:opacity-40">
       <RefreshCcw className={"h-4 w-4 "+(busy==="refresh"?"animate-spin":"")}/>Atualizar status
     </button>
     {hasInstance&&!["disconnected","pending"].includes(status)&&<button disabled={Boolean(busy)} onClick={disconnect} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-400/25 bg-rose-400/10 px-3 text-xs font-semibold text-rose-300 disabled:opacity-40"><Unplug className="h-4 w-4"/>Desconectar</button>}
   </div>
   <p className="flex items-start gap-2 border-t border-white/10 pt-3 text-[11px] leading-5 text-slate-500">
     <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0"/>A conexão é independente do Next OS e pertence somente à empresa selecionada. Nenhuma credencial aparece aqui. Use um número WhatsApp Business dedicado.
   </p>
 </section>;
}

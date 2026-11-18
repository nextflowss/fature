import {useEffect,useRef,useState} from "react";
import ReactMarkdown from "react-markdown";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {Send,RotateCcw,FlaskConical,Brain} from "lucide-react";
import {whatsappToMarkdown} from "./whatsappMarkdown.mjs";

const errorText=e=>e?.response?.data?.error||e?.message||"Não foi possível concluir a simulação.";
const inputClass="min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-[#0b1017] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/40";

const markdownComponents={
 p:({children})=><p className="whitespace-pre-wrap leading-6">{children}</p>,
 strong:({children})=><strong className="font-semibold text-white">{children}</strong>,
 em:({children})=><em className="italic">{children}</em>,
 ul:({children})=><ul className="ml-4 list-disc space-y-0.5">{children}</ul>,
 ol:({children})=><ol className="ml-4 list-decimal space-y-0.5">{children}</ol>,
 li:({children})=><li className="leading-6">{children}</li>,
 a:({href,children})=><a href={/^https:\/\//.test(href||"")?href:undefined} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-cyan-200 underline underline-offset-2">{children}</a>
};
function SalesMessage({text}){
 return <ReactMarkdown components={markdownComponents}>{whatsappToMarkdown(text)}</ReactMarkdown>;
}
export default function NexCommercePreview({organizationId}){
 const [history,setHistory]=useState([]);
 const [text,setText]=useState("");
 const [busy,setBusy]=useState(false);
 const [lastStage,setLastStage]=useState("start");
 const [salesBrief,setSalesBrief]=useState(null);
 const [aiHealth,setAiHealth]=useState(null);
 const [checkingAi,setCheckingAi]=useState(false);
 const scrollRef=useRef(null);
 useEffect(()=>{if(scrollRef.current)scrollRef.current.scrollTop=scrollRef.current.scrollHeight;},[history.length,busy]);
 useEffect(()=>{
  let cancelled=false;
  setHistory([]);
  setText("");
  setSalesBrief(null);
  base44.functions.invoke("nexWhatsAppCommerce",{action:"sales_brief",organization_id:organizationId})
   .then(r=>{if(!cancelled&&r?.data?.ok&&r.data.brief)setSalesBrief(r.data.brief);}).catch(()=>null);
  base44.functions.invoke("nexWhatsAppCommerce",{action:"preview_history",organization_id:organizationId})
   .then(r=>{
    if(cancelled)return;
    const d=r?.data;
    if(d?.hasDraft&&d?.lastReply){
      setHistory([{role:"assistant",text:"Há um teste anterior em andamento. "+d.lastReply}]);
      setLastStage(d.stage||"start");
    }
   }).catch(()=>null);
  return ()=>{cancelled=true;};
 },[organizationId]);
 const send=async()=>{
  const content=text.trim();
  if(busy||!content||content.length>1200)return;
  setBusy(true);setText("");
  setHistory(h=>[...h.slice(-30),{role:"customer",text:content}]);
  try{
   const result=await base44.functions.invoke("nexWhatsAppCommerce",{action:"preview",organization_id:organizationId,message:content,request_id:crypto.randomUUID()});
   if(result.data?.ok!==true)throw new Error(result.data?.error||"Simulação indisponível.");
   setHistory(h=>[...h.slice(-30),{role:"assistant",text:result.data.reply||"Sem resposta"}]);
   setLastStage(result.data.stage||"start");
  }catch(e){toast.error(errorText(e));setHistory(h=>[...h,{role:"assistant",text:"Falha temporária de simulação. Nenhum pedido foi registrado."}]);}
  finally{setBusy(false);}
 };
 const checkAi=async()=>{
  if(checkingAi)return;
  setCheckingAi(true);
  try{
   const res=await base44.functions.invoke("nexWhatsAppCommerce",{action:"agent_status",organization_id:organizationId});
   if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível consultar a API.");
   setAiHealth(res.data);
   if(res.data.responding)toast.success("OpenAI respondeu e selecionou a ferramenta do Next Delivery.");
   else toast.error("OpenAI não respondeu corretamente: "+String(res.data.reason||"configuração pendente"));
  }catch(e){
   setAiHealth({responding:false,reason:"NETWORK_ERROR"});
   toast.error(errorText(e));
  }finally{setCheckingAi(false);}
 };
 const reset=async()=>{
  if(busy)return;
  setBusy(true);
  try{
   const res=await base44.functions.invoke("nexWhatsAppCommerce",{action:"reset_preview",organization_id:organizationId});
   if(res.data?.ok!==true)throw new Error(res.data?.error||"Não foi possível limpar o teste.");
   setHistory([]);setLastStage("start");setText("");
   toast.success("Simulação reiniciada; nenhum pedido real foi alterado.");
  }catch(e){toast.error(errorText(e));}
  finally{setBusy(false);}
 };
 return <section className="min-w-0 rounded-xl border border-white/10 bg-[#111923] p-3 sm:p-4">
   <div className="flex flex-wrap items-start justify-between gap-2">
     <div><h4 className="flex items-center gap-2 text-sm font-bold text-white"><FlaskConical className="h-4 w-4 text-cyan-300"/>Simular venda no WhatsApp</h4>
       <p className="mt-1 text-xs leading-5 text-slate-400">Converse com a Lia como um cliente de verdade. <strong className="text-slate-200">É uma simulação: não cria pedidos nem cobranças.</strong></p></div>
     <button type="button" onClick={reset} disabled={busy} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs text-slate-200 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5"/>Recomeçar</button>
   </div>
   <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
    <p className="text-xs leading-5 text-slate-300">
     <strong className="text-white">Agente OpenAI:</strong>{" "}
     {checkingAi?"Consultando a API...":aiHealth?.responding?"Conectado — ferramenta de pedidos respondendo":aiHealth?"Falha na conexão ("+String(aiHealth.reason||"desconhecida")+")":"Ainda não verificado"}
    </p>
    <button type="button" onClick={checkAi} disabled={checkingAi||busy} className="min-h-9 rounded-lg border border-cyan-300/30 px-3 text-xs font-semibold text-cyan-200 disabled:opacity-40">
     {checkingAi?"Verificando...":"Testar IA real"}
    </button>
   </div>
   {salesBrief&&<details className="mt-3 rounded-xl border border-cyan-300/15 bg-cyan-300/5 p-3">
     <summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-cyan-100"><Brain className="h-4 w-4"/>Estratégia comercial da Lia — baseada nos dados da loja</summary>
     <div className="mt-3 space-y-2 text-xs leading-5 text-slate-300">
      <p><strong className="text-slate-100">Perfil de compra do nicho:</strong> {salesBrief.intent}</p>
      {salesBrief.categories?.length>0&&<p><strong className="text-slate-100">Categorias conhecidas:</strong> {salesBrief.categories.join(" · ")}</p>}
      {salesBrief.featured?.length>0&&<p><strong className="text-slate-100">Destaques cadastrados:</strong> {salesBrief.featured.map(x=>x.name).join(" · ")}</p>}
      <p>O agente prioriza o cardápio online e consulta os preços e complementos cadastrados antes de oferecer produtos. Esta análise descreve o nicho, não dados pessoais de clientes.</p>
     </div>
   </details>}
   <div ref={scrollRef} role="log" aria-label="Mensagens da simulação" className="mt-3 flex max-h-[420px] min-h-44 flex-col gap-3 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-3">
     {history.length===0&&<div className="rounded-xl bg-white/5 p-3 text-xs leading-6 text-slate-400">Diga <strong className="text-cyan-200">Oi</strong> para receber o link do cardápio ou peça normalmente pelo WhatsApp. Confirme apenas depois de conferir a comanda.</div>}
     {history.map((item,i)=><div key={i} className={"max-w-[94%] break-words rounded-2xl px-3.5 py-3 text-sm leading-6 sm:max-w-[82%] "+(item.role==="customer"?"self-end rounded-br-md bg-cyan-400/15 text-cyan-100":"self-start rounded-bl-md border border-white/10 bg-[#1b2430] text-slate-200")}>
       {item.role==="customer"?<span className="whitespace-pre-wrap">{item.text}</span>:<SalesMessage text={item.text}/>}
      </div>)}
     {busy&&<p className="text-xs text-slate-400">Lia está consultando a IA e o sistema...</p>}
   </div>
   <form className="mt-3 flex min-w-0 gap-2" onSubmit={e=>{e.preventDefault();void send();}}>
     <input className={inputClass+" flex-1"} aria-label="Mensagem de teste" maxLength={1200} value={text} onChange={e=>setText(e.target.value)}
       placeholder="Ex.: quero uma coxinha e um suco..." disabled={busy}/>
     <button type="submit" aria-label="Enviar mensagem de teste" disabled={busy||!text.trim()} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-300 text-black disabled:opacity-40"><Send className="h-4 w-4"/></button>
   </form>
   {lastStage==="done"&&<p className="mt-2 text-xs font-semibold text-emerald-300">Simulação concluída sem criar venda real.</p>}
 </section>;
}

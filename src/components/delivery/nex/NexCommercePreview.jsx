import {useEffect,useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {Send,RotateCcw,FlaskConical} from "lucide-react";

const errorText=e=>e?.response?.data?.error||e?.message||"Não foi possível concluir a simulação.";
const inputClass="min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-[#0b1017] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/40";

export default function NexCommercePreview({organizationId}){
 const [history,setHistory]=useState([]);
 const [text,setText]=useState("");
 const [busy,setBusy]=useState(false);
 const [lastStage,setLastStage]=useState("start");
 useEffect(()=>{
  let cancelled=false;
  setHistory([]);
  setText("");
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
       <p className="mt-1 text-xs leading-5 text-slate-400">Teste o cardápio, complementos, bairros, Pix, dinheiro, troco e sugestões. *Nunca lança pedidos reais.*</p></div>
     <button type="button" onClick={reset} disabled={busy} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs text-slate-200 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5"/>Recomeçar</button>
   </div>
   <div role="log" aria-label="Mensagens da simulação" className="mt-3 flex max-h-[360px] min-h-32 flex-col gap-2 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-3">
     {history.length===0&&<div className="rounded-xl bg-white/5 p-3 text-xs leading-6 text-slate-400">Comece com <strong className="text-cyan-200">Oi</strong>. Depois peça um produto pelo nome, selecione complementos e finalize com a palavra <strong className="text-white">CONFIRMAR</strong>.</div>}
     {history.map((item,i)=><p key={i} className={"max-w-[92%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-xs leading-6 "+(item.role==="customer"?"self-end bg-cyan-400/15 text-cyan-100":"self-start border border-white/10 bg-[#1b2430] text-slate-200")}>{item.text}</p>)}
     {busy&&<p className="text-xs text-slate-400">Simulando resposta...</p>}
   </div>
   <form className="mt-3 flex min-w-0 gap-2" onSubmit={e=>{e.preventDefault();void send();}}>
     <input className={inputClass+" flex-1"} aria-label="Mensagem de teste" maxLength={1200} value={text} onChange={e=>setText(e.target.value)}
       placeholder="Ex.: quero 2 combos..." disabled={busy}/>
     <button type="submit" aria-label="Enviar mensagem de teste" disabled={busy||!text.trim()} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-300 text-black disabled:opacity-40"><Send className="h-4 w-4"/></button>
   </form>
   {lastStage==="done"&&<p className="mt-2 text-xs font-semibold text-emerald-300">Simulação concluída sem criar venda real.</p>}
 </section>;
}

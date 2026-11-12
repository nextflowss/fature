import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, ReceiptText, Trash2, X } from "lucide-react";
import { PAYMENT_METHODS, inputClass, money, cents, validatePayment } from "./posModel.mjs";

const asArray = value => Array.isArray(value) ? value : (value?.items || []);
const errorMessage = e => e?.response?.data?.error || e?.message || "Não foi possível concluir a operação.";

export default function PosPendingSales({ organizationId, canOperate, canCancel=false }) {
  const cache = useQueryClient();
  const [expanded,setExpanded] = useState(false);
  const [receiving,setReceiving] = useState(null);
  const [saving,setSaving] = useState(false);
  const [method,setMethod] = useState("Dinheiro");
  const [cash,setCash] = useState("");
  const [parts,setParts] = useState([]);
  const [confirmed,setConfirmed] = useState(false);
  const query=useQuery({
    queryKey:["pos-pending-sales",organizationId],enabled:Boolean(organizationId),
    queryFn:async()=>asArray(await base44.entities.PosSale.filter({organization_id:organizationId,sale_type:"counter",status:"open"},{sort:"-opened_at",limit:200})),
    staleTime:5000,refetchInterval:25000,
  });
  const pending=(query.data||[]).filter(sale=>sale.payment_status!=="paid" && (sale.items||[]).length>0);
  const refresh=async()=>{
    await Promise.all([
      cache.invalidateQueries({queryKey:["pos-pending-sales",organizationId]}),
      cache.invalidateQueries({queryKey:["order-board",organizationId]}),
      cache.invalidateQueries({queryKey:["pos-sales-report",organizationId]})
    ]);
  };
  const changePayment=value=>{
    setMethod(value);setCash("");setParts(value==="Múltiplas formas"?[{method:"PIX",amount:""},{method:"Dinheiro",amount:""}]:[]);setConfirmed(false);
  };
  const receive=async()=>{
    if(!receiving||saving||!canOperate)return;
    const error=validatePayment(method,Number(receiving.total||0),{cashReceived:cash,paymentParts:parts});
    if(error){toast.error(error);return;}
    if(!confirmed){toast.error("Confirme o recebimento do pagamento.");return;}
    if(!window.confirm("Confirmar "+money.format(Number(receiving.total||0))+" recebido para o pedido #"+String(receiving.id).slice(-6).toUpperCase()+"?"))return;
    setSaving(true);
    try{
      const res=await base44.functions.invoke("managePosSale",{
        action:"settle_order",organization_id:organizationId,sale_id:receiving.id,
        expected_updated_date:receiving.updated_date,payment_method:method,payment_parts:parts.map(p=>({...p,amount:cents(p.amount)/100})),
        cash_received:cash===""?"":cents(cash)/100,payment_confirmed:true,
      });
      if(!res.data?.ok)throw new Error(res.data?.error||"O pagamento não foi confirmado.");
      setReceiving(null);
      setConfirmed(false);
      await refresh();
      toast.success("Pagamento registrado e venda concluída.");
    }catch(e){toast.error(errorMessage(e));}
    finally{setSaving(false);}
  };
  const cancel=async sale=>{
    if(!canCancel||saving)return;
    if((sale.kitchen_batches||[]).length || sale.kitchen_dispatch_pending!==true){toast.error("Este pedido já foi enviado à produção. Não pode ser cancelado por aqui.");return;}
    const reason=window.prompt("Informe o motivo do cancelamento do pedido #"+String(sale.id).slice(-6).toUpperCase()+":");
    if(!reason||reason.trim().length<3)return;
    if(!window.confirm("Cancelar este pedido sem excluir o histórico?"))return;
    setSaving(true);
    try{
      const res=await base44.functions.invoke("managePosSale",{action:"cancel_order",organization_id:organizationId,
        sale_id:sale.id,expected_updated_date:sale.updated_date,reason});
      if(!res.data?.ok)throw new Error(res.data?.error||"O pedido não foi cancelado.");
      await refresh();toast.success("Pedido cancelado com motivo registrado.");
    }catch(e){toast.error(errorMessage(e));}
    finally{setSaving(false);}
  };
  return <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#151922]">
    <button type="button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded} className="flex w-full items-center justify-between gap-2 p-3 text-left sm:p-4">
      <div className="flex items-center gap-2"><ReceiptText className="h-4 w-4 text-amber-300"/><span className="text-sm font-semibold text-white">Pedidos salvos, aguardando pagamento</span><span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-200">{pending.length}</span></div>
      {expanded?<ChevronUp className="h-4 w-4 text-slate-400"/>:<ChevronDown className="h-4 w-4 text-slate-400"/>}
    </button>
    {expanded&&<div className="space-y-2 border-t border-white/10 p-3 sm:p-4">
      {query.isLoading&&<p className="text-xs text-slate-500">Consultando pedidos...</p>}
      {query.isError&&<p role="alert" className="text-xs text-rose-300">Não foi possível consultar os pedidos pendentes.</p>}
      {!query.isLoading&&pending.length===0&&<p className="text-xs text-slate-500">Nenhum pedido aguardando pagamento.</p>}
      {pending.map(sale=><div key={sale.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0c1018] p-3">
        <div className="min-w-[140px] flex-1">
          <p className="text-xs font-semibold text-white">#{String(sale.id).slice(-6).toUpperCase()} · {sale.customer_name||"Balcão Express"}</p>
          <p className="mt-1 text-[11px] text-slate-400">{sale.fulfillment_type==="delivery"?"Delivery":sale.fulfillment_type==="pickup"?"Retirada":"Balcão"} · {sale.kitchen_dispatch_pending?"Aguardando envio ao preparo":"Em preparação / enviado"}</p>
        </div>
        <strong className="text-sm text-emerald-300">{money.format(Number(sale.total||0))}</strong>
        <button disabled={!canOperate||saving} onClick={()=>{setReceiving(sale);changePayment("Dinheiro");}} className="min-h-9 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 text-xs font-semibold text-emerald-200 disabled:opacity-40">Receber</button>
        {sale.kitchen_dispatch_pending&&!(sale.kitchen_batches||[]).length&&<button disabled={!canCancel||saving} onClick={()=>cancel(sale)} title="Cancelar antes do preparo" className="flex min-h-9 items-center gap-1 rounded-lg border border-rose-400/20 bg-rose-400/10 px-2.5 text-xs text-rose-200 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Cancelar</button>}
      </div>)}
      <p className="text-[11px] text-slate-500">Para acompanhar o preparo ou enviar itens, abra Pedidos. Esta lista é apenas para receber ou cancelar vendas ainda não enviadas.</p>
    </div>}
    {receiving&&<div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setReceiving(null);}}>
      <div role="dialog" aria-modal="true" aria-label="Receber venda salva" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/10 bg-[#151922] p-4 shadow-2xl sm:rounded-2xl sm:p-5">
        <div className="flex items-center justify-between"><h3 className="font-semibold text-white">Receber pedido #{String(receiving.id).slice(-6).toUpperCase()}</h3><button onClick={()=>setReceiving(null)} aria-label="Fechar" className="p-2 text-slate-400"><X className="h-4 w-4"/></button></div>
        <p className="my-4 text-3xl font-extrabold text-emerald-300">{money.format(Number(receiving.total||0))}</p>
        <div className="grid grid-cols-2 gap-2">{PAYMENT_METHODS.map(entry=><button key={entry.id} onClick={()=>changePayment(entry.id)} className={"min-h-10 rounded-lg border px-2 text-xs font-semibold "+(method===entry.id?"border-cyan-400/30 bg-cyan-400/15 text-cyan-200":"border-white/10 text-slate-300")}>{entry.label}</button>)}</div>
        <button onClick={()=>changePayment("Múltiplas formas")} className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2.5 text-xs font-semibold text-slate-300">2+ formas de pagamento</button>
        {method==="Dinheiro"&&<label className="mt-3 block text-xs text-slate-400">Troco para quanto?<input inputMode="decimal" value={cash} onChange={e=>{setCash(e.target.value);setConfirmed(false);}} placeholder="Ex.: 100,00" className={inputClass+" mt-1"}/></label>}
        {method==="Dinheiro"&&cash!==""&&Number.isFinite(cents(cash))&&cents(cash)>=cents(receiving.total)&&<p className="mt-1 text-xs font-semibold text-emerald-300">Troco: {money.format((cents(cash)-cents(receiving.total))/100)}</p>}
        {method==="Múltiplas formas"&&<div className="mt-3 space-y-2">{parts.map((part,i)=><div key={i} className="grid grid-cols-[1fr_120px] gap-2"><select className={inputClass} value={part.method} onChange={e=>{setParts(old=>old.map((p,j)=>j===i?{...p,method:e.target.value}:p));setConfirmed(false);}}>{PAYMENT_METHODS.map(entry=><option key={entry.id} value={entry.id}>{entry.label}</option>)}</select><input className={inputClass} inputMode="decimal" value={part.amount} onChange={e=>{setParts(old=>old.map((p,j)=>j===i?{...p,amount:e.target.value}:p));setConfirmed(false);}} placeholder="Valor"/></div>)}{parts.length<4&&<button onClick={()=>{setParts(old=>[...old,{method:"PIX",amount:""}]);setConfirmed(false);}} className="text-xs text-cyan-300">+ Forma</button>}</div>}
        <p className="mt-3 rounded-lg bg-black/20 p-2 text-[11px] text-slate-400">A conferência do recebimento é manual. O sistema não consulta automaticamente Pix ou maquininha.</p>
        <label className="mt-4 flex items-start gap-2 text-xs text-slate-200"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-0.5 accent-emerald-400"/>Confirmo que recebi o pagamento selecionado.</label>
        <button disabled={saving||!canOperate} onClick={receive} className="mt-4 min-h-11 w-full rounded-xl bg-emerald-400 text-sm font-bold text-emerald-950 disabled:opacity-50">{saving?"Salvando...":"Confirmar recebimento"}</button>
      </div>
    </div>}
  </section>;
}

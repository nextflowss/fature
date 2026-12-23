import { createRefreshBatch } from "@/components/delivery/performance/refreshBatch.mjs";
import {useEffect,useMemo,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {ChevronDown,ChevronUp,ReceiptText,RefreshCw,UtensilsCrossed} from "lucide-react";

const rows=x=>Array.isArray(x)?x:(Array.isArray(x?.items)?x.items:[]);
const currency=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const statusLabels={received:"Recebido",preparing:"Em preparo",ready:"Pronto",completed:"Servido",out_for_delivery:"Saiu"};
export default function NativeTableOrders({organizationId,canOperate}){
  const cache=useQueryClient();
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState("");
  const query=useQuery({
    queryKey:["native-tables-pos",organizationId],enabled:Boolean(organizationId),
    queryFn:async()=>{
      const res=await base44.entities.NativeOrder.filter({organization_id:organizationId,fulfillment_type:"table"},{sort:"-created_date",limit:200});
      return rows(res);
    },
    staleTime:8000,refetchInterval:16000,
  });
  useEffect(()=>{
    if(!organizationId)return;
    const batch=createRefreshBatch(()=>cache.invalidateQueries({queryKey:["native-tables-pos",organizationId]}),250);
    const off=base44.entities.NativeOrder.subscribe(e=>{
      if(e?.data?.organization_id && e.data.organization_id!==organizationId)return;
      batch.request();
    });
    return ()=>{batch.dispose();off?.();};
  },[organizationId,cache]);
  const unpaid=useMemo(()=>(query.data||[]).filter(o=>o.payment_status!=="paid"&&o.status!=="cancelled"),[query.data]);
  const groups=useMemo(()=>{
    const map=new Map();
    for(const order of unpaid){
      const label=String(order.table_label||"Mesa não identificada").trim()||"Mesa não identificada";
      const key=label.toLocaleLowerCase("pt-BR");
      const group=map.get(key)||{label,orders:[],total:0};
      group.orders.push(order);
      group.total+=Number(order.total||0);
      map.set(key,group);
    }
    return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,"pt-BR",{numeric:true}));
  },[unpaid]);
  const confirm=async(order)=>{
    if(busy||!canOperate)return;
    if(!window.confirm("Confirmar que o pagamento de "+currency.format(Number(order.total||0))+" do pedido #"+String(order.id).slice(-6).toUpperCase()+" foi recebido?"))return;
    setBusy(order.id);
    try{
      const res=await base44.functions.invoke("manageBoardOrder",{
        action:"mark_paid",organization_id:organizationId,id:order.id,expected_status:order.status,
      });
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Recebimento não confirmado.");
      await Promise.all([
        cache.invalidateQueries({queryKey:["native-tables-pos",organizationId]}),
        cache.invalidateQueries({queryKey:["order-board",organizationId]}),
        cache.invalidateQueries({queryKey:["native-orders",organizationId]}),
      ]);
      toast.success("Pagamento confirmado para este pedido de mesa.");
    }catch(e){toast.error(e?.response?.data?.error||e?.message||"Não foi possível registrar o pagamento.");}
    finally{setBusy("");}
  };
  return <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#151922]">
    <button onClick={()=>setOpen(v=>!v)} aria-expanded={open} className="flex min-h-14 w-full items-center justify-between gap-2 p-3 text-left sm:p-4">
      <div className="flex min-w-0 items-center gap-2"><UtensilsCrossed className="h-4 w-4 shrink-0 text-amber-300"/><span className="text-sm font-semibold text-white">Pedidos autônomos das mesas</span><span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-200">{unpaid.length}</span></div>
      {open?<ChevronUp className="h-4 w-4 text-slate-400"/>:<ChevronDown className="h-4 w-4 text-slate-400"/>}
    </button>
    {open&&<div className="space-y-3 border-t border-white/10 p-3 sm:p-4">
      <p className="text-xs leading-5 text-slate-400">Pedidos feitos diretamente pelo cliente no QR da mesa. Estão também no painel Pedidos; não são uma nova venda do PDV. Confirme cada recebimento apenas após receber o dinheiro, Pix ou cartão.</p>
      {query.isLoading&&<p className="text-xs text-slate-500">Consultando comandas online...</p>}
      {query.isError&&<div role="alert" className="flex flex-wrap gap-2 text-xs text-rose-300">Não foi possível consultar os pedidos de mesa.<button onClick={()=>query.refetch()} className="inline-flex items-center gap-1 underline"><RefreshCw className="h-3.5 w-3.5"/>Tentar novamente</button></div>}
      {!query.isLoading&&groups.length===0&&<p className="rounded-xl border border-white/10 bg-black/10 p-4 text-xs text-slate-500">Nenhum pedido de mesa com pagamento pendente.</p>}
      <div className="grid gap-3 lg:grid-cols-2">{groups.map(group=><article key={group.label} className="rounded-xl border border-white/10 bg-[#0b1018] p-3">
        <div className="flex justify-between gap-2"><h4 className="text-sm font-bold text-white">{group.label}</h4><strong className="text-sm text-amber-200">{currency.format(group.total)}</strong></div>
        <p className="mt-1 text-[11px] text-slate-500">{group.orders.length} pedido(s) pendentes de pagamento</p>
        <div className="mt-3 divide-y divide-white/10">{group.orders.map(order=><div key={order.id} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold text-slate-200">#{String(order.id).slice(-6).toUpperCase()} · {order.customer_name}</p><p className="mt-0.5 text-[11px] text-slate-500">{statusLabels[order.status]||order.status||"Sem status"}</p></div><strong className="text-sm text-slate-200">{currency.format(Number(order.total||0))}</strong></div>
          <div className="text-[11px] text-slate-400">{(order.items||[]).map(i=><p key={i.id||i.product_id}>{i.quantity}x {i.name}</p>)}</div>
          <button disabled={!canOperate||Boolean(busy)} onClick={()=>confirm(order)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 text-xs font-bold text-emerald-300 disabled:opacity-40"><ReceiptText className="h-3.5 w-3.5"/>{busy===order.id?"Confirmando...":"Recebimento confirmado"}</button>
        </div>)}</div>
      </article>)}</div>
      <p className="text-[11px] text-slate-500">Pagamentos de pedidos diferentes são registrados individualmente, sem cobrança automática. Esta lista não mistura pedidos de mesa com o caixa das vendas do PDV.</p>
    </div>}
  </section>;
}

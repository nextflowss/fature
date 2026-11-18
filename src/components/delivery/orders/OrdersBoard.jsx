import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { ArrowLeft, CalendarClock, RefreshCw, Search, SlidersHorizontal, UtensilsCrossed, X } from "lucide-react";
import OrderCard from "./OrderCard";
import {useTenantPermissions} from "@/components/delivery/users/useTenantPermissions.js";
import { STATUS_META, asArray, deriveOrderAverages, filterBoardOrders, moneyBR, normalizeInsta, normalizeNative, normalizePos, orderDateTime } from "./orderBoardModel.mjs";

const LIMIT = 80;
const PAGE = ["native","pos","insta"];
const viewColumns = {
  active:["received","preparing","ready"],
  history:["cancelled","completed","table_completed"],
  cancelled:["cancelled"],
  out:["out_for_delivery"],
  unknown:["unknown"],
};
const btn = "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition";
const neutral = "border-[#333b4c] bg-[#1b202b] text-slate-200 hover:bg-[#273044]";
const COLUMN_HEADS = {
  received: "bg-[#f5c84b] text-[#201808] shadow-[0_4px_18px_rgba(245,200,75,0.15)]",
  preparing: "bg-[#438fe4] text-white shadow-[0_4px_18px_rgba(67,143,228,0.15)]",
  ready: "bg-[#35c98b] text-[#062619] shadow-[0_4px_18px_rgba(53,201,139,0.15)]",
  out_for_delivery: "bg-[#57b8d7] text-[#092431]",
  completed: "bg-[#b889e9] text-[#200e35]",
  table_completed: "bg-[#d897da] text-[#2e1431]",
  cancelled: "bg-[#ed7979] text-[#351010]",
  unknown: "bg-[#718096] text-white",
};
const periodList = [{value:"today",label:"Pedidos hoje"},{value:"yesterday",label:"Pedidos ontem"},{value:"scheduled",label:"Agendamentos"},{value:"all",label:"Todos os períodos"}];
const sources = [{value:"all",label:"Todas as origens"},{value:"native",label:"Cardápio Next"},{value:"pos",label:"PDV / Mesas"},{value:"insta",label:"InstaDelivery"}];
const types = [{value:"all",label:"Todos pedidos"},{value:"delivery",label:"Delivery"},{value:"pickup",label:"Retirada"},{value:"counter",label:"Balcão Express"},{value:"table",label:"Mesa"}];
const errorText = e => e?.response?.data?.error || e?.message || "Falha ao atualizar pedido.";

function useSourceOrders(organizationId, source) {
  const names = { native:"NativeOrder", pos:"PosSale", insta:"InstaOrder" };
  return useInfiniteQuery({
    queryKey:["order-board",organizationId,source], enabled:Boolean(organizationId),
    initialPageParam: undefined,
    queryFn: async ({pageParam}) => {
      const filter = { organization_id:organizationId };
      const options = { sort:source==="insta" ? "-sold_at" : "-created_date", limit:LIMIT, ...(pageParam ? {cursor:pageParam}:{}) };
      const response = await base44.entities[names[source]].filter(filter,options);
      return Array.isArray(response) ? { items:response, has_more:false } : { items:asArray(response), has_more:Boolean(response?.has_more), next_cursor:response?.next_cursor };
    },
    getNextPageParam:last=>last.has_more && last.next_cursor ? last.next_cursor : undefined,
    staleTime:12000, refetchInterval:20000, refetchOnWindowFocus:true, retry:1,
  });
}
function readablePhone(order) {
  const digits = String(order.phone||"").replace(/\D/g,"");
  if (digits.length===10 || digits.length===11) return "55"+digits;
  if ((digits.length===12||digits.length===13)&&digits.startsWith("55")) return digits;
  return "";
}
function escapeHTML(text) {
  return String(text??"").replace(/[&<>"']/g, ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}

export default function OrdersBoard({ organizationId, currentUser, onOpenPos }) {
  const client = useQueryClient();
  const native = useSourceOrders(organizationId,"native");
  const pos = useSourceOrders(organizationId,"pos");
  const insta = useSourceOrders(organizationId,"insta");
  const queries = [native,pos,insta];
  const [period,setPeriod] = useState("today");
  const [view,setView] = useState("active");
  const [source,setSource] = useState("all");
  const [type,setType] = useState("all");
  const [search,setSearch] = useState("");
  const [tableInput,setTableInput] = useState("");
  const [tableFilter,setTableFilter] = useState("");
  const [showAdvanced,setShowAdvanced] = useState(false);
  const [busy,setBusy] = useState("");
  const [cancelTarget,setCancelTarget] = useState(null);
  const [cancelReason,setCancelReason] = useState("");
  const [now,setNow] = useState(()=>new Date());
  const lock = useRef(false);
  useEffect(()=>{
    const timer = setInterval(()=>setNow(new Date()),60000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if (!organizationId) return;
    const unsubs = PAGE.map(sourceKey=>{
      const entity = sourceKey==="native" ? base44.entities.NativeOrder : sourceKey==="pos" ? base44.entities.PosSale : base44.entities.InstaOrder;
      let timer;
      const unsub = entity.subscribe(event=>{
        if (event.data?.organization_id && event.data.organization_id!==organizationId) return;
        clearTimeout(timer);
        timer = setTimeout(()=>client.invalidateQueries({queryKey:["order-board",organizationId,sourceKey]}),250);
      });
      return ()=>{clearTimeout(timer);unsub();};
    });
    return ()=>unsubs.forEach(unsub=>unsub());
  },[organizationId,client]);
  const settings=useQuery({
    // Shared with Settings/Nex and warmed after dashboard paint.
    queryKey:["store-profile",organizationId], enabled:Boolean(organizationId),
    queryFn:async ()=>{
      const res=await base44.entities.StoreProfile.filter({organization_id:organizationId},{limit:1});
      return asArray(res)[0]||null;
    }, staleTime:60000,
  });

  const allRows = useMemo(()=>{
    const n=(native.data?.pages||[]).flatMap(page=>page.items||[]).map(normalizeNative);
    const p=(pos.data?.pages||[]).flatMap(page=>page.items||[]).map(normalizePos).filter(Boolean);
    const i=(insta.data?.pages||[]).flatMap(page=>page.items||[]).filter(row=>Number(row.origin)!==99).map(normalizeInsta);
    return [...n,...p,...i];
  },[native.data,pos.data,insta.data]);
  const scope = useMemo(()=>filterBoardOrders(allRows,{period,view:"all",source,type,search:search.trim(),table:tableFilter,day:now}),[allRows,period,source,type,search,tableFilter,now]);
  const counts = useMemo(()=>Object.fromEntries(Object.keys(STATUS_META).map(status=>[status,scope.filter(row=>(row.status==="completed"&&row.type==="table"?"table_completed":row.status)===status).length])),[scope]);
  const activeRows = useMemo(()=>scope.filter(row=>["received","preparing","ready"].includes(row.status)),[scope]);
  const groups = viewColumns[view]||viewColumns.active;
  const averages = useMemo(()=>deriveOrderAverages(allRows),[allRows]);
  const estimatedDeliveryMax = Number(String(settings.data?.estimated_delivery_time || "").match(/\d+/g)?.slice(-1)[0] || 0);
  const possibleLate = estimatedDeliveryMax > 0 ? scope.filter(row => row.source === "native" && row.type === "delivery" && ["received","preparing","ready","out_for_delivery"].includes(row.status) && Number.isFinite(new Date(row.time).getTime()) && (now.getTime() - new Date(row.time).getTime()) > estimatedDeliveryMax * 60000).length : null;
  const {permissions}=useTenantPermissions(organizationId,currentUser);
  const canOperate=permissions.can_operate_kitchen===true;
  const canPay=permissions.can_change_payment===true;
  const canCancel=permissions.can_cancel_orders===true;
  const hasMore = queries.some(query=>query.hasNextPage);
  const isLoading = queries.some(query=>query.isLoading);
  const partialFailure = queries.map((query,i)=>query.isError?PAGE[i]:null).filter(Boolean);
  const hasRows = groups.some(key=>key==="table_completed" ? scope.some(o=>o.status==="completed"&&o.type==="table") : scope.some(o=>o.status===key&&(key!=="completed"||o.type!=="table")));

  const update = async (order, fn, successMessage) => {
    if (lock.current) return;
    lock.current=true;
    setBusy(order.key);
    try {
      const response = await fn();
      if (response.data?.ok!==true) throw new Error(response.data?.error||"Operação não confirmada.");
      await Promise.all([client.invalidateQueries({queryKey:["order-board",organizationId]}),client.invalidateQueries({queryKey:["kitchen",organizationId]}),client.invalidateQueries({queryKey:["native-orders",organizationId]}),client.invalidateQueries({queryKey:["pos-tables",organizationId]})]);
      if(response.data?.notification_status==="failed")
        toast.warning("Pedido atualizado, mas o aviso pelo WhatsApp não foi confirmado.");
      else if(response.data?.notification_status==="skipped")
        toast.info("Pedido atualizado. O aviso automático não foi enviado; confira o WhatsApp da loja.");
      else toast.success(successMessage);
      return true;
    } catch(e) {
      toast.error(errorText(e));
      return false;
    } finally {
      setBusy("");lock.current=false;
    }
  };
  const advance = async order => {
    if (!canOperate || order.source==="insta") return;
    if (order.source==="native") {
      return update(order,()=>base44.functions.invoke("manageKitchen",{action:"advance",source:"native",id:order.id,organization_id:organizationId,expected_status:order.status}),"Etapa do pedido atualizada.");
    }
    if (order.source==="pos") {
      if (order.kitchenPending) return update(order,()=>base44.functions.invoke("manageKitchen",{action:"dispatch",source:"pos",id:order.id,organization_id:organizationId,expected_status:"pending"}),"Itens enviados à produção.");
      const batch=(order.batches||[]).find(b=>["received","preparing","ready"].includes(b.status));
      if (!batch) return;
      const pendingCount=(order.batches||[]).filter(b=>["received","preparing","ready"].includes(b.status)).length;
      if (pendingCount>1) {toast.info("Esta comanda tem vários envios. Expanda o cartão do pedido para movimentar cada um.");return;}
      return update(order,()=>base44.functions.invoke("manageKitchen",{action:"advance",source:"pos",id:order.id,organization_id:organizationId,batch_id:batch.id,expected_status:batch.status}),"Etapa de preparo atualizada.");
    }
  };
  const advanceBatch = async (order, batch) => {
    if (!canOperate || order.source !== "pos" || !batch?.id || !["received","preparing","ready"].includes(batch.status)) return;
    return update(order, () => base44.functions.invoke("manageKitchen", {
      action: "advance", source: "pos", id: order.id, organization_id: organizationId,
      batch_id: batch.id, expected_status: batch.status,
    }), "Etapa do envio atualizada.");
  };
  const paid = async order => {
    if (!canPay || order.source!=="native") return;
    if (!window.confirm("Confirma que o pagamento deste pedido foi recebido?")) return;
    return update(order,()=>base44.functions.invoke("manageBoardOrder",{action:"mark_paid",id:order.id,organization_id:organizationId,expected_status:order.status}),"Pagamento registrado como recebido.");
  };
  const cancel = async () => {
    if (!cancelTarget || !canCancel) return;
    if (cancelReason.trim().length<3) {toast.error("Informe o motivo do cancelamento.");return;}
    const success=await update(cancelTarget,()=>base44.functions.invoke("manageBoardOrder",{action:"cancel",id:cancelTarget.id,organization_id:organizationId,expected_status:cancelTarget.status,reason:cancelReason}),"Pedido cancelado, com motivo registrado.");
    if (success) {setCancelTarget(null);setCancelReason("");}
  };
  const copy = async (order, loadedItems = order.items) => {
    const items=loadedItems.map(item=>String(item.quantity)+"x "+item.name).join("; ");
    const summary=["Pedido #"+order.number,order.customer,order.sourceLabel,items, "Total: "+moneyBR(order.total),"Status: "+(STATUS_META[order.status]?.title||"A verificar")].filter(Boolean).join("\n");
    try {await navigator.clipboard.writeText(summary);toast.success("Resumo copiado. Não é um link de rastreamento.");}
    catch {toast.error("Não foi possível copiar o resumo.");}
  };
  const whatsapp = (order,isReview=false) => {
    const phone=readablePhone(order);
    if (!phone) {toast.error("Telefone inválido para contato.");return;}
    const msg=isReview ? "Olá, "+order.customer+"! Obrigado pelo seu pedido #"+order.number+". Se puder, conte como foi sua experiência com a loja."
      : "Olá, "+order.customer+"! Sobre o pedido #"+order.number+": "+(STATUS_META[order.status]?.title||"pedido em acompanhamento")+".";
    window.open("https://wa.me/"+phone+"?text="+encodeURIComponent(msg),"_blank","noopener,noreferrer");
  };
  const print = async (order,loadedItems = []) => {
    // Open synchronously on the user's click so mobile browsers allow the receipt window.
    const popup=window.open("","_blank","width=440,height=650");
    if (!popup) {toast.error("Permita a abertura da janela para imprimir.");return;}
    popup.document.open();
    popup.document.write("<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'><title>Preparando pedido</title></head><body><p>Carregando os itens do pedido...</p></body></html>");
    popup.document.close();
    try {
      let items=loadedItems.length ? loadedItems : order.items;
      if (order.source==="insta" && !items.length && order.externalId) {
        const res=await base44.entities.OrderItem.filter({organization_id:organizationId,order_id:order.externalId,...(order.storeId != null ? {store_id:order.storeId}:{})},{sort:"item_index",limit:100});
        items=asArray(res).map((item,i)=>({id:item.id||i,name:item.description||"Produto",quantity:Number(item.quantity||0),total:Number(item.total_value||0),selected_complements:[],notes:""}));
      }
      const rows=items.map(item=>{
        const options=(item.selected_complements||[]).flatMap(g=>(g.options||[]).map(o=>o.name)).join(", ");
        return "<div class='item'><span>"+escapeHTML(item.quantity+"x "+item.name)+"</span><strong>"+escapeHTML(moneyBR(item.total))+"</strong></div>"+(options?"<p>"+escapeHTML(options)+"</p>":"")+(item.notes?"<p>Obs.: "+escapeHTML(item.notes)+"</p>":"");
      }).join("");
      const html="<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'><title>Pedido "+escapeHTML(order.number)+"</title><style>body{font:14px Arial;margin:20px;color:#111}.item{display:flex;justify-content:space-between;gap:12px;margin:8px 0}p{margin:4px 0;color:#444;font-size:12px}.bold{font-weight:bold}.divider{border-top:1px dashed #888;margin:14px 0}h2{margin:0 0 10px}</style></head><body><h2>Next Delivery — Pedido #"+escapeHTML(order.number)+"</h2><p>"+escapeHTML(orderDateTime(order.time))+" • "+escapeHTML(order.sourceLabel)+"</p><p>"+escapeHTML(order.customer)+"</p><p>"+escapeHTML(order.address)+"</p><div class='divider'></div>"+(rows||"<p>Detalhes de itens não disponíveis nesta integração.</p>")+"<div class='divider'></div><div class='item bold'><span>TOTAL</span><span>"+escapeHTML(moneyBR(order.total))+"</span></div><p>Pagamento: "+escapeHTML(order.payment||"A conferir")+"</p><p>"+escapeHTML(order.notes)+"</p></body></html>";
      if (popup.closed) return;
      popup.document.open();popup.document.write(html);popup.document.close();
      popup.focus();popup.print();
    } catch(error) {
      if (!popup.closed) popup.close();
      toast.error("Não foi possível carregar os itens para impressão: "+errorText(error));
    }
  };
  const refresh=()=>Promise.all([client.invalidateQueries({queryKey:["order-board",organizationId]}),client.invalidateQueries({queryKey:["order-board-store",organizationId]})]);
  const loadMore=()=>Promise.all(queries.filter(q=>q.hasNextPage).map(q=>q.fetchNextPage()));
  const instagramHandle=String(settings.data?.instagram_handle||"").replace(/^@/,"").trim();
  const instagramUrl=/^[a-zA-Z0-9._]{1,30}$/.test(instagramHandle)?"https://instagram.com/"+instagramHandle:null;

  return <section className="rounded-2xl border border-[#242a35] bg-[#0d1016] px-3 py-4 text-slate-100 sm:px-5 sm:py-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-bold tracking-tight sm:text-2xl">Pedidos</h2><p className="mt-0.5 text-xs text-slate-500">Acompanhamento de pedidos do cardápio, PDV e integrações</p></div>
      <button onClick={refresh} className={btn+" "+neutral}><RefreshCw className="h-4 w-4"/> Atualizar</button>
    </div>
    <div className="mb-3 grid gap-2 lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#262c39] bg-[#171b24] p-3">
        <input aria-label="Número da mesa" placeholder="N. Mesa + Enter p/ ver" value={tableInput} onChange={e=>setTableInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&setTableFilter(tableInput.trim())} className="min-w-0 flex-1 rounded-lg border border-[#353d50] bg-[#0e121b] px-3 py-2 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-cyan-400"/>
        <button onClick={()=>{setTableFilter("");onOpenPos();}} className={btn+" border-orange-500 bg-orange-500 text-white hover:bg-orange-600"}><UtensilsCrossed className="h-4 w-4"/>Mesas</button>
        {tableFilter && <button onClick={()=>{setTableFilter("");setTableInput("");}} className={btn+" "+neutral}><X className="h-3.5 w-3.5"/>Limpar mesa</button>}
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#262c39] bg-[#171b24] p-3 text-xs sm:grid-cols-5">
        <p className="text-slate-300"><span className="block font-semibold text-rose-400">Média de entrega</span><strong>{averages.delivery===null?"—":averages.delivery+" min"}</strong></p>
        <p className="text-slate-300"><span className="block font-semibold text-rose-400">Média de preparo</span><strong>{averages.prep===null?"—":averages.prep+" min"}</strong></p>
        <p className="text-slate-300"><span className="block font-semibold">Delivery</span><strong>{settings.data?.estimated_delivery_time||"—"}</strong></p>
        <p className="text-slate-300"><span className="block font-semibold">Retirada</span><strong>Não configurado</strong></p>
        <p className="text-rose-300"><span className="block font-semibold">Possíveis atrasos</span><strong>{possibleLate === null ? "—" : possibleLate}</strong></p>
      </div>
    </div>
    <div className="mb-3 flex flex-col gap-2 rounded-xl bg-[#171b24] p-3 shadow-sm ring-1 ring-[#2b3241]">
      <div className="flex flex-wrap gap-1.5">
        {periodList.map(p=><button key={p.value} aria-pressed={period===p.value} onClick={()=>setPeriod(p.value)} className={btn+" border-transparent "+(period===p.value?"bg-[#273248] text-white ring-1 ring-cyan-400/25":p.value==="scheduled"?"bg-amber-400/20 text-amber-200":"bg-[#26313e] text-slate-200")}>{p.value==="scheduled"&&<CalendarClock className="h-3.5 w-3.5"/>}{p.label}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Filtrar por tipo de pedido" value={type} onChange={e=>setType(e.target.value)} className="min-w-[145px] flex-1 rounded-lg border border-[#343c50] bg-[#0e121b] px-3 py-2 text-xs text-slate-100 sm:flex-none">
          {types.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <label className="relative min-w-[155px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filtrar por ID/nome" className="w-full rounded-lg border border-[#343c50] bg-[#0e121b] py-2 pl-8 pr-2 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-cyan-400"/></label>
        <button onClick={()=>setShowAdvanced(v=>!v)} aria-expanded={showAdvanced} className={btn+" "+neutral}><SlidersHorizontal className="h-3.5 w-3.5"/>Origem</button>
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={()=>setView("out")} className={btn+" border-transparent "+(view==="out"?"bg-sky-700 text-white":"bg-[#66aec8] text-white")}>Saiu ({counts.out_for_delivery})</button>
          <button onClick={()=>setView("history")} className={btn+" border-transparent "+(view==="history"?"bg-purple-700 text-white":"bg-[#cb72bb] text-white")}>Entregues ({counts.completed+counts.table_completed})</button>
          <button onClick={()=>setView("cancelled")} className={btn+" border-transparent "+(view==="cancelled"?"bg-red-700 text-white":"bg-[#eb9790] text-white")}>Cancelados ({counts.cancelled})</button>
          {counts.unknown>0 && <button onClick={()=>setView("unknown")} className={btn+" border-amber-300 bg-amber-100 text-amber-800"}>Sem status ({counts.unknown})</button>}
          {view!=="active"&&<button onClick={()=>setView("active")} className={btn+" border-transparent bg-[#e76b65] text-white"}><ArrowLeft className="h-3.5 w-3.5"/>Voltar</button>}
        </div>
      </div>
      {showAdvanced && <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2"><label className="text-xs font-semibold text-slate-300">Origem</label><select value={source} onChange={e=>setSource(e.target.value)} className="min-w-[170px] flex-1 rounded-lg border border-[#343c50] bg-[#0e121b] px-2 py-2 text-xs text-slate-100 sm:flex-none">{sources.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select><span className="text-[11px] text-slate-400">Pedidos do InstaDelivery são somente leitura.</span></div>}
    </div>
    {partialFailure.length>0&&<p role="alert" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">Não foi possível consultar todas as origens ({partialFailure.join(", ")}). Os resultados podem estar incompletos.</p>}
    {!canOperate&&!canPay&&!canCancel&&<p className="mb-3 rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-xs text-slate-300">Seu perfil tem acesso de consulta. Somente pessoas autorizadas podem alterar status, pagamentos e cancelamentos.</p>}
    {isLoading ? <div className="flex min-h-44 items-center justify-center text-sm text-slate-400"><RefreshCw className="mr-2 h-4 w-4 animate-spin"/>Carregando pedidos...</div> :
      <div className={"grid gap-3 "+(groups.length===3?"lg:grid-cols-3":"md:grid-cols-2")}>
        {groups.map(stage=>{
          const rows=scope.filter(order=>stage==="table_completed"?order.status==="completed"&&order.type==="table":order.status===stage&&(stage!=="completed"||order.type!=="table"));
          const meta=STATUS_META[stage];
          return <div key={stage} className="min-w-0 rounded-2xl border border-[#202633] bg-[#11151d] p-2.5">
            <h3 className={"sticky top-0 z-10 mb-2 rounded-xl px-3 py-2.5 text-center text-xs font-extrabold tracking-wider "+COLUMN_HEADS[stage]}>{meta.label} ({rows.length})</h3>
            <div className="space-y-2">
              {!rows.length&&<p className="px-1 py-8 text-center text-xs text-slate-400">{meta.empty}</p>}
              {rows.map(order=><OrderCard key={order.key} order={order} organizationId={organizationId} busy={busy} canOperate={canOperate} canPay={canPay} canCancelPermission={canCancel} onAdvance={advance} onAdvanceBatch={advanceBatch} onPaid={paid} onCancel={target=>{setCancelTarget(target);setCancelReason("");}} onOpenPos={onOpenPos} onCopy={copy} onPrint={print} onWhatsapp={whatsapp} instagramUrl={instagramUrl}/>)}
            </div>
          </div>;
        })}
      </div>}
    {!isLoading&& !hasRows && view==="active" && hasMore && <p className="mt-3 text-center text-xs text-slate-400">Há mais pedidos em páginas anteriores. Use “Exibir mais pedidos” para ampliar a consulta.</p>}
    {hasMore && <button disabled={queries.some(q=>q.isFetchingNextPage)} onClick={loadMore} className="mt-4 w-full rounded-lg bg-gradient-to-r from-cyan-600 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white transition hover:from-cyan-500 hover:to-fuchsia-500 disabled:opacity-50"> {queries.some(q=>q.isFetchingNextPage)?"Carregando...":"Exibir mais pedidos"} </button>}
    {!hasMore&&scope.length>0&&<p className="mt-3 text-center text-[11px] text-slate-400">{scope.length} pedido(s) no filtro atual.</p>}
    {cancelTarget&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setCancelTarget(null);}}>
      <div role="dialog" aria-modal="true" aria-label="Cancelar pedido" className="w-full max-w-md rounded-2xl border border-[#343b4c] bg-[#161a23] p-5 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between"><h3 className="text-base font-bold">Cancelar pedido #{cancelTarget.number}</h3><button onClick={()=>setCancelTarget(null)} aria-label="Fechar" className="p-2"><X className="h-4 w-4"/></button></div>
        <p className="mt-2 text-xs leading-5 text-slate-300">O cancelamento será registrado e não removerá o histórico. Pedidos já pagos precisam de conferência/estorno antes de cancelar.</p>
        <label className="mt-4 block text-xs font-semibold text-slate-200">Motivo obrigatório<textarea value={cancelReason} onChange={e=>setCancelReason(e.target.value)} maxLength={500} rows={3} placeholder="Informe o motivo do cancelamento..." className="mt-1 w-full rounded-lg border border-[#353d50] bg-[#0e121b] p-3 text-sm text-slate-100 placeholder:text-slate-500"/></label>
        <div className="mt-4 flex gap-2"><button disabled={busy!==""} onClick={cancel} className={btn+" flex-1 border-rose-600 bg-rose-600 text-white"}>Confirmar cancelamento</button><button onClick={()=>setCancelTarget(null)} className={btn+" "+neutral}>Voltar</button></div>
      </div>
    </div>}
  </section>;
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Check, ChevronDown, ChevronUp, ClipboardCopy, Clock3, Edit3, ExternalLink, MessageCircle, Printer, RefreshCw, ShoppingBag, XCircle } from "lucide-react";
import { STATUS_META, asArray, moneyBR, orderDateTime, orderTime } from "./orderBoardModel.mjs";

const BUTTON = "inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";
const typeName = { delivery:"DELIVERY", pickup:"RETIRADA", counter:"BALCÃO EXPRESS", table:"MESA", unknown:"MODALIDADE NÃO IDENTIFICADA" };
const methodLabel = method => String(method || "A conferir");
const itemOptions = (item) => (item.selected_complements || []).flatMap(group => (group.options || []).map(o => o.name)).join(", ");

export default function OrderCard({ order, organizationId, busy, canOperate, onAdvance, onPaid, onCancel, onOpenPos, onOpenKitchen, onCopy, onPrint, onWhatsapp, instagramUrl }) {
  const [expanded, setExpanded] = useState(false);
  const status = order.status === "completed" && order.type === "table" ? "table_completed" : order.status;
  const tone = STATUS_META[status] || STATUS_META.unknown;
  const isExternal = order.source === "insta";
  const readOnly = !canOperate || isExternal;
  const isBusy = busy === order.key;
  const externalDetails = useQuery({
    queryKey:["order-board-items", organizationId, order.externalId, order.id, order.storeId],
    enabled: expanded && isExternal && Boolean(order.externalId) && Boolean(organizationId),
    queryFn: async () => {
      const res = await base44.entities.OrderItem.filter({ organization_id: organizationId, order_id: order.externalId, ...(order.storeId != null ? { store_id: order.storeId } : {}) }, { sort: "item_index", limit: 100 });
      return asArray(res);
    },
    staleTime:60000,
  });
  const items = isExternal ? (externalDetails.data || []).map((entry,i) => ({
    id:entry.id || i, name:entry.description || "Produto",
    quantity:Number(entry.quantity||0), total:Number(entry.total_value||0),
    notes:"", selected_complements:[],
  })) : order.items;
  const canAdvance = order.source === "native"
    ? ["received","preparing","ready","out_for_delivery"].includes(order.status)
    : order.source === "pos" && (order.kitchenPending || (order.batches || []).some(b=>["received","preparing","ready"].includes(b.status)));
  const multipleActiveBatches = order.source === "pos" && !order.kitchenPending && (order.batches || []).filter(batch => ["received","preparing","ready"].includes(batch.status)).length > 1;
  const advanceLabel = multipleActiveBatches ? "Ver envios na fila" : order.source === "pos" && order.kitchenPending ? "Enviar à produção"
    : order.status === "received" ? "Aceitar" : order.status === "preparing" ? "Pronto"
    : order.status === "ready" && order.type === "delivery" ? "Saiu" : order.status === "ready" ? "Concluir"
    : order.status === "out_for_delivery" ? "Entregue" : "Avançar";
  const canCancel = order.source === "native" && ["received","preparing"].includes(order.status) && order.paymentState !== "paid";
  return <article data-order-key={order.key} className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-900 shadow-sm">
    <div className={"space-y-2 px-3 py-3 " + tone.card}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-slate-900">{typeName[order.type] || typeName.unknown}</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">{order.customer}</p>
        </div>
        <div className="shrink-0 text-right"><p className="text-[13px] font-bold">{moneyBR(order.total)}</p><p className="mt-0.5 text-[11px]">{orderTime(order.time)}</p></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
        <span className="font-mono font-semibold">ID: {order.number}</span>
        <span className="rounded bg-white/75 px-1.5 py-0.5 font-semibold">{order.sourceLabel}</span>
      </div>
      {order.table && <p className="text-[11px] font-semibold">{order.table}</p>}
      {order.district && <p className="line-clamp-2 text-[11px]">Bairro: {order.district}</p>}
      {order.address && <p className="line-clamp-2 text-[11px]">{order.address}</p>}
      {order.payment && <p className="line-clamp-2 text-[11px]"><strong>Pagamento:</strong> {methodLabel(order.payment)}</p>}
      {order.scheduled && <p className="flex items-center gap-1 text-[11px] font-semibold"><Clock3 className="h-3 w-3"/> Agendado: {orderDateTime(order.scheduled)}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {order.paymentState === "paid" && <span className="rounded-full bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white">Pago</span>}
        {order.paymentState === "pending" && <span className="rounded-full bg-white/75 px-2 py-1 text-[10px] font-medium text-slate-700">Pagamento pendente</span>}
        {order.paymentState === "unknown" && <span className="rounded-full bg-white/75 px-2 py-1 text-[10px] font-medium text-slate-700">Pagamento não verificado</span>}
        {isExternal && <span className="rounded-full bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white">Somente leitura</span>}
        {order.status === "unknown" && <span className="rounded bg-amber-200 px-2 py-1 text-[10px] font-semibold text-amber-900">Status: {String(order.rawStatus || "não mapeado")}</span>}
      </div>
      {!readOnly && <div className="flex flex-wrap gap-1.5 pt-1">
        {canAdvance && <button disabled={isBusy} onClick={() => multipleActiveBatches ? onOpenKitchen() : onAdvance(order)} className={BUTTON + " flex-1 border-sky-600 bg-sky-600 text-white hover:bg-sky-700"}>{isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin"/> : <Check className="h-3.5 w-3.5"/>}{advanceLabel}</button>}
        {order.source === "native" && order.paymentState !== "paid" && order.status !== "cancelled" && <button disabled={isBusy} onClick={() => onPaid(order)} className={BUTTON + " border-slate-400 bg-white/80 text-slate-800 hover:bg-white"}>Pago</button>}
        {canCancel && <button disabled={isBusy} onClick={() => onCancel(order)} title="Cancelar com motivo" className={BUTTON + " border-rose-300 bg-rose-100 text-rose-800"}><XCircle className="h-3.5 w-3.5"/>Cancelar</button>}
      </div>}
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {order.phone?.replace(/\D/g,"").length >= 10 && <button onClick={() => onWhatsapp(order)} className={BUTTON + " border-emerald-600 bg-emerald-600 text-white"}><MessageCircle className="h-3.5 w-3.5"/>Confirmar</button>}
        <button onClick={() => onCopy(order,items)} title="Copiar resumo do pedido" className={BUTTON + " border-slate-300 bg-white/80 text-slate-700"}><ClipboardCopy className="h-3.5 w-3.5"/>Link / resumo</button>
        <button onClick={() => onPrint(order,items)} className={BUTTON + " border-slate-300 bg-white/80 text-slate-700"}><Printer className="h-3.5 w-3.5"/>Imprimir</button>
        {order.source === "pos" && <button onClick={onOpenPos} className={BUTTON + " border-slate-300 bg-white/80 text-slate-700"}><Edit3 className="h-3.5 w-3.5"/>PDV</button>}
      </div>
    </div>
    <button aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)} className="flex w-full items-center justify-between border-t border-slate-200 bg-white px-3 py-3 text-left text-xs font-medium text-slate-800 hover:bg-slate-50">
      <span className="underline underline-offset-2">{expanded?"Ocultar detalhes":"Exibir detalhes"}</span>{expanded?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
    </button>
    {expanded && <div className="space-y-3 border-t border-slate-200 bg-white px-3 py-3 text-xs leading-relaxed">
      <div className="space-y-1 text-slate-700">
        <p><strong>Nome:</strong> {order.customer}</p>
        <p><strong>Data e hora:</strong> {orderDateTime(order.time)}</p>
        <p><strong>Origem:</strong> {order.sourceLabel}</p>
        {order.operator && <p><strong>Operador:</strong> {order.operator}</p>}
        {order.phone && <p><strong>Contato:</strong> {order.phone}</p>}
        {order.scheduled && <p><strong>Agendamento:</strong> {orderDateTime(order.scheduled)}</p>}
        {order.address && <p><strong>Endereço:</strong> {order.address}</p>}
        {order.notes && <p className="whitespace-pre-wrap break-words"><strong>Observações:</strong> {order.notes}</p>}
        {order.cancellationReason && <p className="text-rose-800"><strong>Motivo do cancelamento:</strong> {order.cancellationReason}</p>}
        {order.prepStartedAt && <p><strong>Preparo iniciado:</strong> {orderDateTime(order.prepStartedAt)}</p>}
        {order.readyAt && <p><strong>Pronto:</strong> {orderDateTime(order.readyAt)}</p>}
        {order.dispatchedAt && <p><strong>Saiu:</strong> {orderDateTime(order.dispatchedAt)}</p>}
        {order.completedAt && <p><strong>Concluído:</strong> {orderDateTime(order.completedAt)}</p>}
      </div>
      <div className="space-y-1 border-y border-slate-200 py-3">
        <div className="flex justify-between"><span>Itens</span><strong>{moneyBR(order.subtotal)}</strong></div>
        <div className="flex justify-between"><span>Taxa de entrega</span><span>{moneyBR(order.deliveryFee)}</span></div>
        <div className="flex justify-between"><span>Desconto</span><span>{moneyBR(order.discount)}</span></div>
        <div className="flex justify-between"><span>Acréscimo</span><span>{moneyBR(order.extraFee)}</span></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-sm"><strong>Total</strong><strong>{moneyBR(order.total)}</strong></div>
        <p className="text-[11px]">Forma de pagamento: <strong>{order.payment || "Não informada"}</strong></p>
      </div>
      <div>
        <h4 className="mb-2 text-xs font-bold">Itens do pedido</h4>
        {externalDetails.isLoading && <p className="text-slate-500">Carregando itens recebidos...</p>}
        {externalDetails.isError && <p role="alert" className="text-rose-700">Não foi possível consultar os itens desta integração.</p>}
        {!items.length && !externalDetails.isLoading && !externalDetails.isError && <p className="text-slate-500">Nenhum item detalhado disponível.</p>}
        <div className="space-y-2">
          {items.map((item,index)=><div key={item.id||index} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex justify-between gap-2"><span className="font-semibold">{item.quantity}× {item.name}</span><span className="shrink-0 font-medium">{moneyBR(item.total)}</span></div>
            {itemOptions(item) && <p className="mt-1 pl-3 text-slate-600">{itemOptions(item)}</p>}
            {item.notes && <p className="mt-1 pl-3 text-slate-600">{item.notes}</p>}
          </div>)}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
        {order.source==="pos" && <button onClick={onOpenPos} className={BUTTON + " border-slate-300 text-slate-700"}><ShoppingBag className="h-3.5 w-3.5"/>Abrir PDV para adicionar item</button>}
        {order.phone?.replace(/\D/g,"").length>=10 && order.status==="completed" && <button onClick={() => onWhatsapp(order,true)} className={BUTTON + " border-amber-300 bg-amber-100 text-amber-900"}>Solicitar avaliação</button>}
        {instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer" className={BUTTON + " border-fuchsia-200 bg-fuchsia-100 text-fuchsia-900"}><ExternalLink className="h-3.5 w-3.5"/>Instagram</a>}
      </div>
      {isExternal && <p className="rounded-lg bg-slate-100 px-3 py-2 text-[11px] text-slate-600">Pedido importado: alterações de status e pagamento devem ser feitas no InstaDelivery até existir integração de escrita autorizada.</p>}
    </div>}
  </article>;
}

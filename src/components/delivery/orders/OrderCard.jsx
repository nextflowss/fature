import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Check, ChevronDown, ChevronUp, ClipboardCopy, Clock3, Edit3, ExternalLink, MessageCircle, Printer, RefreshCw, ShoppingBag, XCircle } from "lucide-react";
import { asArray, moneyBR, orderDateTime, orderTime } from "./orderBoardModel.mjs";

const BUTTON = "inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";
const typeName = { delivery:"DELIVERY", pickup:"RETIRADA", counter:"BALCÃO EXPRESS", table:"MESA", unknown:"MODALIDADE NÃO IDENTIFICADA" };
const CARD_TONES = {
  received: "border-l-4 border-l-amber-400 bg-[#211b12]",
  preparing: "border-l-4 border-l-blue-400 bg-[#121d30]",
  ready: "border-l-4 border-l-emerald-400 bg-[#12251e]",
  out_for_delivery: "border-l-4 border-l-cyan-400 bg-[#14232b]",
  completed: "border-l-4 border-l-violet-400 bg-[#22192b]",
  table_completed: "border-l-4 border-l-fuchsia-400 bg-[#251a28]",
  cancelled: "border-l-4 border-l-rose-400 bg-[#2a181d]",
  unknown: "border-l-4 border-l-slate-400 bg-[#1a1f2a]",
};
const batchStatusLabel = { received: "Recebido", preparing: "Em preparo", ready: "Pronto", completed: "Servido" };
const batchActionLabel = { received: "Iniciar preparo", preparing: "Marcar pronto", ready: "Marcar servido" };
const methodLabel = method => String(method || "A conferir");
const itemOptions = (item) => (item.selected_complements || []).flatMap(group => (group.options || []).map(o => o.name)).join(", ");

export default function OrderCard({ order, organizationId, busy, canOperate, canPay=false, canCancelPermission=false, onAdvance, onAdvanceBatch, onPaid, onCancel, onOpenPos, onCopy, onPrint, onWhatsapp, instagramUrl }) {
  const [expanded, setExpanded] = useState(false);
  const status = order.status === "completed" && order.type === "table" ? "table_completed" : order.status;
  const tone = CARD_TONES[status] || CARD_TONES.unknown;
  const isExternal = order.source === "insta";
  const readOnly = (!canOperate&&!canPay&&!canCancelPermission) || isExternal;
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
  const advanceLabel = multipleActiveBatches ? "Gerenciar envios" : order.source === "pos" && order.kitchenPending ? "Enviar à produção"
    : order.status === "received" ? "Aceitar" : order.status === "preparing" ? "Pronto"
    : order.status === "ready" && order.type === "delivery" ? "Saiu" : order.status === "ready" ? "Concluir"
    : order.status === "out_for_delivery" ? "Entregue" : "Avançar";
  const canCancel = order.source === "native" && ["received","preparing"].includes(order.status) && order.paymentState !== "paid";
  return <article data-order-key={order.key} className="min-w-0 overflow-hidden rounded-xl border border-[#333a49] bg-[#151922] text-slate-100 shadow-lg shadow-black/20">
    <div className={"space-y-2 px-3 py-3 " + tone}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-slate-100">{typeName[order.type] || typeName.unknown}</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-slate-100">{order.customer}</p>
        </div>
        <div className="shrink-0 text-right"><p className="text-[13px] font-bold">{moneyBR(order.total)}</p><p className="mt-0.5 text-[11px]">{orderTime(order.time)}</p></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
        <span className="font-mono font-semibold">{order.ticketNumber ? `Senha ${order.ticketNumber} · ` : ""}ID: {order.number}</span>
        <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold text-slate-300">{order.sourceLabel}</span>
      </div>
      {order.table && <p className="text-[11px] font-semibold">{order.table}</p>}
      {order.district && <p className="line-clamp-2 text-[11px]">Bairro: {order.district}</p>}
      {order.address && <p className="line-clamp-2 text-[11px]">{order.address}</p>}
      {order.payment && <p className="line-clamp-2 text-[11px]"><strong>Pagamento:</strong> {methodLabel(order.payment)}</p>}
      {order.scheduled && <p className="flex items-center gap-1 text-[11px] font-semibold"><Clock3 className="h-3 w-3"/> Agendado: {orderDateTime(order.scheduled)}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {order.paymentState === "paid" && <span className="rounded-full bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white">Pago</span>}
        {order.paymentState === "pending" && <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-300">Pagamento pendente</span>}
        {order.paymentState === "unknown" && <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-300">Pagamento não verificado</span>}
        {isExternal && <span className="rounded-full bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white">Somente leitura</span>}
        {order.status === "unknown" && <span className="rounded bg-amber-200 px-2 py-1 text-[10px] font-semibold text-amber-900">Status: {String(order.rawStatus || "não mapeado")}</span>}
      </div>
      {!readOnly && <div className="flex flex-wrap gap-1.5 pt-1">
        {canOperate&&canAdvance && <button disabled={isBusy} onClick={() => multipleActiveBatches ? setExpanded(true) : onAdvance(order)} className={BUTTON + " flex-1 border-sky-600 bg-sky-600 text-white hover:bg-sky-700"}>{isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin"/> : <Check className="h-3.5 w-3.5"/>}{advanceLabel}</button>}
        {canPay&&order.source === "native" && order.paymentState !== "paid" && order.status !== "cancelled" && <button disabled={isBusy} onClick={() => onPaid(order)} className={BUTTON + " border-[#454f62] bg-white/10 text-slate-100 hover:bg-white/20"}>Pago</button>}
        {canCancelPermission&&canCancel && <button disabled={isBusy} onClick={() => onCancel(order)} title="Cancelar com motivo" className={BUTTON + " border-rose-400/40 bg-rose-400/10 text-rose-200"}><XCircle className="h-3.5 w-3.5"/>Cancelar</button>}
      </div>}
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {order.phone?.replace(/\D/g,"").length >= 10 && <button onClick={() => onWhatsapp(order)} className={BUTTON + " border-emerald-600 bg-emerald-600 text-white"}><MessageCircle className="h-3.5 w-3.5"/>Confirmar</button>}
        <button onClick={() => onCopy(order,items)} title="Copiar resumo do pedido" className={BUTTON + " border-[#454f62] bg-white/10 text-slate-200 hover:bg-white/15"}><ClipboardCopy className="h-3.5 w-3.5"/>Link / resumo</button>
        <button onClick={() => onPrint(order,items)} className={BUTTON + " border-[#454f62] bg-white/10 text-slate-200 hover:bg-white/15"}><Printer className="h-3.5 w-3.5"/>Imprimir</button>
        {order.source === "pos" && <button onClick={onOpenPos} className={BUTTON + " border-[#454f62] bg-white/10 text-slate-200 hover:bg-white/15"}><Edit3 className="h-3.5 w-3.5"/>PDV</button>}
      </div>
    </div>
    <button aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)} className="flex w-full items-center justify-between border-t border-[#303744] bg-[#151922] px-3 py-3 text-left text-xs font-medium text-slate-300 hover:bg-[#1d2431]">
      <span className="underline underline-offset-2">{expanded?"Ocultar detalhes":"Exibir detalhes"}</span>{expanded?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
    </button>
    {expanded && <div className="space-y-3 border-t border-[#303744] bg-[#151922] px-3 py-3 text-xs leading-relaxed">
      {order.source === "pos" && ((order.batches || []).length > 0 || order.kitchenPending) && <section className="space-y-2 rounded-xl border border-cyan-400/20 bg-cyan-400/[0.04] p-3" aria-label="Envios desta comanda">
        <h4 className="text-xs font-semibold text-cyan-200">Envios para preparo</h4>
        <p className="text-[11px] text-slate-400">Cada envio pode estar em uma etapa diferente. Movimente somente os itens do envio selecionado.</p>
        {order.kitchenPending && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/20 bg-amber-400/10 p-2">
          <span className="text-[11px] text-amber-200">Esta comanda possui itens novos ainda não enviados.</span>
          {canOperate && <button disabled={isBusy} onClick={() => onAdvance(order)} className={BUTTON + " border-amber-400/40 bg-amber-400/20 text-amber-100"}>Enviar novos itens</button>}
        </div>}
        {(order.batches || []).map((batch, index) => <div key={batch.id || index} className="space-y-2 rounded-lg border border-[#353d4f] bg-[#1b202b] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Envio {index + 1}</span>
            <span className="rounded-md bg-white/10 px-2 py-1 text-[11px] text-slate-200">{batchStatusLabel[batch.status] || "Etapa desconhecida"}</span>
          </div>
          <ul className="space-y-1 text-slate-300">
            {(batch.items || []).map((item, itemIndex) => <li key={itemIndex} className="text-[11px]">
              {item.quantity}× {item.name}
              {(item.selected_complements || []).map((group, groupIndex) => <p key={groupIndex} className="pl-3 text-slate-400">{group.group_name}: {(group.options || []).map(option => option.name).join(", ")}</p>)}
              {item.notes && <p className="pl-3 italic text-slate-400">Obs.: {item.notes}</p>}
            </li>)}
          </ul>
          {batch.notes && <p className="text-[11px] text-slate-400">Observações: {batch.notes}</p>}
          {canOperate && batchActionLabel[batch.status] && <button disabled={isBusy || !batch.id} onClick={() => onAdvanceBatch(order, batch)} className={BUTTON + " w-full border-cyan-400/30 bg-cyan-400/10 text-cyan-100 hover:bg-cyan-400/20"}>{isBusy ? "Salvando..." : batchActionLabel[batch.status]}</button>}
        </div>)}
      </section>}
      <div className="space-y-1 text-slate-300">
        <p><strong>Nome:</strong> {order.customer}</p>
        <p><strong>Data e hora:</strong> {orderDateTime(order.time)}</p>
        <p><strong>Origem:</strong> {order.sourceLabel}</p>
        {order.operator && <p><strong>Operador:</strong> {order.operator}</p>}
        {order.phone && <p><strong>Contato:</strong> {order.phone}</p>}
        {order.scheduled && <p><strong>Agendamento:</strong> {orderDateTime(order.scheduled)}</p>}
        {order.address && <p><strong>Endereço:</strong> {order.address}</p>}
        {order.notes && <p className="whitespace-pre-wrap break-words"><strong>Observações:</strong> {order.notes}</p>}
        {order.cancellationReason && <p className="text-rose-300"><strong>Motivo do cancelamento:</strong> {order.cancellationReason}</p>}
        {order.prepStartedAt && <p><strong>Preparo iniciado:</strong> {orderDateTime(order.prepStartedAt)}</p>}
        {order.readyAt && <p><strong>Pronto:</strong> {orderDateTime(order.readyAt)}</p>}
        {order.dispatchedAt && <p><strong>Saiu:</strong> {orderDateTime(order.dispatchedAt)}</p>}
        {order.completedAt && <p><strong>Concluído:</strong> {orderDateTime(order.completedAt)}</p>}
      </div>
      <div className="space-y-1 border-y border-[#343b4b] py-3">
        <div className="flex justify-between"><span>Itens</span><strong>{moneyBR(order.subtotal)}</strong></div>
        <div className="flex justify-between"><span>Taxa de entrega</span><span>{moneyBR(order.deliveryFee)}</span></div>
        <div className="flex justify-between"><span>Desconto</span><span>{moneyBR(order.discount)}</span></div>
        <div className="flex justify-between"><span>Acréscimo</span><span>{moneyBR(order.extraFee)}</span></div>
        <div className="flex justify-between border-t border-[#343b4b] pt-1 text-sm"><strong>Total</strong><strong>{moneyBR(order.total)}</strong></div>
        <p className="text-[11px]">Forma de pagamento: <strong>{order.payment || "Não informada"}</strong></p>
      </div>
      <div>
        <h4 className="mb-2 text-xs font-bold">Itens do pedido</h4>
        {externalDetails.isLoading && <p className="text-slate-400">Carregando itens recebidos...</p>}
        {externalDetails.isError && <p role="alert" className="text-rose-300">Não foi possível consultar os itens desta integração.</p>}
        {!items.length && !externalDetails.isLoading && !externalDetails.isError && <p className="text-slate-400">Nenhum item detalhado disponível.</p>}
        <div className="space-y-2">
          {items.map((item,index)=><div key={item.id||index} className="rounded-lg border border-[#353d4f] bg-[#1b202b] px-3 py-2">
            <div className="flex justify-between gap-2"><span className="font-semibold">{item.quantity}× {item.name}</span><span className="shrink-0 font-medium">{moneyBR(item.total)}</span></div>
            {itemOptions(item) && <p className="mt-1 pl-3 text-slate-400">{itemOptions(item)}</p>}
            {item.notes && <p className="mt-1 pl-3 text-slate-400">{item.notes}</p>}
          </div>)}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-[#353d4f] pt-3">
        {order.source==="pos" && <button onClick={onOpenPos} className={BUTTON + " border-[#454f62] bg-white/5 text-slate-200"}><ShoppingBag className="h-3.5 w-3.5"/>Abrir PDV para adicionar item</button>}
        {order.phone?.replace(/\D/g,"").length>=10 && order.status==="completed" && <button onClick={() => onWhatsapp(order,true)} className={BUTTON + " border-amber-400/40 bg-amber-400/10 text-amber-200"}>Solicitar avaliação</button>}
        {instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer" className={BUTTON + " border-fuchsia-400/40 bg-fuchsia-400/10 text-fuchsia-200"}><ExternalLink className="h-3.5 w-3.5"/>Instagram</a>}
      </div>
      {isExternal && <p className="rounded-lg border border-slate-600/30 bg-[#202635] px-3 py-2 text-[11px] text-slate-300">Pedido importado: alterações de status e pagamento devem ser feitas no InstaDelivery até existir integração de escrita autorizada.</p>}
    </div>}
  </article>;
}

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { RefreshCw, ShoppingBag, Truck, Store, Phone, MapPin, X, Clock, CheckCircle2, ChefHat, Package } from "lucide-react";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const statusConfig = {
  received: { label: "Recebido", icon: Clock, tone: "border-amber-400/25 bg-amber-400/10 text-amber-200" },
  preparing: { label: "Em preparação", icon: ChefHat, tone: "border-cyan-400/25 bg-cyan-400/10 text-cyan-200" },
  ready: { label: "Pronto", icon: Package, tone: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" },
  out_for_delivery: { label: "Saiu para entrega", icon: Truck, tone: "border-sky-400/25 bg-sky-400/10 text-sky-200" },
  completed: { label: "Concluído", icon: CheckCircle2, tone: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" },
  cancelled: { label: "Cancelado", icon: X, tone: "border-rose-400/25 bg-rose-400/10 text-rose-200" },
};

const nextStatus = {
  received: "preparing",
  preparing: "ready",
  ready: "completed",
  out_for_delivery: "completed",
};

export default function NativeOrdersPanel({ selectedOrganization, currentUser }) {
  const [filter, setFilter] = useState("active");

  const query = useQuery({
    queryKey: ["native-orders", selectedOrganization],
    enabled: Boolean(selectedOrganization),
    queryFn: async () => {
      const res = await base44.entities.NativeOrder.filter(
        { organization_id: selectedOrganization },
        { sort: "-created_date", limit: 200 }
      );
      return Array.isArray(res) ? res : (res.items || []);
    },
    staleTime: 30000,
    refetchInterval: 30000,
  });

  useEffect(() => {
    const unsub = base44.entities.NativeOrder.subscribe(() => query.refetch());
    return unsub;
  }, []);

  const orders = useMemo(() => {
    const rows = query.data || [];
    if (filter === "active") return rows.filter((o) => ["received", "preparing", "ready", "out_for_delivery"].includes(o.status));
    if (filter === "today") {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
      return rows.filter((o) => String(o.created_date || "").slice(0, 10) === today);
    }
    return rows;
  }, [query.data, filter]);

  const counts = useMemo(() => {
    const rows = query.data || [];
    return {
      received: rows.filter((o) => o.status === "received").length,
      preparing: rows.filter((o) => o.status === "preparing").length,
      ready: rows.filter((o) => o.status === "ready").length,
      total: rows.length,
    };
  }, [query.data]);

  const advanceStatus = async (order) => {
    if (currentUser?.role !== "admin" || !nextStatus[order.status]) return;
    try {
      const response = await base44.functions.invoke("manageKitchen", { action: "advance", source: "native", id: order.id, organization_id: selectedOrganization, expected_status: order.status });
      if (!response.data?.ok) throw new Error(response.data?.error || "Não foi possível atualizar.");
      query.refetch();
    } catch (e) {
      console.error("native_order_status_update_failed", e);
    }
  };

  const cancelOrder = async (order) => {
    if (currentUser?.role !== "admin") return;
    const reason = window.prompt("Informe o motivo do cancelamento:");
    if (!reason || reason.trim().length < 3) return;
    try {
      const response = await base44.functions.invoke("manageBoardOrder", { action: "cancel", id: order.id, organization_id: selectedOrganization, expected_status: order.status, reason });
      if (!response.data?.ok) throw new Error(response.data?.error || "Não foi possível cancelar.");
      query.refetch();
    } catch (e) {
      console.error("native_order_cancel_failed", e);
    }
  };

  if (query.isLoading) return <div className="flex min-h-[300px] items-center justify-center"><RefreshCw className="h-6 w-6 animate-spin text-cyan-300" /></div>;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-white">Pedidos do cardápio online</h2>
            <p className="mt-1 text-sm text-slate-500">Pedidos recebidos pelo seu cardápio digital próprio.</p>
          </div>
          <div className="flex gap-2">
            {[{ key: "active", label: "Ativos" }, { key: "today", label: "Hoje" }, { key: "all", label: "Todos" }].map((opt) => (
              <button key={opt.key} onClick={() => setFilter(opt.key)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${filter === opt.key ? "bg-cyan-400/15 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04]"}`}>{opt.label}</button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            { label: "Recebidos", count: counts.received, tone: "border-amber-400/20 bg-amber-400/[0.06] text-amber-200" },
            { label: "Em preparação", count: counts.preparing, tone: "border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-200" },
            { label: "Prontos", count: counts.ready, tone: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200" },
            { label: "Total", count: counts.total, tone: "border-white/10 bg-white/[0.035] text-slate-300" },
          ].map((card) => (
            <div key={card.label} className={`rounded-xl border p-3 ${card.tone}`}>
              <p className="text-xs font-semibold">{card.label}</p>
              <p className="mt-1 text-2xl font-bold">{card.count}</p>
            </div>
          ))}
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
          <ShoppingBag className="mb-3 h-8 w-8 text-slate-600" />
          <p className="font-semibold text-slate-200">Nenhum pedido no momento</p>
          <p className="mt-1 text-sm text-slate-500">Compartilhe o link do seu cardápio para começar a receber pedidos.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const cfg = statusConfig[order.status] || statusConfig.received;
            const StatusIcon = cfg.icon;
            return (
              <div key={order.id} className="rounded-2xl border border-white/8 bg-white/[0.035] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-mono text-sm font-bold text-white">{order.ticket_number ? `Senha ${order.ticket_number} · ` : ""}#{String(order.id).slice(-6).toUpperCase()}</p>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cfg.tone}`}>
                        <StatusIcon className="h-3 w-3" />{cfg.label}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-200">{order.customer_name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{dateTime.format(new Date(order.created_date))}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-lg font-bold text-emerald-300">{money.format(Number(order.total || 0))}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{order.payment_method}</p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${order.fulfillment_type === "delivery" ? "border-violet-400/20 bg-violet-400/10 text-violet-200" : "border-cyan-400/20 bg-cyan-400/10 text-cyan-200"}`}>
                    {order.fulfillment_type === "table" ? <Store className="h-3 w-3" /> : order.fulfillment_type === "delivery" ? <Truck className="h-3 w-3" /> : <Store className="h-3 w-3" />}
                    {order.fulfillment_type === "table" ? "Mesa "+(order.table_label||"não identificada") : order.fulfillment_type === "delivery" ? "Delivery" : "Retirada"}
                  </span>
                  {order.customer_phone&&<span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{order.customer_phone}</span>}
                  {order.fulfillment_type === "delivery" && order.address_street && (
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{order.address_street}, {order.address_number}</span>
                  )}
                </div>

                <div className="mt-3 border-t border-white/5 pt-3">
                  <div className="space-y-1">
                    {(order.items || []).map((item, i) => (
                      <div key={i} className="space-y-1 rounded-lg px-1 py-1.5">
                        <div className="flex justify-between gap-2 text-sm"><span className="text-slate-300">{item.quantity}× {item.name}</span><span className="text-slate-400">{money.format(Number(item.total || 0))}</span></div>
                        {(item.selected_complements || []).map((group, index) => <p key={index} className="pl-3 text-xs text-slate-500">{group.group_name}: {(group.options || []).map(o => o.name).join(", ")}</p>)}
                        {item.notes && <p className="pl-3 text-xs italic text-slate-500">Obs.: {item.notes}</p>}
                      </div>
                    ))}
                  </div>
                </div>

                {order.notes && <p className="mt-2 rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-slate-400">Obs: {order.notes}</p>}

                <div className="mt-3 flex gap-2">
                  {currentUser?.role === "admin" && nextStatus[order.status] && (
                    <button onClick={() => advanceStatus(order)} className="flex-1 rounded-xl bg-cyan-300 px-3 py-2 text-xs font-bold text-black">
                      {order.status === "ready" && order.fulfillment_type === "delivery" ? "Saiu para entrega" : "Avançar para " + statusConfig[nextStatus[order.status]].label}
                    </button>
                  )}
                  {currentUser?.role === "admin" && ["received", "preparing"].includes(order.status) && order.payment_status !== "paid" && (
                    <button onClick={() => cancelOrder(order)} className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-3 py-2 text-xs font-bold text-rose-300">
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
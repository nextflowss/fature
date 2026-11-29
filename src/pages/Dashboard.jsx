import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronRight, Clock3, Database, Instagram, LayoutDashboard, Menu,
  MessageCircle, Package, PlugZap, RefreshCw, ShoppingBag, Store, Truck, CalendarDays,
  Users, WalletCards, LogOut, X, Target, Monitor, Receipt, Bot
} from "lucide-react";

import { base44 } from "@/api/base44Client";
import { queryClientInstance } from "@/lib/query-client";
import {activeSubscriptions, getClientNetworkHints, needsCoreData, sectionDataKey, shouldWarmSection} from "@/components/delivery/performance/sectionLoadModel.mjs";
import {prefetchSectionData} from "@/components/delivery/performance/prefetchSectionData.mjs";
import LoadingState from "@/components/delivery/performance/LoadingState";
import AppLoadBoundary from "@/components/delivery/performance/AppLoadBoundary";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { createAnalyticsPanels } from "@/components/delivery/AnalyticsPanels";
import { createOrdersPanel } from "@/components/delivery/OrdersPanel";
import { createGoalsPanel } from "@/components/delivery/GoalsPanel";
import QuickNavSearch from "@/components/delivery/QuickNavSearch";
const OrdersWorkspace = lazy(() => import("@/components/delivery/OrdersWorkspace"));
import { createOverviewPanel } from "@/components/delivery/OverviewPanel";
import { createIntegrationPanel } from "@/components/delivery/IntegrationPanel";
import { createFinancePanel } from "@/components/delivery/FinancePanel";
const ProductsPanel = lazy(() => import("@/components/delivery/ProductsPanel"));
const StorePanel = lazy(() => import("@/components/delivery/StorePanel"));
import SettingsErrorBoundary from "@/components/delivery/store/SettingsErrorBoundary";
const NexPanel = lazy(() => import("@/components/delivery/nex/NexPanel"));
const IntegrationsWorkspace = lazy(() => import("@/components/delivery/IntegrationsWorkspace"));
const NativeOrdersPanel = lazy(() => import("@/components/delivery/NativeOrdersPanel"));
const PosPanel = lazy(() => import("@/components/delivery/PosPanel"));
const PosReportPanel = lazy(() => import("@/components/delivery/PosReportPanel"));
const KitchenPanel = lazy(() => import("@/components/delivery/kitchen/KitchenPanel"));
const ServiceRequestsPanel = lazy(() => import("@/components/delivery/store/ServiceRequestsPanel"));

// Shared with React.lazy above: a sidebar hover may warm the selected module,
// without loading all POS, catalog, kitchen and Nex code on dashboard startup.
const sectionModules = {
  orders: () => import("@/components/delivery/OrdersWorkspace"),
  pos: () => import("@/components/delivery/PosPanel"),
  products: () => import("@/components/delivery/ProductsPanel"),
  store: () => import("@/components/delivery/StorePanel"),
  nex: () => import("@/components/delivery/nex/NexPanel"),
  integration: () => import("@/components/delivery/IntegrationsWorkspace"),
  pos_report: () => import("@/components/delivery/PosReportPanel"),
  kitchen: () => import("@/components/delivery/kitchen/KitchenPanel"),
  appointments: () => import("@/components/delivery/store/ServiceRequestsPanel"),
};

// Stable fallback: independent pages must not rebuild historical arrays on
// every keystroke, modal toggle or real-time update in their own components.
const EMPTY_CORE_DATA = Object.freeze({
  stores: [], orders: [], customers: [], items: [], payments: [], events: [],
  history: [], snapshots: [], payables: [], goals: [], credentials: [],
});

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit"
});
// Intl formatter initialization is expensive on mobile; reuse between thousands
// of order/payment rows instead of constructing a formatter for each item.
const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
});
const hourKeyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23"
});
const dayKey = (value) => {
  if (!value) return "";
  try {
    return dateKeyFormatter.format(new Date(value));
  } catch { return ""; }
};
const safeDate = (value) => {
  try { return dateTime.format(new Date(value)); } catch { return "—"; }
};
const hourKey = (value) => {
  try {
    return Number(hourKeyFormatter.format(new Date(value)));
  } catch { return -1; }
};
const maskPhone = (value = "") => {
  const digits = String(value).replace(/\D/g, "");
  if (digits.length < 10) return value || "—";
  const local = digits.slice(-11);
  return local.length === 11
    ? `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
    : `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
};
const maskDocument = (value = "") => {
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "—";
  return `***.${digits.slice(-6, -3)}.${digits.slice(-3)}-**`;
};
const isCancelled = (order) => order?._operational?.state === "cancelled" || Number(order?.status) === 4 || /cancel/i.test(String(order?.status_label || ""));
const orderStatusLabel = (status, label) => {
  const known = { 1: "Recebido", 2: "Aceito / em preparação", 3: "Pronto", 4: "Cancelado" };
  return known[Number(status)] || label || `Status ${status ?? "—"}`;
};
const orderHasDeliveryAddress = (order) => {
  const raw = order?.raw_last_payload || {};
  return Boolean(
    raw.logradouro_destinatario || raw.bairro_destinatario || raw.cep_destinatario
    || raw.endereco_destinatario || raw.address || Number(order?.delivery_fee || 0) > 0
  );
};
const orderFulfillmentType = (order) => {
  const raw = order?.raw_last_payload || {};
  const origin = Number(order?.origin);
  const name = String(order?.customer_name || raw.nome_destinatario || "").trim();
  const phone = String(order?.customer_phone || raw.telefone_destinatario || "").replace(/\D/g, "");
  const notes = String(order?.notes || raw.observacoes_venda || "");
  const explicitTable = Boolean(
    raw.mesa || raw.numero_mesa || raw.id_mesa || raw.mesa_id || raw.comanda
    || /(^|\b)mesa\s*\d*\b/i.test(`${name} ${notes}`)
  );
  if (["delivery", "pickup", "counter_express", "table"].includes(raw._fulfillment_type)) return raw._fulfillment_type;
  if (explicitTable) return "table";
  if (orderHasDeliveryAddress(order)) return "delivery";
  if (origin === 2 && (/balc[aã]o\s*express/i.test(name) || phone === "11111111111")) return "counter_express";
  if (origin === 1) return "pickup";
  if (origin === 2 && (order?.scheduled_for || raw.agendamento || /retir|viagem/i.test(notes))) return "pickup";
  if (origin === 2 && (name || phone)) return "pickup";
  return "unknown";
};
const orderFulfillmentLabel = (order) => ({
  delivery: "Delivery",
  pickup: "Retirada balcão",
  counter_express: "Balcão Express",
  table: "Mesa",
  unknown: "Não identificado",
}[orderFulfillmentType(order)] || "Não identificado");
const orderServiceType = (order) => orderFulfillmentType(order) === "delivery"
  ? "delivery"
  : ["pickup", "counter_express", "table"].includes(orderFulfillmentType(order))
    ? "pickup"
    : "unknown";
const operationalLabels = {
  received: "Recebido",
  preparing: "Aceito / em preparação",
  ready: "Pronto",
  out_for_delivery: "Pronto",
  completed: "Pronto",
  cancelled: "Cancelado",
  awaiting_confirmation: "Aguardando confirmação",
};
const operationalRank = {
  received: 1,
  preparing: 2,
  ready: 3,
  out_for_delivery: 4,
  completed: 5,
  cancelled: 6,
  awaiting_confirmation: 0,
};
const minutesSince = (value) => {
  if (!value) return Infinity;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Math.max(0, (Date.now() - time) / 60000) : Infinity;
};
const operationalStateFromSource = (order, snapshot = null, events = [], history = []) => {
  const candidates = [
    ...events
      .filter((event) => String(event.order_id) === String(order.order_id) && event.processing_status !== "error")
      .map((event) => ({ status: event.status, state: Number(event.status) === 4 ? "cancelled" : null, at: event.received_at })),
    ...history
      .filter((entry) => String(entry.order_id) === String(order.order_id))
      .map((entry) => ({ status: entry.status, state: entry.operational_state || (Number(entry.status) === 4 ? "cancelled" : null), at: entry.event_at })),
    ...(snapshot ? [{ status: snapshot.source_status, state: snapshot.operational_state, at: snapshot.last_source_event_at }] : []),
  ].filter((entry) => Number.isFinite(Number(entry.status)) || entry.state);
  candidates.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  const latestSource = candidates[candidates.length - 1] || null;
  const rawPayloadStatus = Number(order?.raw_last_payload?.status);
  const sourceStatus = Number(
    latestSource?.status
    ?? (Number.isFinite(rawPayloadStatus) ? rawPayloadStatus : undefined)
    ?? order.status
  );
  // Status is derived from the newest event itself. Snapshot state must not
  // freeze an older transition (for example Cancelado -> Pronto).
  const latestStatus = Number(latestSource?.status);
  const resolvedOperationalState = Number.isFinite(latestStatus)
    ? (latestStatus === 4 ? "cancelled" : null)
    : (latestSource?.state || null);
  const latestAt = latestSource?.at || order.last_event_at || order.sold_at;
  let state = resolvedOperationalState;
  let confidence = "confirmed";
  let reason = "último status recebido diretamente do webhook";

  if (!state) {
    if (sourceStatus === 1) state = "received";
    else if (sourceStatus === 2) state = "preparing";
    else if (sourceStatus === 3) {
      state = "ready";
      reason = "status 3 recebido do webhook; no Next Delivery, Pronto é o estado final";
    } else if (sourceStatus === 4) state = "cancelled";
    else {
      state = "awaiting_confirmation";
      confidence = "uncertain";
      reason = "código de status não mapeado";
    }
  }

  const age = minutesSince(latestAt);
  const needsUpdate = state === "awaiting_confirmation";
  const attentionType = state === "awaiting_confirmation" ? "unknown_status" : null;
  const label = operationalLabels[state] || orderStatusLabel(sourceStatus, order.status_label);
  return { state, label, confidence, reason, sourceStatus, latestAt, rank: operationalRank[state] || 0, needsUpdate, attentionType, ageMinutes: age }; 
};
const orderStatusDisplay = (order) => order?._operational?.label || orderStatusLabel(order?.status, order?.status_label);
const orderAddress = (order) => {
  const raw = order?.raw_last_payload || {};
  return [
    raw.logradouro_destinatario || raw.endereco_destinatario,
    raw.numero_destinatario,
    raw.bairro_destinatario,
    raw.cidade,
  ].filter(Boolean).join(", ") || "—";
};
const paymentMethodLabels = {
  "01": "Dinheiro",
  "02": "Cheque",
  "03": "Cartão de crédito",
  "04": "Cartão de débito",
  "05": "Crédito da loja",
  "10": "Vale alimentação",
  "11": "Vale refeição",
  "12": "Vale presente",
  "13": "Vale combustível",
  "14": "Duplicata mercantil",
  "15": "Boleto bancário",
  "16": "Depósito bancário",
  "17": "PIX",
  "18": "Transferência / carteira digital",
  "19": "Fidelidade / cashback / crédito virtual",
  "90": "Sem pagamento",
  "99": "Outros",
};
const paymentMethodLabel = (code) => {
  const raw = String(code ?? "").trim();
  if (!raw || raw === "unknown") return "Forma não enviada pelo webhook";
  const normalized = /^\d+$/.test(raw) ? raw.padStart(2, "0") : raw;
  return paymentMethodLabels[normalized] || `Método ${raw}`;
};
const originLabels = {
  "1": "Cardápio online",
  "2": "PDV / lançamento manual",
  "99": "Teste / origem não mapeada",
};
const orderOriginKey = (order) => order?.marketplace_id
  ? `marketplace:${order.marketplace_id}`
  : `origin:${String(order?.origin ?? "unknown")}`;
const orderOriginLabel = (order) => {
  if (order?.marketplace_id) return `Marketplace ${order.marketplace_id}`;
  if (order?.raw_last_payload?._imported_pdf) return "Relatório InstaDelivery";
  const raw = String(order?.origin ?? "unknown");
  if (raw === "unknown") return "Origem não informada";
  return originLabels[raw] || `Origem não mapeada (${raw})`;
};
const orderChannelLabel = (order) => orderOriginLabel(order);

const productPeriodOptions = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "30d", label: "Últimos 30 dias" },
  { value: "month", label: "Mês atual" },
  { value: "custom", label: "Período personalizado" },
  { value: "all", label: "Todo o histórico" },
];
const matchesProductPeriod = (value, period, customStart = "", customEnd = "") => {
  if (period === "all") return true;
  const key = dayKey(value);
  const current = dayKey(new Date());
  if (!key) return false;
  if (period === "today") return key === current;
  if (period === "yesterday") {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return key === dayKey(yesterday);
  }
  if (period === "month") return key.slice(0, 7) === current.slice(0, 7);
  if (period === "custom") {
    if (!customStart && !customEnd) return false;
    const first = customStart || customEnd;
    const last = customEnd || customStart;
    const start = first <= last ? first : last;
    const end = first <= last ? last : first;
    return key >= start && key <= end;
  }
  const days = period === "7d" ? 7 : 30;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - (days - 1));
  return key >= dayKey(cutoff) && key <= current;
};
const formatInputDate = (value) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};
const periodDisplayLabel = (period, customStart = "", customEnd = "") => {
  if (period !== "custom") return productPeriodOptions.find((option) => option.value === period)?.label || "Período";
  if (customStart && customEnd) return customStart === customEnd ? formatInputDate(customStart) : `${formatInputDate(customStart)} a ${formatInputDate(customEnd)}`;
  return formatInputDate(customStart || customEnd) || "Período personalizado";
};

const nav = [
  { id: "overview", label: "Dashboard", icon: LayoutDashboard },
  { id: "goals", label: "Metas", icon: Target },
  { id: "orders", label: "Pedidos", icon: ShoppingBag },
  { id: "pos", label: "PDV e Mesas", icon: Monitor },
  { id: "products", label: "Cardápio", icon: Package },
  { id: "finance", label: "Financeiro", icon: WalletCards },
  { id: "pos_report", label: "Relatório PDV", icon: Receipt },
  { id: "analytics", label: "Análises", icon: BarChart3 },
  { id: "integration", label: "Integrações", icon: PlugZap },
  { id: "nex", label: "Nex IA", icon: Bot },
  { id: "store", label: "Configurações", icon: Store },
];

function StatusPill({ status, label, order = null }) {
  const rawState = order?._operational?.state || ({ 1: "received", 2: "preparing", 3: "ready", 4: "cancelled" }[Number(status)] ?? "awaiting_confirmation");
  const state = ["completed", "out_for_delivery"].includes(rawState) ? "ready" : rawState;
  const tones = {
    received: "border-amber-400/25 bg-amber-400/10 text-amber-200",
    preparing: "border-cyan-400/25 bg-cyan-400/10 text-cyan-200",
    ready: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    cancelled: "border-rose-400/25 bg-rose-400/10 text-rose-200",
    awaiting_confirmation: "border-slate-400/20 bg-slate-400/10 text-slate-300",
  };
  const dots = {
    received: "bg-amber-300",
    preparing: "bg-cyan-300",
    ready: "bg-emerald-300",
    cancelled: "bg-rose-300",
    awaiting_confirmation: "bg-slate-400",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${tones[state]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dots[state]}`} />
      {order ? orderStatusDisplay(order) : orderStatusLabel(status, label)}
    </span>
  );
}

function ServicePill({ order }) {
  const type = orderFulfillmentType(order);
  const classes = {
    delivery: "border-violet-400/20 bg-violet-400/10 text-violet-200",
    pickup: "border-cyan-400/20 bg-cyan-400/10 text-cyan-200",
    counter_express: "border-fuchsia-400/20 bg-fuchsia-400/10 text-fuchsia-200",
    table: "border-amber-400/20 bg-amber-400/10 text-amber-200",
    unknown: "border-slate-400/20 bg-slate-400/10 text-slate-400",
  }[type];
  const Icon = type === "delivery" ? Truck : Store;
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${classes}`}><Icon className="h-3 w-3" />{orderFulfillmentLabel(order)}</span>;
}

function MetricCard({ icon: Icon, label, value, helper, color = "cyan" }) {
  const colors = {
    cyan: "from-cyan-400/20 to-cyan-400/5 text-cyan-300 border-cyan-400/20",
    pink: "from-fuchsia-400/20 to-fuchsia-400/5 text-fuchsia-300 border-fuchsia-400/20",
    violet: "from-violet-400/20 to-violet-400/5 text-violet-300 border-violet-400/20",
    green: "from-emerald-400/20 to-emerald-400/5 text-emerald-300 border-emerald-400/20",
    rose: "from-rose-400/20 to-rose-400/5 text-rose-300 border-rose-400/20",
  };
  const valueColors = {
    cyan: "text-cyan-100",
    pink: "text-fuchsia-100",
    violet: "text-violet-100",
    green: "text-emerald-300",
    rose: "text-rose-300",
  };
  return (
    <div className="min-w-0 rounded-2xl border border-white/8 bg-white/[0.035] p-4 shadow-2xl shadow-black/10 sm:p-5">
      <div className={`mb-3 inline-flex rounded-xl border bg-gradient-to-br p-2.5 sm:mb-5 ${colors[color]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-sm leading-snug text-slate-400 [text-wrap:balance]">{label}</p>
      <p className={`mt-1 break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl ${valueColors[color] || "text-white"}`}>{value}</p>
      <p className="mt-2 text-xs leading-relaxed text-slate-500 [text-wrap:pretty]">{helper}</p>
    </div>
  );
}

function Loading() {
  return <LoadingState label="Carregando dados do Next Delivery..." />;
}

function Empty({ title, detail }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
      <Database className="mb-3 h-8 w-8 text-slate-600" />
      <p className="font-semibold leading-snug text-slate-200 [text-wrap:balance]">{title}</p>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-500 [text-wrap:pretty]">{detail}</p>
    </div>
  );
}

function DateRangeFields({ period, start, end, onStart, onEnd }) {
  if (period !== "custom") return null;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2.5 md:max-w-xl">
      <label className="min-w-0">
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-500">Data inicial</span>
        <input type="date" value={start} onChange={(event) => onStart(event.target.value)} className="w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40" />
      </label>
      <label className="min-w-0">
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-500">Data final</span>
        <input type="date" value={end} onChange={(event) => onEnd(event.target.value)} className="w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40" />
      </label>
    </div>
  );
}

function HourlyTooltip(/** @type {any} */ { active, payload } = {}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-black px-3 py-2 shadow-xl">
      <p className="text-xs font-semibold text-white">{row.label}</p>
      <p className="mt-1 text-xs text-fuchsia-200">{row.pedidos} pedido(s)</p>
      <p className="mt-0.5 text-xs text-emerald-300">{money.format(Number(row.receita || 0))}</p>
    </div>
  );
}

export default function Dashboard() {
  const defaultDate = dayKey(new Date());
  const [section, setSection] = useState("overview");
  const [ordersLegacyVisible, setOrdersLegacyVisible] = useState(false);
  const navWarmTimer = useRef(null);
  const posExitGuardRef = useRef(null);
  const [analyticsTab, setAnalyticsTab] = useState("products");
  const [analyticsData, setAnalyticsData] = useState({ products: null, customers: null, decisions: null });
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analyticsRefreshToken, setAnalyticsRefreshToken] = useState(0);
  const analyticsLoadedRef = useRef({ products: { key: "", at: 0 }, customers: { key: "", at: 0 } });
  const analyticsCacheRef = useRef(new Map());
  const [selectedProductHistory, setSelectedProductHistory] = useState([]);
  const [selectedProductHistoryLoading, setSelectedProductHistoryLoading] = useState(false);
  const [overviewPeriod, setOverviewPeriod] = useState("today");
  const [overviewStart, setOverviewStart] = useState(defaultDate);
  const [overviewEnd, setOverviewEnd] = useState(defaultDate);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orderPeriod, setOrderPeriod] = useState("today");
  const [orderStart, setOrderStart] = useState(defaultDate);
  const [orderEnd, setOrderEnd] = useState(defaultDate);
  const [serviceFilter, setServiceFilter] = useState("all");
  const [originFilter, setOriginFilter] = useState("all");
  const [orderAdvancedFiltersOpen, setOrderAdvancedFiltersOpen] = useState(false);
  const [financeAdvancedFiltersOpen, setFinanceAdvancedFiltersOpen] = useState(false);
  const [productAdvancedFiltersOpen, setProductAdvancedFiltersOpen] = useState(false);
  const [customerAdvancedFiltersOpen, setCustomerAdvancedFiltersOpen] = useState(false);
  const [orderSort, setOrderSort] = useState("recent");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [productPeriod, setProductPeriod] = useState("30d");
  const [productStart, setProductStart] = useState(defaultDate);
  const [productEnd, setProductEnd] = useState(defaultDate);
  const [productGroup, setProductGroup] = useState("all");
  const [productSort, setProductSort] = useState("revenue");
  const [productSearch, setProductSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [customerPeriod, setCustomerPeriod] = useState("30d");
  const [customerStart, setCustomerStart] = useState(defaultDate);
  const [customerEnd, setCustomerEnd] = useState(defaultDate);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerSort, setCustomerSort] = useState("value_desc");
  const [financialPeriod, setFinancialPeriod] = useState("today");
  const [financialStart, setFinancialStart] = useState(defaultDate);
  const [financialEnd, setFinancialEnd] = useState(defaultDate);
  const [financialMethod, setFinancialMethod] = useState("all");
  const [financialMovement, setFinancialMovement] = useState("all");
  const [financialOrigin, setFinancialOrigin] = useState("all");
  const [financialService, setFinancialService] = useState("all");
  const [financialSearch, setFinancialSearch] = useState("");
  const [financialDetailsOpen, setFinancialDetailsOpen] = useState(false);
  const [payablesOpen, setPayablesOpen] = useState(false);
  const [payableFormOpen, setPayableFormOpen] = useState(false);
  const [payableUpdatingIds, setPayableUpdatingIds] = useState(() => new Set());
  const [payableRefundTarget, setPayableRefundTarget] = useState(null);
  const [payableDeleteTarget, setPayableDeleteTarget] = useState(null);
  const [payableEditingId, setPayableEditingId] = useState(null);
  const [payableEditForm, setPayableEditForm] = useState(null);
  const [payableForm, setPayableForm] = useState({ description: "", category: "Despesa fixa", supplier: "", amount: "", due_date: defaultDate, recurrence: "monthly", notes: "" });
  const [goalEditOpen, setGoalEditOpen] = useState(false);
  const [goalSaving, setGoalSaving] = useState(false);
  const [integrationUpdating, setIntegrationUpdating] = useState(false);
  const [activeOrganization, setActiveOrganization] = useState("");
  const { logout, user: authenticatedUser } = useAuth();

  const accessQuery = useQuery({
    queryKey: ["delivery-access", authenticatedUser?.id, authenticatedUser?.organization_id],
    enabled: Boolean(authenticatedUser?.id),
    queryFn: async () => {
      // AuthProvider already verified this user and their tenant membership.
      // Avoid another auth.me request during every app entry.
      const tenants = await base44.entities.Tenant.list("name", 100);
      return { user: authenticatedUser, tenants: Array.isArray(tenants) ? tenants : [] };
    },
    staleTime: 900000,
    gcTime: 3600000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const currentUser = authenticatedUser || accessQuery.data?.user;
  const availableTenants = accessQuery.data?.tenants || [];
  const selectedOrganization = activeOrganization || currentUser?.organization_id || availableTenants[0]?.organization_id || "";
  const storeProfileQuery=useQuery({
    queryKey:["store-profile",selectedOrganization],enabled:Boolean(selectedOrganization),
    queryFn:async()=>{
      const result=await base44.entities.StoreProfile.filter({organization_id:selectedOrganization},{limit:2});
      return (Array.isArray(result)?result:result?.items||[])[0]||null;
    },staleTime:60000
  });
  const vertical=storeProfileQuery.data?.business_vertical||"food";
  // New merchant tenants complete their business type and profile before
  // operating pages that require an existing store. Legacy stores are kept.
  useEffect(()=>{
    if(!selectedOrganization||storeProfileQuery.isLoading||storeProfileQuery.isError)return;
    if(!storeProfileQuery.data&&section!=="store")setSection("store");
  },[selectedOrganization,storeProfileQuery.isLoading,storeProfileQuery.isError,storeProfileQuery.data,section]);
  const navItems=useMemo(()=>{
    if(vertical==="services"){
      return [
       {id:"overview",label:"Dashboard",icon:LayoutDashboard},
       {id:"appointments",label:"Agendamentos",icon:CalendarDays},
       {id:"products",label:"Serviços",icon:Package},
       ...nav.filter(x=>["finance","integration","nex","store"].includes(x.id)),
      ];
    }
    if(vertical==="retail")return nav.map(x=>({
      ...x,label:x.id==="products"?"Catálogo":x.id==="pos"?"PDV":x.label
    }));
    return nav;
  },[vertical]);
  const needsHistoricalData = needsCoreData(section, ordersLegacyVisible);

  useEffect(() => {
    if (!activeOrganization && selectedOrganization) setActiveOrganization(selectedOrganization);
  }, [activeOrganization, selectedOrganization]);
  useEffect(() => {
    if (section !== "orders" && ordersLegacyVisible) setOrdersLegacyVisible(false);
  }, [section, ordersLegacyVisible]);
  useEffect(() => () => window.clearTimeout(navWarmTimer.current), []);
  useEffect(() => {
    if (!selectedOrganization) return;
    // Do not keep analytic snapshots from another company in memory.
    analyticsCacheRef.current.clear();
    analyticsLoadedRef.current = { products: { key: "", at: 0 }, customers: { key: "", at: 0 } };
    setAnalyticsData({ products: null, customers: null, decisions: null });
    setSelectedProduct(null);
  }, [selectedOrganization]);

  const serverRange = useMemo(/** @returns {{ start?: string, end?: string, all_history?: boolean }} */ () => {
    const rangeFor = (period, start, end) => {
      const today = dayKey(new Date());
      if (period === "all") return { all_history: true };
      if (period === "today") return { start: today, end: today };
      if (period === "yesterday") { const d = new Date(); d.setDate(d.getDate() - 1); const key = dayKey(d); return { start: key, end: key }; }
      if (period === "month") return { start: `${today.slice(0, 7)}-01`, end: today };
      if (period === "custom") return { start: start || end || today, end: end || start || today };
      const d = new Date(); d.setDate(d.getDate() - (period === "7d" ? 6 : 29)); return { start: dayKey(d), end: today };
    };

    // Pedidos e Financeiro usam uma janela quente única para os filtros mais usados.
    // Hoje/Ontem/7d/30d/Mês passam a trocar somente no cliente, sem nova consulta.
    const hotRangeFor = (period, start, end) => {
      if (period === "all" || period === "custom") return rangeFor(period, start, end);
      const now = new Date();
      const today = dayKey(now);
      const last30 = new Date(now);
      last30.setDate(last30.getDate() - 29);
      const monthStart = `${today.slice(0, 7)}-01`;
      const last30Key = dayKey(last30);
      return { start: last30Key < monthStart ? last30Key : monthStart, end: today };
    };

    if (section === "orders") return hotRangeFor(orderPeriod, orderStart, orderEnd);
    if (section === "finance") return hotRangeFor(financialPeriod, financialStart, financialEnd);
    if (section === "overview") return rangeFor(overviewPeriod, overviewStart, overviewEnd);
    return {};
  }, [section, orderPeriod, orderStart, orderEnd, financialPeriod, financialStart, financialEnd, overviewPeriod, overviewStart, overviewEnd]);

  const dataProfile = useMemo(() => {
    // Analytics has its own optimized backend. Do not preload the generic
    // orders collection at the same time or we create duplicate reads/rate pressure.
    const common = ["analytics", "kitchen"].includes(section) ? [] : [
      ["stores", () => base44.entities.Store.filter({ organization_id: selectedOrganization }, "-last_webhook_at", 10)],
      ["orders", () => base44.entities.InstaOrder.filter({ organization_id: selectedOrganization }, "-sold_at", 1000)],
    ];
    const profiles = {
      overview: [
        ["snapshots", () => base44.entities.OrderStateSnapshot.filter({ organization_id: selectedOrganization }, "-last_source_event_at", 1000)],
        ["goals", () => base44.entities.OperationGoal.filter({ organization_id: selectedOrganization }, "-month", 24)],
      ],
      orders: [
        ["items", () => base44.entities.OrderItem.filter({ organization_id: selectedOrganization }, "-created_date", 5000)],
        ["payments", () => base44.entities.OrderPayment.filter({ organization_id: selectedOrganization }, "-created_date", 5000)],
        ["history", () => base44.entities.OrderStatusHistory.filter({ organization_id: selectedOrganization }, "-event_at", 2000)],
        ["snapshots", () => base44.entities.OrderStateSnapshot.filter({ organization_id: selectedOrganization }, "-last_source_event_at", 1000)],
      ],
      finance: [
        ["payments", () => base44.entities.OrderPayment.filter({ organization_id: selectedOrganization }, "-created_date", 5000)],
        ["history", () => base44.entities.OrderStatusHistory.filter({ organization_id: selectedOrganization }, "-event_at", 2000)],
        ["payables", () => base44.entities.Payable.filter({ organization_id: selectedOrganization }, "-due_date", 1000)],
      ],
      goals: [
        ["payables", () => base44.entities.Payable.filter({ organization_id: selectedOrganization }, "-due_date", 1000)],
        ["goals", () => base44.entities.OperationGoal.filter({ organization_id: selectedOrganization }, "-month", 24)],
      ],
      analytics: [],
      integration: [
        ["items", () => base44.entities.OrderItem.filter({ organization_id: selectedOrganization }, "-created_date", 5000)],
        ["payments", () => base44.entities.OrderPayment.filter({ organization_id: selectedOrganization }, "-created_date", 5000)],
        ["events", () => base44.entities.WebhookEvent.filter({ organization_id: selectedOrganization }, "-received_at", 1000)],
        ["history", () => base44.entities.OrderStatusHistory.filter({ organization_id: selectedOrganization }, "-event_at", 2000)],
        ["snapshots", () => base44.entities.OrderStateSnapshot.filter({ organization_id: selectedOrganization }, "-last_source_event_at", 1000)],
        ["credentials", () => base44.entities.IntegrationCredential.filter({ organization_id: selectedOrganization }, "-updated_date", 20)],
      ],
    };
    return [...common, ...(profiles[section] || [])];
  }, [section, selectedOrganization]);

  const dataQuery = useQuery({
    queryKey: sectionDataKey(selectedOrganization, section, serverRange),
    enabled: Boolean(selectedOrganization) && needsHistoricalData && !accessQuery.isLoading,
    queryFn: async () => {
      const previous = /** @type {any} */ (queryClientInstance.getQueryData(sectionDataKey(selectedOrganization, section, serverRange))) || {
        stores: [], orders: [], customers: [], items: [], payments: [], events: [], history: [], snapshots: [], payables: [], goals: [], credentials: [],
      };
      if (["overview", "orders", "finance", "goals"].includes(section)) {
        try {
          const response = await base44.functions.invoke("getDeliverySectionData", { section, organization_id: selectedOrganization, ...serverRange });
          if (response?.data?.ok === false) throw new Error(response.data.error || "DELIVERY_DATA_FAILED");
          if (response?.data?.ok) {
            if (section === "goals") {
              const endpointData = response.data;
              // Empty arrays are valid (new/quiet stores). Do not turn a genuine
              // zero into three massive fallback reads of up to 5000 orders.
              const missingOrders = !Array.isArray(endpointData.orders);
              const missingPayables = !Array.isArray(endpointData.payables);
              const missingGoals = !Array.isArray(endpointData.goals);
              if (missingOrders || missingPayables || missingGoals) {
                const [ordersFallback, payablesFallback, goalsFallback] = await Promise.all([
                  missingOrders ? base44.entities.InstaOrder.filter({ organization_id: selectedOrganization }, "-sold_at", 5000) : Promise.resolve(endpointData.orders),
                  missingPayables ? base44.entities.Payable.filter({ organization_id: selectedOrganization }, "-due_date", 2000) : Promise.resolve(endpointData.payables),
                  missingGoals ? base44.entities.OperationGoal.filter({ organization_id: selectedOrganization }, "-month", 24) : Promise.resolve(endpointData.goals),
                ]);
                return {
                  ...endpointData,
                  orders: Array.isArray(ordersFallback) ? ordersFallback : endpointData.orders || [],
                  payables: Array.isArray(payablesFallback) ? payablesFallback : endpointData.payables || [],
                  goals: Array.isArray(goalsFallback) ? goalsFallback : endpointData.goals || [],
                };
              }
            }
            return response.data;
          }
        } catch (error) {
          // The section endpoint is an optimization, not the source of truth.
          // If it is unavailable after a deploy, fall back to the canonical entities
          // so an intact database never becomes an empty/error screen.
          console.warn("getDeliverySectionData indisponível; usando leitura direta preservada.", error);
        }
      }
      const keys = dataProfile.map(([key]) => key);
      const requests = dataProfile.map(([, request]) => request());
      const settled = await Promise.allSettled(requests);
      let fulfilled = 0;
      let firstError = null;
      const next = { ...previous };

      settled.forEach((result, index) => {
        const key = keys[index];
        if (result.status === "fulfilled") {
          fulfilled += 1;
          const freshRows = Array.isArray(result.value)
            ? (key === "events" ? result.value.filter((row) => !String(row?.idempotency_key || "").startsWith("debug-access-guard-")) : result.value)
            : [];
          const previousRows = Array.isArray(previous[key]) ? previous[key] : [];
          // Webhook processing is sequential and the backend can briefly answer with
          // an empty collection. Never blank a populated screen because of that gap.
          next[key] = freshRows.length === 0 && previousRows.length > 0 ? previousRows : freshRows;
        } else {
          firstError ||= result.reason;
          next[key] = previous[key] || [];
          console.warn(`Falha temporária ao atualizar ${key}; mantendo dados anteriores.`, result.reason);
        }
      });

      const hasPreviousData = keys.some((key) => Array.isArray(previous[key]) && previous[key].length > 0);
      if (!fulfilled && !hasPreviousData && firstError) throw firstError;
      return next;
    },
    // No placeholder from a different company or section: prevents stale/misleading figures.
    placeholderData: (previousData, previousQuery) => previousQuery?.queryKey?.[1] === selectedOrganization && previousQuery?.queryKey?.[2] === section ? previousData : undefined,
    // Keep section results hot in memory. Realtime subscriptions below still
    // invalidate and refresh the active screen when the database changes.
    staleTime: 45000,
    gcTime: 900000,
    retry: 1,
    // Realtime subscriptions are the primary update path. Reconnect refreshes
    // once so mobile users returning from a lost connection never keep stale data.
    refetchInterval: false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    if (!selectedOrganization) return;
    const names = activeSubscriptions(section, ordersLegacyVisible);
    if (!names.length) return; // PDV, cardápio, Nex etc have their own queries.
    let refreshTimer = null;
    const invalidate = () => {
      if (document.visibilityState === "hidden") return;
      window.clearTimeout(refreshTimer);
      // Batch webhook bursts to one active-screen fetch, never refetch the entire app.
      refreshTimer = window.setTimeout(() => {
        queryClientInstance.invalidateQueries({
          queryKey: ["flowcontrol-data", selectedOrganization],
          refetchType: "active",
        });
      }, section === "analytics" ? 450 : 350);
    };

    const onEvent = (name, event) => {
      // Realtime channels are shared; never react to an unrelated tenant's event.
      if (event?.data?.organization_id && event.data.organization_id !== selectedOrganization) return;
      if (name === "InstaOrder") {
        analyticsCacheRef.current.clear();
        analyticsLoadedRef.current = { products: { key: "", at: 0 }, customers: { key: "", at: 0 } };
        if (section === "analytics") setAnalyticsRefreshToken((value) => value + 1);
      }
      if (needsCoreData(section, ordersLegacyVisible)) invalidate();
    };
    const unsubscribers = names.map((name) => base44.entities[name].subscribe((event) => onEvent(name, event)));
    const refreshOnResume = () => { if (document.visibilityState === "visible") invalidate(); };
    const refreshOnOnline = () => invalidate();
    document.addEventListener("visibilitychange", refreshOnResume);
    window.addEventListener("online", refreshOnOnline);
    return () => {
      window.clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", refreshOnResume);
      window.removeEventListener("online", refreshOnOnline);
      unsubscribers.forEach((unsubscribe) => unsubscribe?.());
    };
  }, [selectedOrganization, section, ordersLegacyVisible]);

  // Background warmth is deliberately light. Only a shared store profile
  // is fetched once the initial Dashboard has painted; historical sections
  // are warmed on navigation intent, never all at once on the critical path.
  useEffect(() => {
    if (section !== "overview" || !selectedOrganization || accessQuery.isLoading || !dataQuery.data) return;
    let idleId = null;
    let pending = true;
    const timer = window.setTimeout(() => {
      if (!pending || !shouldWarmSection({
        organizationId: selectedOrganization, ready: true,
        visible: document.visibilityState !== "hidden",
        ...getClientNetworkHints(navigator),
      })) return;
      const warmProfile = () => {
        if (!pending) return;
        const key = ["store-profile", selectedOrganization];
        if (queryClientInstance.getQueryData(key)) return;
        void queryClientInstance.prefetchQuery({
          queryKey: key,
          staleTime: 60000,
          gcTime: 900000,
          queryFn: async () => {
            const rows = await base44.entities.StoreProfile.filter({ organization_id: selectedOrganization }, { limit: 1 });
            return Array.isArray(rows) ? rows[0] || null : rows?.items?.[0] || null;
          },
        }).catch(() => null);
      };
      if (window.requestIdleCallback) idleId = window.requestIdleCallback(warmProfile, { timeout: 3500 });
      else warmProfile();
    }, 1100);
    return () => {
      pending = false;
      window.clearTimeout(timer);
      if (idleId !== null) window.cancelIdleCallback?.(idleId);
    };
  }, [section, selectedOrganization, accessQuery.isLoading, dataQuery.data]);

  const rawData = dataQuery.data || EMPTY_CORE_DATA;
  // IMPORTANT: keep the scoped arrays referentially stable. Previously every
  // harmless UI render (including opening the mobile menu) rebuilt every array,
  // invalidating all downstream useMemo calculations over thousands of rows.
  const data = useMemo(() => {
    const scopeRows = (rows = []) => selectedOrganization ? rows.filter((row) => row.organization_id === selectedOrganization) : rows;
    return {
      stores: scopeRows(rawData.stores), orders: scopeRows(rawData.orders), customers: scopeRows(rawData.customers),
      items: scopeRows(rawData.items), payments: scopeRows(rawData.payments), events: scopeRows(rawData.events),
      history: scopeRows(rawData.history), snapshots: scopeRows(rawData.snapshots), payables: scopeRows(rawData.payables),
      goals: scopeRows(rawData.goals), credentials: scopeRows(rawData.credentials),
    };
  }, [rawData, selectedOrganization]);

  const snapshotsByOrder = useMemo(() => new Map((data.snapshots || []).map((snapshot) => [String(snapshot.order_id), snapshot])), [data.snapshots]);
  const historyByOrder = useMemo(() => {
    const map = new Map();
    (data.history || []).forEach((entry) => {
      const key = String(entry.order_id || "");
      if (!key) return;
      const current = map.get(key) || [];
      current.push(entry);
      map.set(key, current);
    });
    return map;
  }, [data.history]);
  const eventsByOrder = useMemo(() => {
    const map = new Map();
    (data.events || []).forEach((event) => {
      const key = String(event.order_id || "");
      if (!key) return;
      const current = map.get(key) || [];
      current.push(event);
      map.set(key, current);
    });
    return map;
  }, [data.events]);
  const orders = useMemo(() => data.orders
    .filter((order) => Number(order.origin) !== 99 && !(String(order.order_id) === "321" && Number(order.sale_value || 0) === 0))
    .map((order) => ({
      ...order,
      _operational: operationalStateFromSource(
        order,
        snapshotsByOrder.get(String(order.order_id)) || null,
        eventsByOrder.get(String(order.order_id)) || [],
        historyByOrder.get(String(order.order_id)) || [],
      ),
    })), [data.orders, snapshotsByOrder, eventsByOrder, historyByOrder]);

  const orderById = useMemo(() => new Map(orders.map((order) => [String(order.order_id), order])), [orders]);
  const validItems = useMemo(() => data.items.filter((item) => {
    const order = orderById.get(String(item.order_id));
    if (!order) return false;
    const raw = order.raw_last_payload || {};
    const expectedLength = Math.max(
      Array.isArray(raw.codigo_item) ? raw.codigo_item.length : 0,
      Array.isArray(raw.quantidade_item) ? raw.quantidade_item.length : 0,
      Array.isArray(raw.valor_total_item) ? raw.valor_total_item.length : 0,
      Array.isArray(raw.descricao_item) ? raw.descricao_item.length : 0,
    );
    return expectedLength === 0 || Number(item.item_index) < expectedLength;
  }), [data.items, orderById]);
  const validPayments = useMemo(() => data.payments.filter((payment) => {
    const order = orderById.get(String(payment.order_id));
    if (!order) return false;
    const raw = order.raw_last_payload || {};
    const expectedLength = Math.max(
      Array.isArray(raw.forma_pagamento) ? raw.forma_pagamento.length : 0,
      Array.isArray(raw.valor_pago) ? raw.valor_pago.length : 0,
    );
    return expectedLength === 0 || Number(payment.payment_index) < expectedLength;
  }), [data.payments, orderById]);

  const dataAudit = useMemo(() => {
    const itemsByOrder = new Map();
    const paymentsByOrder = new Map();
    validItems.forEach((item) => {
      const key = String(item.order_id);
      const current = itemsByOrder.get(key) || [];
      current.push(item);
      itemsByOrder.set(key, current);
    });
    validPayments.forEach((payment) => {
      const key = String(payment.order_id);
      const current = paymentsByOrder.get(key) || [];
      current.push(payment);
      paymentsByOrder.set(key, current);
    });

    let itemChecked = 0;
    let itemMatched = 0;
    let paymentChecked = 0;
    let paymentMatched = 0;
    const itemMismatchOrders = [];
    const paymentMismatchOrders = [];
    const tolerance = 0.02;

    orders.forEach((order) => {
      const orderId = String(order.order_id);
      const raw = order.raw_last_payload || {};
      const itemRows = itemsByOrder.get(orderId) || [];
      const paymentRows = paymentsByOrder.get(orderId) || [];
      const rawItemCount = Math.max(
        Array.isArray(raw.codigo_item) ? raw.codigo_item.length : 0,
        Array.isArray(raw.valor_total_item) ? raw.valor_total_item.length : 0,
      );
      const rawPaymentCount = Math.max(
        Array.isArray(raw.forma_pagamento) ? raw.forma_pagamento.length : 0,
        Array.isArray(raw.valor_pago) ? raw.valor_pago.length : 0,
      );

      if (rawItemCount > 0 && itemRows.length > 0) {
        itemChecked += 1;
        const itemTotal = itemRows.reduce((sum, item) => sum + Number(item.total_value || 0), 0);
        const expectedSale = itemTotal
          + Number(order.delivery_fee || 0)
          - Number(order.discount_value || 0)
          + Number(order.surcharge_value || 0);
        if (Math.abs(expectedSale - Number(order.sale_value || 0)) <= tolerance) itemMatched += 1;
        else itemMismatchOrders.push(orderId);
      }

      if (rawPaymentCount > 0 && paymentRows.length > 0) {
        paymentChecked += 1;
        const paymentTotal = paymentRows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        if (Math.abs(paymentTotal - Number(order.sale_value || 0)) <= tolerance) paymentMatched += 1;
        else paymentMismatchOrders.push(orderId);
      }
    });

    const realStoredItems = data.items.filter((item) => orderById.has(String(item.order_id))).length;
    const realStoredPayments = data.payments.filter((payment) => orderById.has(String(payment.order_id))).length;
    return {
      orders: orders.length,
      itemChecked,
      itemMatched,
      itemMismatchOrders,
      paymentChecked,
      paymentMatched,
      paymentMismatchOrders,
      ignoredStaleItems: Math.max(0, realStoredItems - validItems.length),
      ignoredStalePayments: Math.max(0, realStoredPayments - validPayments.length),
      needsUpdateStatus: orders.filter((order) => order._operational?.needsUpdate).length,
    };
  }, [orders, validItems, validPayments, data.items, data.payments, orderById]);

  useEffect(() => {
    if (!selectedOrder?.id) return;
    const latestOrder = orders.find((order) => String(order.id) === String(selectedOrder.id));
    if (!latestOrder) return;
    const changed = latestOrder.updated_date !== selectedOrder.updated_date
      || latestOrder.last_event_at !== selectedOrder.last_event_at
      || latestOrder.status !== selectedOrder.status
      || latestOrder._operational?.state !== selectedOrder._operational?.state;
    if (changed) setSelectedOrder(latestOrder);
  }, [orders, selectedOrder?.id, selectedOrder?.updated_date, selectedOrder?.last_event_at, selectedOrder?.status, selectedOrder?._operational?.state]);
  const overviewPeriodLabel = periodDisplayLabel(overviewPeriod, overviewStart, overviewEnd);
  const overviewOrders = useMemo(() => orders.filter((order) => matchesProductPeriod(order.sold_at, overviewPeriod, overviewStart, overviewEnd)), [orders, overviewPeriod, overviewStart, overviewEnd]);
  const overviewSummary = useMemo(() => {
    const cancelled = [];
    const valid = [];
    const received = [];
    const preparing = [];
    const ready = [];
    let revenue = 0;
    let cancelledValue = 0;
    let deliveryFees = 0;
    overviewOrders.forEach((order) => {
      if (isCancelled(order)) {
        cancelled.push(order);
        cancelledValue += Number(order.sale_value || 0);
      } else {
        valid.push(order);
        revenue += Number(order.sale_value || 0);
        deliveryFees += Number(order.delivery_fee || 0);
      }
      if (order._operational?.state === "received") received.push(order);
      if (order._operational?.state === "preparing") preparing.push(order);
      if (["ready", "out_for_delivery", "completed"].includes(order._operational?.state)) ready.push(order);
    });
    return { cancelled, valid, received, preparing, ready, revenue, cancelledValue, deliveryFees };
  }, [overviewOrders]);
  const overviewCancelledOrders = overviewSummary.cancelled;
  const overviewValidOrders = overviewSummary.valid;
  const overviewReceivedOrders = overviewSummary.received;
  const overviewPreparingOrders = overviewSummary.preparing;
  const overviewReadyOrders = overviewSummary.ready;
  const overviewRevenue = overviewSummary.revenue;
  const overviewCancelledValue = overviewSummary.cancelledValue;
  const overviewDeliveryFees = overviewSummary.deliveryFees;
  const overviewAverageTicket = overviewValidOrders.length ? overviewRevenue / overviewValidOrders.length : 0;
  const lastEvent = data.events[0];
  const connected = data.stores.some((store) => store.connection_status === "connected");

  const decisionInsights = useMemo(() => {
    const today = dayKey(new Date());
    const month = today.slice(0, 7);
    const currentGoal = [...(data.goals || [])]
      .filter((row) => row.month === month && (!row.organization_id || row.organization_id === selectedOrganization))
      .sort((a, b) => new Date(b.updated_date || b.created_date || 0).getTime() - new Date(a.updated_date || a.created_date || 0).getTime())[0];
    const monthOrders = orders.filter((order) => dayKey(order.sold_at).startsWith(month));
    const monthValid = monthOrders.filter((order) => !isCancelled(order));
    const monthRevenue = monthValid.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
    const monthCancelled = monthOrders.filter(isCancelled);
    const cancelPct = monthOrders.length ? monthCancelled.length / monthOrders.length * 100 : 0;
    const targetRevenue = Number(currentGoal?.target_revenue || 0);
    const maxCancel = Number(currentGoal?.target_max_cancel_pct ?? 3);
    const dayOfMonth = Number(today.slice(8, 10));
    const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
    const expectedRevenue = targetRevenue ? targetRevenue * (dayOfMonth / daysInMonth) : 0;
    const paceDelta = monthRevenue - expectedRevenue;
    const last7 = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const key = dayKey(date);
      const validDayOrders = orders.filter((order) => dayKey(order.sold_at) === key && !isCancelled(order));
      return { key, vendas: validDayOrders.reduce((sum, order) => sum + Number(order.sale_value || 0), 0) };
    });
    const avgDailyRevenue = last7.length ? last7.reduce((sum, row) => sum + Number(row.vendas || 0), 0) / last7.length : 0;
    const todayRevenue = last7.find((row) => row.key === today)?.vendas || 0;
    const insights = [];
    if (targetRevenue > 0) insights.push({ tone: paceDelta >= 0 ? "good" : "attention", title: paceDelta >= 0 ? "Meta no ritmo" : "Meta abaixo do ritmo", detail: paceDelta >= 0 ? `${money.format(paceDelta)} acima do esperado.` : `Faltam ${money.format(Math.abs(paceDelta))} até o ritmo esperado.` });
    if (cancelPct > maxCancel) insights.push({ tone: "danger", title: "Cancelamentos altos", detail: `${cancelPct.toFixed(1).replace(".", ",")}% no mês. Limite: ${maxCancel.toFixed(1).replace(".", ",")}%` });
    else if (monthOrders.length) insights.push({ tone: "good", title: "Cancelamentos controlados", detail: `${cancelPct.toFixed(1).replace(".", ",")}% no mês.` });
    if (avgDailyRevenue > 0) {
      const delta = (todayRevenue / avgDailyRevenue - 1) * 100;
      if (todayRevenue > 0 || delta >= 0) insights.push({ tone: delta >= 0 ? "good" : "neutral", title: delta >= 0 ? "Hoje acima da média" : "Hoje abaixo da média", detail: `${Math.abs(delta).toFixed(0)}% ${delta >= 0 ? "acima" : "abaixo"} dos últimos 7 dias.` });
    }
    if (!insights.length) insights.push({ tone: "neutral", title: "Operação acompanhada", detail: "Assim que houver histórico e meta suficientes, o Next Delivery destacará o que exige sua atenção." });
    const advanced = analyticsData.decisions?.insights || [];
    const compactAdvanced = advanced
      .filter((item) => !insights.some((existing) => existing.title === item.title))
      .map((item) => ({ ...item, detail: String(item.detail || "").split(".")[0] + (item.detail ? "." : ""), action: undefined }));
    const combined = [...insights, ...compactAdvanced];
    return combined.slice(0, 4);
  }, [orders, data.goals, selectedOrganization, analyticsData.decisions]);

  const chartData = useMemo(() => {
    const rows = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const key = dayKey(date);
      const dayOrders = orders.filter((item) => dayKey(item.sold_at) === key && !isCancelled(item));
      rows.push({
        key,
        label: new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "America/Sao_Paulo" }).format(date).replace(".", ""),
        vendas: dayOrders.reduce((sum, order) => sum + Number(order.sale_value || 0), 0),
        pedidos: dayOrders.length,
      });
    }
    return rows;
  }, [orders]);

  const hourlyData = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, hour) => {
      const end = (hour + 1) % 24;
      return {
        label: `${String(hour).padStart(2, "0")}h–${String(end).padStart(2, "0")}h`,
        shortLabel: String(hour).padStart(2, "0"),
        pedidos: 0,
        receita: 0,
      };
    });

    // Cada pedido válido do período selecionado entra exatamente uma vez
    // na faixa correspondente ao horário da venda, sempre no fuso de Brasília.
    overviewValidOrders.forEach((order) => {
      // Pedidos recuperados dos PDFs possuem a data real, mas o relatório não
      // informa o horário. Eles entram nos totais diários/mensais, mas não no
      // gráfico por hora para não criar um pico artificial.
      if (order.raw_last_payload?._time_unknown) return;
      const hour = hourKey(order.sold_at);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return;
      buckets[hour].pedidos += 1;
      buckets[hour].receita += Number(order.sale_value || 0);
    });

    return buckets;
  }, [overviewValidOrders]);

  const hourlyOrdersTotal = hourlyData.reduce((sum, row) => sum + row.pedidos, 0);
  const activeHourlyData = hourlyData.filter((row) => row.pedidos > 0);
  const rankedHourlyData = [...activeHourlyData].sort((a, b) => b.pedidos - a.pedidos);
  const peakHour = rankedHourlyData[0] || null;
  const secondPeakHour = rankedHourlyData[1] || null;

  const monthlyWeekdayData = useMemo(() => {
    const currentMonth = dayKey(new Date()).slice(0, 7);
    const buckets = [
      { dayIndex: 1, label: "Segunda", vendas: 0, pedidos: 0 },
      { dayIndex: 2, label: "Terça", vendas: 0, pedidos: 0 },
      { dayIndex: 3, label: "Quarta", vendas: 0, pedidos: 0 },
      { dayIndex: 4, label: "Quinta", vendas: 0, pedidos: 0 },
      { dayIndex: 5, label: "Sexta", vendas: 0, pedidos: 0 },
      { dayIndex: 6, label: "Sábado", vendas: 0, pedidos: 0 },
      { dayIndex: 0, label: "Domingo", vendas: 0, pedidos: 0 },
    ];

    // O relatório oficial de "melhores dias" usa faturamento bruto dos pedidos.
    // Mantemos a mesma base aqui para o gráfico fechar exatamente com o relatório.
    orders.forEach((order) => {
      const key = dayKey(order.sold_at);
      if (!key || !key.startsWith(currentMonth)) return;
      const weekday = new Date(`${key}T12:00:00-03:00`).getDay();
      const bucket = buckets.find((row) => row.dayIndex === weekday);
      if (!bucket) return;
      bucket.vendas += Number(order.sale_value || 0);
      bucket.pedidos += 1;
    });

    return buckets.map(({ dayIndex, ...row }) => row);
  }, [orders]);

  const monthlyWeekdayTotal = monthlyWeekdayData.reduce((sum, row) => sum + row.vendas, 0);
  const monthlyWeekdayOrders = monthlyWeekdayData.reduce((sum, row) => sum + row.pedidos, 0);
  const bestWeekday = [...monthlyWeekdayData].sort((a, b) => b.vendas - a.vendas || b.pedidos - a.pedidos)[0] || null;
  const weekdayMonthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long", year: "numeric", timeZone: "America/Sao_Paulo",
  }).format(new Date());

  const financialPaymentRows = useMemo(() => {
    const paymentsByOrder = new Map();
    const cancellationByOrder = new Map();

    data.history.forEach((entry) => {
      if (Number(entry.status) !== 4 && !/cancel/i.test(String(entry.status_label || ""))) return;
      const key = String(entry.order_id);
      const eventAt = entry.event_at || entry.created_date;
      const current = cancellationByOrder.get(key);
      if (!current || String(eventAt || "") > String(current || "")) cancellationByOrder.set(key, eventAt);
    });

    validPayments.forEach((payment) => {
      const key = String(payment.order_id);
      const current = paymentsByOrder.get(key) || [];
      current.push(payment);
      paymentsByOrder.set(key, current);
    });

    const movements = orders.flatMap((order) => {
      const payments = paymentsByOrder.get(String(order.order_id)) || [];
      const raw = order.raw_last_payload || {};
      const rawMethods = Array.isArray(raw.forma_pagamento) ? raw.forma_pagamento : (Array.isArray(order.payment_methods) ? order.payment_methods : []);
      const rawAmounts = Array.isArray(raw.valor_pago) ? raw.valor_pago : [];
      const normalizedByIndex = new Map(payments.map((payment) => [Number(payment.payment_index), payment]));
      const sourceLength = Math.max(payments.length, rawMethods.length, rawAmounts.length);
      const paymentRows = sourceLength > 0 ? Array.from({ length: sourceLength }, (_, index) => {
        const payment = normalizedByIndex.get(index) || null;
        const methodCode = String(payment?.method_code || rawMethods[index] || "");
        const rawAmount = Number(rawAmounts[index]);
        // O total financeiro precisa fechar com sale_value, que é a fonte canônica
        // do faturamento do pedido. OrderPayment pode conter valor pago/troco e divergir
        // do valor efetivamente faturado. Mantemos a forma de pagamento, mas reconciliamos
        // o valor total das parcelas com sale_value abaixo.
        const amount = payment
          ? Number(payment.amount || 0)
          : Number.isFinite(rawAmount)
            ? rawAmount
            : sourceLength === 1 ? Number(order.sale_value || 0) : 0;
        return {
          payment,
          methodCode,
          amount,
          change: payment ? Number(payment.change_value || 0) : Number(order.change_value || raw.valor_troco || 0),
          baseKey: payment?.id || `payload-${order.id}-${index}`,
          recoveredFromPayload: !payment && Boolean(methodCode),
        };
      }) : [{
        payment: null,
        methodCode: "",
        amount: Number(order.sale_value || 0),
        change: Number(order.change_value || 0),
        baseKey: `fallback-${order.id}`,
        recoveredFromPayload: false,
      }];

      const canonicalSaleValue = Number(order.sale_value || 0);
      const paymentTotal = paymentRows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const reconciledPaymentRows = paymentRows.map((row, index) => ({
        ...row,
        amount: index === paymentRows.length - 1
          ? Number(row.amount || 0) + (canonicalSaleValue - paymentTotal)
          : Number(row.amount || 0),
      }));

      const entryRows = reconciledPaymentRows.map((row) => ({
        ...row,
        key: `entry-${row.baseKey}`,
        type: "entry",
        order,
        movementAt: order.sold_at,
      }));

      if (!isCancelled(order)) return entryRows;

      const cancellationAt = cancellationByOrder.get(String(order.order_id)) || order.last_event_at || order.sold_at;
      const cancellationRows = reconciledPaymentRows.map((row) => ({
        ...row,
        key: `cancel-${row.baseKey}`,
        type: "cancelled",
        order,
        change: 0,
        movementAt: cancellationAt,
      }));

      return [...entryRows, ...cancellationRows];
    });

    return movements.filter((row) => matchesProductPeriod(row.movementAt, financialPeriod, financialStart, financialEnd));
  }, [orders, validPayments, data.history, financialPeriod, financialStart, financialEnd]);

  const financialOriginOptions = useMemo(() => {
    const map = new Map();
    financialPaymentRows.forEach((row) => {
      const key = orderOriginKey(row.order);
      if (!map.has(key)) map.set(key, orderOriginLabel(row.order));
    });
    return [...map.entries()].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [financialPaymentRows]);

  const financialOperationalRows = useMemo(() => financialPaymentRows.filter((row) => {
    const matchesOrigin = financialOrigin === "all" || orderOriginKey(row.order) === financialOrigin;
    const matchesService = financialService === "all" || orderFulfillmentType(row.order) === financialService;
    return matchesOrigin && matchesService;
  }), [financialPaymentRows, financialOrigin, financialService]);

  const financialMethodOptions = useMemo(() => {
    const map = new Map();
    financialOperationalRows.forEach((row) => {
      const code = row.methodCode || "unknown";
      const current = map.get(code) || {
        code,
        label: paymentMethodLabel(code),
        movements: 0,
        entryOrders: new Set(),
        cancelledOrders: new Set(),
        gross: 0,
        cancelled: 0,
        net: 0,
      };
      current.movements += 1;
      if (row.type === "cancelled") {
        current.cancelled += row.amount;
        current.net -= row.amount;
        current.cancelledOrders.add(String(row.order.order_id));
      } else {
        current.gross += row.amount;
        current.net += row.amount;
        current.entryOrders.add(String(row.order.order_id));
      }
      map.set(code, current);
    });
    return [...map.values()]
      .map((row) => ({ ...row, entries: row.entryOrders.size, cancellations: row.cancelledOrders.size }))
      .sort((a, b) => b.net - a.net || a.label.localeCompare(b.label, "pt-BR"));
  }, [financialOperationalRows]);

  const financialScopeRows = useMemo(() => {
    const term = financialSearch.toLowerCase().trim();
    return financialOperationalRows.filter((row) => {
      const code = row.methodCode || "unknown";
      const matchesMethod = financialMethod === "all" || code === financialMethod;
      const matchesMovement = financialMovement === "all" || row.type === financialMovement;
      const matchesSearch = !term || [
        row.order.order_id,
        row.order.customer_name,
        row.order.customer_phone,
        row.order.marketplace_id,
        row.order.origin,
        paymentMethodLabel(code),
        orderChannelLabel(row.order),
      ].some((value) => String(value ?? "").toLowerCase().includes(term));
      return matchesMethod && matchesMovement && matchesSearch;
    });
  }, [financialOperationalRows, financialMethod, financialMovement, financialSearch]);

  const financialSummary = useMemo(() => {
    const entryRows = financialScopeRows.filter((row) => row.type === "entry");
    const cancelledRows = financialScopeRows.filter((row) => row.type === "cancelled");
    const entryOrderIds = new Set(entryRows.map((row) => String(row.order.order_id)));
    const cancelledOrderIds = new Set(cancelledRows.map((row) => String(row.order.order_id)));
    const deliveryFees = [...entryOrderIds].reduce((sum, orderId) => {
      const order = orders.find((item) => String(item.order_id) === orderId);
      return sum + Number(order?.delivery_fee || 0);
    }, 0);
    const gross = entryRows.reduce((sum, row) => sum + row.amount, 0);
    const cancelled = cancelledRows.reduce((sum, row) => sum + row.amount, 0);
    return {
      gross,
      cancelled,
      net: gross - cancelled,
      entryOrders: entryOrderIds.size,
      cancelledOrders: cancelledOrderIds.size,
      deliveryFees,
    };
  }, [financialScopeRows, orders]);

  const payableRows = useMemo(() => (data.payables || []).filter((row) =>
    row.status !== "cancelled" && matchesProductPeriod(row.due_date, financialPeriod, financialStart, financialEnd)
  ), [data.payables, financialPeriod, financialStart, financialEnd]);
  const paidPayableRows = useMemo(() => payableRows.filter((row) => row.status === "paid"), [payableRows]);
  const pendingPayableRows = useMemo(() => payableRows.filter((row) => row.status === "pending"), [payableRows]);
  const paidPayableTotal = useMemo(() => paidPayableRows.reduce((sum, row) => sum + Number(row.amount || 0), 0), [paidPayableRows]);
  const pendingPayableTotal = useMemo(() => pendingPayableRows.reduce((sum, row) => sum + Number(row.amount || 0), 0), [pendingPayableRows]);
  const payableTotal = paidPayableTotal + pendingPayableTotal;
  // Valor efetivo das vendas: entradas, menos cancelamentos e menos taxas de entrega.
  // A receita líquida acima continua preservada como entradas menos cancelamentos.
  const realOrderBalance = financialSummary.net - financialSummary.deliveryFees;
  const approximateProfit = financialSummary.net - paidPayableTotal;
  const approximateMargin = financialSummary.net > 0 ? (approximateProfit / financialSummary.net) * 100 : 0;
  const projectedResult = financialSummary.net - payableTotal;

  const savePayable = async (event) => {
    event.preventDefault();
    const amount = Number(String(payableForm.amount).replace(",", "."));
    if (!selectedOrganization || !payableForm.description.trim() || !Number.isFinite(amount) || amount <= 0 || !payableForm.due_date) {
      toast.error("Preencha descrição, valor e vencimento.");
      return;
    }
    const month = payableForm.due_date.slice(0, 7);
    const seriesKey = payableForm.recurrence === "monthly" ? `${selectedOrganization}-${Date.now()}` : "";
    await base44.entities.Payable.create({
      organization_id: selectedOrganization,
      store_id: Number(data.stores?.[0]?.instadelivery_store_id || currentUser?.store_id || 0) || undefined,
      description: payableForm.description.trim(), category: payableForm.category || "Despesa",
      supplier: payableForm.supplier.trim(), amount, due_date: payableForm.due_date,
      competence_month: month, recurrence: payableForm.recurrence,
      recurrence_day: Number(payableForm.due_date.slice(8, 10)), status: "pending",
      notes: payableForm.notes.trim(), series_key: seriesKey,
      occurrence_key: seriesKey ? `${seriesKey}:${month}` : "", created_by_email: currentUser?.email || "",
    });
    setPayableForm({ description: "", category: "Despesa fixa", supplier: "", amount: "", due_date: defaultDate, recurrence: "monthly", notes: "" });
    setPayableFormOpen(false);
    queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    toast.success("Conta a pagar registrada.");
  };

  const togglePayablePaid = async (row, forceRefund = false) => {
    if (payableUpdatingIds.has(row.id)) return;
    const paid = row.status === "paid";
    if (paid && !forceRefund) {
      setPayableRefundTarget(row);
      return;
    }
    const nextStatus = paid ? "pending" : "paid";
    const nextPaidAt = paid ? null : new Date().toISOString();
    const previousData = queryClientInstance.getQueryData(["flowcontrol-data", selectedOrganization]);

    setPayableUpdatingIds((current) => new Set(current).add(row.id));
    queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], (/** @type {any} */ current) => {
      if (!current?.payables) return current;
      return {
        ...current,
        payables: current.payables.map((item) => item.id === row.id ? { ...item, status: nextStatus, paid_at: nextPaidAt } : item),
      };
    });

    try {
      await base44.entities.Payable.update(row.id, { status: nextStatus, paid_at: nextPaidAt });
      toast.success(nextStatus === "paid" ? "Conta marcada como paga." : "Pagamento estornado. A conta voltou para pendente.");
      queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    } catch (error) {
      if (previousData) queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], previousData);
      toast.error("Não foi possível atualizar essa conta.");
      console.error("payable_status_update_failed", error);
    } finally {
      setPayableUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
    }
  };

  const startPayableEdit = (row) => {
    if (row.status === "paid") {
      setPayableRefundTarget(row);
      return;
    }
    setPayableEditingId(row.id);
    setPayableEditForm({
      description: row.description || "",
      category: row.category || "Despesa fixa",
      supplier: row.supplier || "",
      amount: String(row.amount ?? ""),
      due_date: row.due_date || defaultDate,
      recurrence: row.recurrence || "once",
      amount_mode: row.amount_mode || "fixed",
      notes: row.notes || "",
    });
  };

  const deletePayableOccurrence = async (row) => {
    if (row.status === "paid") {
      toast.info("Estorne o pagamento antes de excluir este lançamento.");
      return;
    }
    const previousData = queryClientInstance.getQueryData(["flowcontrol-data", selectedOrganization]);
    queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], (/** @type {any} */ current) => !current?.payables ? current : ({ ...current, payables: current.payables.map((item) => item.id === row.id ? { ...item, status: "cancelled" } : item) }));
    try {
      await base44.entities.Payable.update(row.id, { status: "cancelled", notes: `${row.notes || ""}${row.notes ? "\n" : ""}Lançamento excluído manualmente em ${new Date().toISOString()}` });
      setPayableDeleteTarget(null);
      setPayableEditingId(null);
      setPayableEditForm(null);
      toast.success("Lançamento excluído.");
      queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    } catch (error) {
      if (previousData) queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], previousData);
      toast.error("Não foi possível excluir o lançamento.");
      console.error("payable_delete_failed", error);
    }
  };

  const savePayableEdit = async (row) => {
    if (!payableEditForm) return;
    const amount = Number(String(payableEditForm.amount).replace(",", "."));
    if (!payableEditForm.description.trim() || !Number.isFinite(amount) || amount <= 0 || !payableEditForm.due_date) {
      toast.error("Preencha descrição, valor e vencimento.");
      return;
    }
    const recurrenceDay = Number(payableEditForm.due_date.slice(8, 10));
    const patch = {
      description: payableEditForm.description.trim(),
      category: payableEditForm.category,
      supplier: payableEditForm.supplier.trim(),
      amount,
      due_date: payableEditForm.due_date,
      competence_month: payableEditForm.due_date.slice(0, 7),
      recurrence: payableEditForm.recurrence,
      recurrence_day: recurrenceDay,
      amount_mode: payableEditForm.amount_mode,
      notes: payableEditForm.notes.trim(),
    };
    const previousData = queryClientInstance.getQueryData(["flowcontrol-data", selectedOrganization]);
    queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], (/** @type {any} */ current) => !current?.payables ? current : ({ ...current, payables: current.payables.map((item) => item.id === row.id ? { ...item, ...patch } : item) }));
    try {
      await base44.entities.Payable.update(row.id, patch);
      setPayableEditingId(null);
      setPayableEditForm(null);
      toast.success("Despesa atualizada.");
      queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    } catch (error) {
      if (previousData) queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], previousData);
      toast.error("Não foi possível salvar a despesa.");
      console.error("payable_edit_failed", error);
    }
  };

  useEffect(() => {
    if (!selectedOrganization || !data.payables?.length) return;
    const currentMonth = defaultDate.slice(0, 7);
    const recurring = new Map();
    data.payables.filter((row) => row.recurrence === "monthly" && row.series_key).forEach((row) => {
      if (!recurring.has(row.series_key) || String(row.due_date) > String(recurring.get(row.series_key).due_date)) recurring.set(row.series_key, row);
    });
    const missing = [...recurring.values()].filter((row) => !data.payables.some((item) => item.occurrence_key === `${row.series_key}:${currentMonth}`));
    if (!missing.length) return;
    Promise.all(missing.map((row) => {
      const day = Math.min(Number(row.recurrence_day || 1), new Date(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7)), 0).getDate());
      const due = `${currentMonth}-${String(day).padStart(2, "0")}`;
      return base44.entities.Payable.create({ ...Object.fromEntries(Object.entries(row).filter(([key]) => !["id","created_date","updated_date","created_by_id","is_sample","paid_at"].includes(key))), due_date: due, competence_month: currentMonth, occurrence_key: `${row.series_key}:${currentMonth}`, status: "pending" });
    })).then(() => queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] })).catch((error) => console.warn("Não foi possível gerar recorrência mensal", error));
  }, [selectedOrganization, data.payables, defaultDate]);

  const financialChannels = useMemo(() => {
    const map = new Map();
    financialScopeRows.forEach((row) => {
      const label = orderChannelLabel(row.order);
      const current = map.get(label) || { label, orderIds: new Set(), gross: 0, cancelled: 0, net: 0 };
      current.orderIds.add(String(row.order.order_id));
      if (row.type === "cancelled") {
        current.cancelled += row.amount;
        current.net -= row.amount;
      } else {
        current.gross += row.amount;
        current.net += row.amount;
      }
      map.set(label, current);
    });
    return [...map.values()]
      .map((row) => ({ ...row, orders: row.orderIds.size }))
      .sort((a, b) => b.net - a.net || b.orders - a.orders);
  }, [financialScopeRows]);

  const financialServiceStats = useMemo(() => {
    const map = new Map();
    financialScopeRows.forEach((row) => {
      const type = orderFulfillmentType(row.order);
      const label = orderFulfillmentLabel(row.order);
      const current = map.get(type) || { type, label, orderIds: new Set(), net: 0 };
      current.orderIds.add(String(row.order.order_id));
      current.net += row.type === "cancelled" ? -row.amount : row.amount;
      map.set(type, current);
    });
    return [...map.values()]
      .map((row) => ({ ...row, orders: row.orderIds.size }))
      .sort((a, b) => b.net - a.net || b.orders - a.orders);
  }, [financialScopeRows]);

  const filteredFinancialMovements = useMemo(() => [...financialScopeRows]
    .sort((a, b) => String(b.movementAt || "").localeCompare(String(a.movementAt || ""))), [financialScopeRows]);

  useEffect(() => {
    if (section !== "overview" || !selectedOrganization) return;
    let cancelled = false;
    base44.functions.invoke("getDeliveryAnalytics", { mode: "decisions", organization_id: selectedOrganization })
      .then((response) => {
        if (!cancelled && response?.data?.ok && response.data.decisions) setAnalyticsData((current) => ({ ...current, decisions: response.data.decisions }));
      })
      .catch((error) => console.warn("Decisões avançadas indisponíveis.", error));
    return () => { cancelled = true; };
  }, [section, selectedOrganization]);

  useEffect(() => {
    if (section !== "analytics" || !selectedOrganization) return;
    let cancelled = false;
    const period = analyticsTab === "products" ? productPeriod : customerPeriod;
    const start = analyticsTab === "products" ? productStart : customerStart;
    const end = analyticsTab === "products" ? productEnd : customerEnd;
    const requestKey = `${selectedOrganization}:${analyticsTab}:${period}:${start}:${end}`;
    const cachedPayload = analyticsCacheRef.current.get(requestKey);
    if (cachedPayload) {
      setAnalyticsData((current) => ({ ...current, [analyticsTab]: cachedPayload }));
      setAnalyticsError("");
      setAnalyticsLoading(false);
      return;
    }
    const cached = analyticsLoadedRef.current[analyticsTab];
    if (cached?.key === requestKey && analyticsData[analyticsTab]) {
      setAnalyticsError("");
      return;
    }
    // If we already have data for this tab, keep it visible while a
    // background refresh happens instead of replacing the screen with a loading state.
    setAnalyticsLoading(!analyticsData[analyticsTab]);
    setAnalyticsError("");
    base44.functions.invoke("getDeliveryAnalytics", { mode: analyticsTab, organization_id: selectedOrganization, period, start, end })
      .then((response) => {
        if (cancelled) return;
        if (response?.data?.ok && response.data[analyticsTab]) {
          analyticsLoadedRef.current[analyticsTab] = { key: requestKey, at: Date.now() };
          analyticsCacheRef.current.set(requestKey, response.data[analyticsTab]);
          setAnalyticsData((current) => ({ ...current, [analyticsTab]: response.data[analyticsTab] }));
          return;
        }
        const code = response?.data?.error ? ` (${response.data.error})` : "";
        setAnalyticsError(`Não foi possível carregar esta análise agora.${code}`);
        console.warn("getDeliveryAnalytics respondeu sem dados.", response?.data);
      })
      .catch((error) => {
        if (!cancelled) {
          const backendCode = error?.response?.data?.error || error?.data?.error || error?.message || "";
          setAnalyticsError(`Não foi possível carregar esta análise agora.${backendCode ? ` (${backendCode})` : ""}`);
          console.warn("getDeliveryAnalytics indisponível.", error);
        }
      })
      .finally(() => { if (!cancelled) setAnalyticsLoading(false); });
    return () => { cancelled = true; };
  }, [section, analyticsTab, selectedOrganization, productPeriod, productStart, productEnd, customerPeriod, customerStart, customerEnd, analyticsRefreshToken]);

  const customerStats = useMemo(() => {
    const term = customerSearch.toLowerCase().trim();
    const sourceRows = analyticsData.customers?.rows || [];
    const sorters = {
      orders_desc: (a, b) => b.orders_count - a.orders_count || b.total_spent - a.total_spent,
      orders_asc: (a, b) => a.orders_count - b.orders_count || a.total_spent - b.total_spent,
      value_desc: (a, b) => b.total_spent - a.total_spent || b.orders_count - a.orders_count,
      value_asc: (a, b) => a.total_spent - b.total_spent || a.orders_count - b.orders_count,
      recent: (a, b) => String(b.last_order_at || "").localeCompare(String(a.last_order_at || "")),
    };
    return sourceRows.filter((customer) => !term || [customer.name, customer.phone].some((value) => String(value || "").toLowerCase().includes(term))).sort(sorters[customerSort] || sorters.value_desc);
  }, [analyticsData.customers, customerSearch, customerSort]);


  const customerInsights = analyticsData.customers?.insights || {
    total: 0, recurring: 0, recurrenceRate: 0, newCustomers: 0,
    averagePerCustomer: 0, averageTicket: 0, topOrders: null, topValue: null,
  };

  const productStats = useMemo(() => analyticsData.products?.rows || [], [analyticsData.products]);


  const productGroups = useMemo(() => analyticsData.products?.groups || [...new Set(productStats.map((item) => item.group_name))].sort((a, b) => a.localeCompare(b, "pt-BR")), [analyticsData.products, productStats]);

  const filteredProductStats = useMemo(() => {
    const term = productSearch.toLowerCase().trim();
    const rows = productStats.filter((item) => {
      const matchesSearch = !term || [item.description, item.group_name, item.key].some((value) => String(value || "").toLowerCase().includes(term));
      const matchesGroup = productGroup === "all" || item.group_name === productGroup;
      return matchesSearch && matchesGroup;
    });
    const sorters = {
      quantity: (a, b) => b.quantity - a.quantity,
      revenue: (a, b) => b.revenue - a.revenue,
      ticket: (a, b) => b.average_ticket - a.average_ticket,
      orders: (a, b) => b.orders - a.orders,
      recent: (a, b) => String(b.last_sold_at || "").localeCompare(String(a.last_sold_at || "")),
      low_sales: (a, b) => a.quantity - b.quantity,
    };
    return [...rows].sort(sorters[productSort] || sorters.revenue);
  }, [productStats, productSearch, productGroup, productSort]);

  const productSummary = useMemo(() => {
    if (!productSearch && productGroup === "all" && analyticsData.products?.summary) return analyticsData.products.summary;
    const revenue = filteredProductStats.reduce((sum, item) => sum + item.revenue, 0);
    const quantity = filteredProductStats.reduce((sum, item) => sum + item.quantity, 0);
    const productOrderOccurrences = filteredProductStats.reduce((sum, item) => sum + item.orders, 0);
    const byRevenue = [...filteredProductStats].sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity);
    const champion = byRevenue[0] || null;
    const top5Revenue = byRevenue.slice(0, 5).reduce((sum, item) => sum + item.revenue, 0);
    return {
      revenue,
      quantity,
      products: filteredProductStats.length,
      averageTicket: productOrderOccurrences ? revenue / productOrderOccurrences : 0,
      champion,
      top5: byRevenue.slice(0, 5),
      top5Share: revenue ? top5Revenue / revenue * 100 : 0,
    };
  }, [filteredProductStats]);

  const orderScope = useMemo(() => {
    const term = search.toLowerCase().trim();
    return orders.filter((order) => {
      const matchesSearch = !term || [order.order_id, order.customer_name, order.customer_phone, order.marketplace_id]
        .some((value) => String(value || "").toLowerCase().includes(term));
      const matchesPeriod = matchesProductPeriod(order.sold_at, orderPeriod, orderStart, orderEnd);
      const matchesService = serviceFilter === "all" || orderFulfillmentType(order) === serviceFilter;
      const matchesOrigin = originFilter === "all" || orderOriginKey(order) === originFilter;
      return matchesSearch && matchesPeriod && matchesService && matchesOrigin;
    });
  }, [orders, search, orderPeriod, orderStart, orderEnd, serviceFilter, originFilter]);

  const filteredOrders = useMemo(() => {
    const rows = orderScope.filter((order) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "ready") return ["ready", "out_for_delivery", "completed"].includes(order._operational?.state);
      return order._operational?.state === statusFilter;
    });
    const sorters = {
      recent: (a, b) => String(b.sold_at || "").localeCompare(String(a.sold_at || "")),
      oldest: (a, b) => String(a.sold_at || "").localeCompare(String(b.sold_at || "")),
      highest_value: (a, b) => Number(b.sale_value || 0) - Number(a.sale_value || 0),
      lowest_value: (a, b) => Number(a.sale_value || 0) - Number(b.sale_value || 0),
    };
    return [...rows].sort(sorters[orderSort] || sorters.recent);
  }, [orderScope, statusFilter, orderSort]);

  const orderSummary = useMemo(() => {
    const valid = orderScope.filter((order) => !isCancelled(order));
    const cancelled = orderScope.filter(isCancelled);
    const serviceCounts = orderScope.reduce((acc, order) => {
      const type = orderFulfillmentType(order);
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    }, { delivery: 0, pickup: 0, counter_express: 0, table: 0, unknown: 0 });
    return {
      total: orderScope.length,
      valid: valid.length,
      revenue: valid.reduce((sum, order) => sum + Number(order.sale_value || 0), 0),
      received: orderScope.filter((order) => order._operational?.state === "received").length,
      preparing: orderScope.filter((order) => order._operational?.state === "preparing").length,
      ready: orderScope.filter((order) => ["ready", "out_for_delivery", "completed"].includes(order._operational?.state)).length,
      unknownStatus: orderScope.filter((order) => order._operational?.state === "awaiting_confirmation").length,
      confirmed: orderScope.filter((order) => order._operational?.confidence === "confirmed").length,
      inferred: orderScope.filter((order) => order._operational?.confidence === "inferred").length,
      cancelled: cancelled.length,
      ...serviceCounts,
    };
  }, [orderScope]);

  const orderOriginOptions = useMemo(() => {
    const map = new Map();
    orders.forEach((order) => {
      const key = orderOriginKey(order);
      if (!map.has(key)) map.set(key, orderOriginLabel(order));
    });
    return [...map.entries()]
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [orders]);
  const orderStatusCards = [
    { value: "all", label: "Todos", helper: "No período", count: orderSummary.total, tone: "slate" },
    { value: "cancelled", label: "Cancelados", helper: "Fora da receita", count: orderSummary.cancelled, tone: "rose" },
    { value: "preparing", label: "Aceitos", helper: "Em preparação", count: orderSummary.preparing, tone: "cyan" },
    { value: "ready", label: "Prontos", helper: "Finalizados / concluídos", count: orderSummary.ready, tone: "emerald" },
    ...(statusFilter === "received" ? [{ value: "received", label: "Recebidos", helper: "Ainda não aceitos", count: orderSummary.received, tone: "amber" }] : []),
  ];

  const orderItems = selectedOrder ? validItems.filter((item) => String(item.order_id) === String(selectedOrder.order_id)) : [];
  const orderPayments = selectedOrder ? validPayments.filter((item) => String(item.order_id) === String(selectedOrder.order_id)) : [];
  const orderHistory = selectedOrder
    ? data.history.filter((item) => String(item.order_id) === String(selectedOrder.order_id))
      .sort((a, b) => String(b.event_at || b.created_date || "").localeCompare(String(a.event_at || a.created_date || "")))
    : [];
  useEffect(() => {
    if (!selectedProduct || section !== "analytics") { setSelectedProductHistory([]); return; }
    let cancelled = false;
    setSelectedProductHistoryLoading(true);
    base44.functions.invoke("getDeliveryAnalytics", { mode: "product_detail", organization_id: selectedOrganization, key: selectedProduct.key, order_ids: selectedProduct.order_ids || [] })
      .then((response) => { if (!cancelled) setSelectedProductHistory(response?.data?.history || []); })
      .catch((error) => { if (!cancelled) { console.error("product_history_failed", error); toast.error("Não foi possível carregar o histórico do produto."); } })
      .finally(() => { if (!cancelled) setSelectedProductHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [selectedProduct, section, selectedOrganization]);

  const copyText = async (value) => {
    await navigator.clipboard.writeText(value);
    toast.success("Copiado");
  };

  const { renderOverview } = createOverviewPanel({
    overviewPeriod, setOverviewPeriod, overviewStart, setOverviewStart, overviewEnd, setOverviewEnd,
    productPeriodOptions, DateRangeFields, overviewPeriodLabel, overviewRevenue, overviewAverageTicket, overviewValidOrders, overviewCancelledOrders,
    overviewDeliveryFees, chartData, overviewReceivedOrders, overviewPreparingOrders, overviewReadyOrders, overviewCancelledValue, decisionInsights,
    hourlyData, hourlyOrdersTotal, peakHour, secondPeakHour, monthlyWeekdayData, monthlyWeekdayTotal, monthlyWeekdayOrders, bestWeekday, weekdayMonthLabel,
    overviewOrders, setOrderPeriod, setOrderStart, setOrderEnd, setStatusFilter, setSection,
    setSelectedOrder, MetricCard, OrderTable, Empty, HourlyTooltip, money
  });

  const { renderOrders } = createOrdersPanel({
    search, setSearch, statusFilter, setStatusFilter, orderPeriod, setOrderPeriod, serviceFilter, setServiceFilter, originFilter, setOriginFilter,
    orderSort, setOrderSort, orderAdvancedFiltersOpen, setOrderAdvancedFiltersOpen, orderOriginOptions, orderStatusCards, orderStart, setOrderStart,
    orderEnd, setOrderEnd, defaultDate, filteredOrders, orderSummary, setSelectedOrder, productPeriodOptions, DateRangeFields, MetricCard, OrderTable, Empty,
    money, periodDisplayLabel
  });

  const { renderCustomers, renderProducts } = createAnalyticsPanels({
    customerInsights, customerSearch, setCustomerSearch, customerPeriod, setCustomerPeriod, customerSort, setCustomerSort,
    customerStart, setCustomerStart, customerEnd, setCustomerEnd, customerStats, defaultDate,
    productSearch, setProductSearch, productPeriod, setProductPeriod, productGroup, setProductGroup, productSort, setProductSort,
    productStart, setProductStart, productEnd, setProductEnd, productGroups, productSummary, filteredProductStats, setSelectedProduct,
    productPeriodOptions, DateRangeFields, MetricCard, Empty, ProductFact, money, maskPhone, safeDate, periodDisplayLabel,
    productAdvancedFiltersOpen, setProductAdvancedFiltersOpen, customerAdvancedFiltersOpen, setCustomerAdvancedFiltersOpen
  });

  const { renderFinance } = createFinancePanel({
    financialSummary, financialSearch, setFinancialSearch, financialPeriod, setFinancialPeriod, financialMethod, setFinancialMethod,
    financeAdvancedFiltersOpen, setFinanceAdvancedFiltersOpen, financialMethodOptions, financialOrigin, setFinancialOrigin, financialOriginOptions,
    financialService, setFinancialService, financialMovement, setFinancialMovement, financialStart, setFinancialStart, financialEnd, setFinancialEnd,
    defaultDate, paidPayableTotal, paidPayableRows, approximateProfit, approximateMargin, pendingPayableTotal, pendingPayableRows, projectedResult,
    payablesOpen, setPayablesOpen, payableFormOpen, setPayableFormOpen, payableForm, setPayableForm, savePayable, payableRows, formatInputDate,
    startPayableEdit, payableUpdatingIds, togglePayablePaid, realOrderBalance, financialChannels, financialServiceStats, financialDetailsOpen,
    setFinancialDetailsOpen, filteredFinancialMovements, setSelectedOrder, paymentMethodLabel, orderChannelLabel, safeDate, productPeriodOptions,
    DateRangeFields, MetricCard, Empty, money
  });

  const renderAnalytics = () => (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-2">
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setAnalyticsTab("products")} className={`rounded-xl px-4 py-3 text-sm font-bold transition ${analyticsTab === "products" ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04] hover:text-white"}`}><Package className="mr-2 inline h-4 w-4" />Produtos</button>
          <button onClick={() => setAnalyticsTab("customers")} className={`rounded-xl px-4 py-3 text-sm font-bold transition ${analyticsTab === "customers" ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04] hover:text-white"}`}><Users className="mr-2 inline h-4 w-4" />Clientes</button>
        </div>
      </div>
      {analyticsLoading && <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/[0.04] px-4 py-3 text-sm text-cyan-200">Atualizando análise no servidor...</div>}
      {analyticsError && <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200">{analyticsError} Os dados anteriores permanecem na tela até a próxima atualização bem-sucedida.</div>}
      {analyticsData[analyticsTab]?.completeness?.complete === false && <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-100">A análise atingiu o limite de segurança da consulta. Os resultados exibidos podem representar apenas parte do histórico; reduza o período para uma leitura completa.</div>}
      {analyticsTab === "products" ? renderProducts() : renderCustomers()}
    </div>
  );

  const { renderIntegration } = createIntegrationPanel({
    data, selectedOrganization, availableTenants, currentUser, connected, lastEvent, dataQuery, dataAudit, integrationUpdating, setIntegrationUpdating,
    base44, queryClientInstance, toast, ProductFact, Empty, safeDate, copyText
  });

  const { renderGoals } = createGoalsPanel({
    data, selectedOrganization, orders, setGoalEditOpen, goalEditOpen, setGoalSaving, goalSaving,
    dayKey, isCancelled, money, MetricCard, base44, queryClientInstance, toast
  });

  const sections = {
    overview: renderOverview,
    orders: () => <OrdersWorkspace key={selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} renderExternalOrders={renderOrders} onExternalVisibleChange={setOrdersLegacyVisible} externalLoading={dataQuery.isLoading && !dataQuery.data} externalError={dataQuery.isError && !dataQuery.data} onOpenPos={() => setSection("pos")} />,
    native_orders: () => <NativeOrdersPanel selectedOrganization={selectedOrganization} currentUser={currentUser} />,
    kitchen: () => <KitchenPanel key={selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} />,
    pos: () => <PosPanel key={selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} exitGuardRef={posExitGuardRef} />,
    pos_report: () => <PosReportPanel selectedOrganization={selectedOrganization} />,
    finance: renderFinance,
    goals: renderGoals,
    analytics: renderAnalytics,
    products: () => <ProductsPanel key={selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} />,
    appointments: () => <ServiceRequestsPanel organizationId={selectedOrganization} currentUser={currentUser} />, 
    store: () => <SettingsErrorBoundary key={selectedOrganization}><StorePanel selectedOrganization={selectedOrganization} currentUser={currentUser}/></SettingsErrorBoundary>,
    nex: () => <SettingsErrorBoundary key={"nex:"+selectedOrganization}><NexPanel organizationId={selectedOrganization} currentUser={currentUser}/></SettingsErrorBoundary>,
    integration: () => <SettingsErrorBoundary key={"integrations:"+selectedOrganization}><IntegrationsWorkspace organizationId={selectedOrganization} currentUser={currentUser} renderInstaDelivery={renderIntegration}/></SettingsErrorBoundary>,
  };

  const warmOnNavigationIntent = (id) => {
    window.clearTimeout(navWarmTimer.current);
    if (!selectedOrganization || section === id) return;
    navWarmTimer.current = window.setTimeout(() => {
      const allowed = shouldWarmSection({
        organizationId: selectedOrganization, ready: true,
        visible: document.visibilityState !== "hidden",
        ...getClientNetworkHints(navigator),
      });
      if (!allowed) return;
      void sectionModules[id]?.().catch(() => null);
      if (!["finance", "goals"].includes(id)) return;
      const today = dayKey(new Date());
      const old = new Date();
      old.setDate(old.getDate() - 29);
      const monthStart = today.slice(0, 7) + "-01";
      const last30 = dayKey(old);
      const range = id === "finance" ? { start: last30 < monthStart ? last30 : monthStart, end: today } : {};
      void prefetchSectionData({
        queryClient: queryClientInstance,
        invoke: (name, payload) => base44.functions.invoke(name, payload),
        organizationId: selectedOrganization, section: id, range,
        visible: document.visibilityState !== "hidden", ...getClientNetworkHints(navigator),
      });
    }, 260);
  };

  const canLeavePos = () => section !== "pos" || !posExitGuardRef.current || posExitGuardRef.current();
  const navigateFromMenu = (id) => {
    if (id !== section && !canLeavePos()) return;
    window.clearTimeout(navWarmTimer.current);
    const toggle = document.getElementById("next-delivery-mobile-menu");
    if (toggle instanceof HTMLInputElement) toggle.checked = false;
    if (section === id) return;
    if (id !== "orders") setOrdersLegacyVisible(false);
    // Let the native drawer close paint first; then switch the heavy dashboard section.
    window.requestAnimationFrame(() => setSection(id));
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-black text-slate-200">
      <input id="next-delivery-mobile-menu" type="checkbox" className="peer sr-only" tabIndex={-1} aria-hidden="true" />
      <aside className="nd-safe-top nd-mobile-safe-bottom fixed inset-y-0 left-0 z-40 w-[min(86vw,18rem)] -translate-x-full border-r border-white/8 bg-black p-4 transition-transform duration-100 ease-out will-change-transform peer-checked:translate-x-0 sm:p-5 lg:w-72 lg:translate-x-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-300 to-fuchsia-400 font-black text-slate-950">N</div><div><p className="font-bold tracking-tight text-white">Next Delivery</p><p className="text-xs text-slate-500">Control</p></div></div>
          <label htmlFor="next-delivery-mobile-menu" aria-label="Fechar menu" className="flex h-11 w-11 touch-manipulation cursor-pointer items-center justify-center rounded-lg lg:hidden"><X className="h-5 w-5" /></label>
        </div>
        <nav className="mt-4 max-h-[calc(100dvh-14rem)] space-y-1 overflow-y-auto sm:mt-6 sm:space-y-1.5">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} onMouseEnter={() => warmOnNavigationIntent(id)} onMouseLeave={() => window.clearTimeout(navWarmTimer.current)} onFocus={() => warmOnNavigationIntent(id)} onClick={() => navigateFromMenu(id)} className={`flex w-full touch-manipulation items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition-colors duration-75 ${section === id ? "bg-white/8 text-white" : "text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"}`}>
              <Icon className={`h-4.5 w-4.5 ${section === id ? "text-cyan-300" : ""}`} />{label}
            </button>
          ))}
        </nav>
        <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-4 right-4 space-y-2 sm:left-5 sm:right-5">
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
            <div className="flex items-center gap-2 text-xs"><span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-300" : "bg-amber-300"}`} /><span className="text-slate-400">{connected ? "InstaDelivery conectado" : "Aguardando configuração"}</span></div>
            {currentUser?.email && <p className="mt-2 truncate text-[11px] text-slate-600">{currentUser.email}</p>}
          </div>
          <button onClick={() => { if (canLeavePos()) logout(true); }} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-rose-400/20 hover:bg-rose-400/10 hover:text-rose-200">
            <LogOut className="h-4 w-4" /> Sair da conta
          </button>
        </div>
      </aside>

      <label htmlFor="next-delivery-mobile-menu" aria-label="Fechar menu" className="fixed inset-0 z-30 hidden cursor-pointer touch-manipulation bg-black/60 peer-checked:block lg:hidden" />
      <main className="relative min-w-0 max-w-full lg:ml-72">
        <header className="nd-safe-top sticky top-0 z-20 border-b border-white/8 bg-black/95 px-3 pb-2.5 sm:px-5 sm:py-3 lg:px-6">
          <div className="mx-auto flex max-w-[1500px] min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <label htmlFor="next-delivery-mobile-menu" aria-label="Abrir menu" className="flex h-11 w-11 shrink-0 touch-manipulation cursor-pointer items-center justify-center rounded-lg hover:bg-white/5 lg:hidden"><Menu className="h-5 w-5" /></label>
              <div className="min-w-0"><h1 className="truncate text-base font-bold leading-tight text-white sm:text-lg">{navItems.find((item) => item.id === section)?.label||"Next Delivery"}</h1><p className="hidden text-xs text-slate-500 sm:block">{section === "orders" ? "Pedidos próprios e recebidos por integração" : "Gestão do seu estabelecimento"}</p></div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <QuickNavSearch items={navItems} currentSection={section} onNavigate={navigateFromMenu} userKey={`${selectedOrganization}:${currentUser?.email || "account"}`} />
              {currentUser?.role === "admin" && availableTenants.length > 0 && <select aria-label="Empresa em suporte" value={selectedOrganization} onChange={(event) => { if (canLeavePos()) setActiveOrganization(event.target.value); }} className="hidden max-w-[150px] rounded-xl border border-fuchsia-400/20 bg-black px-2.5 py-2 text-xs font-semibold text-fuchsia-200 outline-none sm:block sm:max-w-[220px]">
                {availableTenants.map((tenant) => <option key={tenant.organization_id} value={tenant.organization_id}>{tenant.name}</option>)}
              </select>}
              <button onClick={() => {
                if (section === "analytics") {
                  analyticsCacheRef.current.clear();
                  analyticsLoadedRef.current[analyticsTab] = { key: "", at: 0 };
                  setAnalyticsRefreshToken((value) => value + 1);
                } else if (needsHistoricalData) {
                  dataQuery.refetch();
                } else {
                  // Independent screens refresh their OWN mounted queries, not
                  // the disabled legacy history query for the whole app.
                  void queryClientInstance.invalidateQueries({
                    predicate: (query) => query.isActive() && query.queryKey?.[1] === selectedOrganization && query.queryKey?.[0] !== "flowcontrol-data",
                  });
                }
              }} disabled={section === "analytics" ? analyticsLoading : dataQuery.isFetching} aria-label="Atualizar dados" className="flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] text-xs font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50 sm:h-auto sm:w-auto sm:px-3 sm:py-2">
                <RefreshCw className={`h-3.5 w-3.5 ${(section === "analytics" ? analyticsLoading : dataQuery.isFetching) ? "animate-spin" : ""}`} /><span className="hidden sm:inline">{(section === "analytics" ? analyticsLoading : dataQuery.isFetching) ? "Sincronizando" : "Atualizar"}</span>
              </button>
            </div>
            {currentUser?.role === "admin" && availableTenants.length > 0 && <div className="w-full sm:hidden">
              <select aria-label="Empresa em suporte (celular)" value={selectedOrganization} onChange={(event) => { if (canLeavePos()) setActiveOrganization(event.target.value); }} className="h-10 w-full min-w-0 rounded-lg border border-fuchsia-400/20 bg-black px-3 text-sm font-semibold text-fuchsia-200 outline-none">
                {availableTenants.map((tenant) => <option key={tenant.organization_id} value={tenant.organization_id}>{tenant.name}</option>)}
              </select>
            </div>}
          </div>
        </header>
        <div className="nd-page mx-auto max-w-[1500px] p-3 sm:p-5 lg:p-6">
          <AppLoadBoundary key={section}>
          <Suspense fallback={<Loading />}>
            {["overview", "finance", "goals"].includes(section) && dataQuery.isLoading && !dataQuery.data
              ? <Loading />
              : ["overview", "finance", "goals"].includes(section) && dataQuery.isError && !dataQuery.data
                ? <Empty title="Não foi possível carregar os dados" detail="Confira as permissões das entidades e tente novamente." />
                : sections[section]()}
          </Suspense>
          </AppLoadBoundary>
        </div>
        <footer className="nd-mobile-safe-bottom mx-auto max-w-[1500px] px-3 sm:px-5 sm:pb-8 lg:px-6">
          <div className="flex flex-col gap-3 border-t border-white/8 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <div><span className="font-semibold text-slate-300">Um produto Next</span></div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <a href="https://instagram.com/nextflowss" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition hover:text-fuchsia-300"><Instagram className="h-3.5 w-3.5" />@nextflowss</a>
              <a href="https://wa.me/5598991733625" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition hover:text-emerald-300"><MessageCircle className="h-3.5 w-3.5" />WhatsApp (98) 99173-3625</a>
            </div>
          </div>
        </footer>
      </main>

      {payableEditingId && payableEditForm && (() => { const row = data.payables.find((item) => item.id === payableEditingId); if (!row) return null; return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => { setPayableEditingId(null); setPayableEditForm(null); }}><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Conta a pagar</p><h3 className="mt-1 text-lg font-bold text-white">Editar despesa</h3></div><button onClick={() => { setPayableEditingId(null); setPayableEditForm(null); }} className="rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2"><input value={payableEditForm.description} onChange={(e) => setPayableEditForm((v) => ({ ...v, description: e.target.value }))} placeholder="Nome da despesa" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><input value={payableEditForm.supplier} onChange={(e) => setPayableEditForm((v) => ({ ...v, supplier: e.target.value }))} placeholder="Fornecedor (opcional)" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><input inputMode="decimal" value={payableEditForm.amount} onChange={(e) => setPayableEditForm((v) => ({ ...v, amount: e.target.value }))} placeholder="Valor (R$)" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><input type="date" value={payableEditForm.due_date} onChange={(e) => setPayableEditForm((v) => ({ ...v, due_date: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><select value={payableEditForm.category} onChange={(e) => setPayableEditForm((v) => ({ ...v, category: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none"><option>Despesa fixa</option><option>Fornecedor</option><option>Aluguel</option><option>Energia</option><option>Internet</option><option>Folha / pessoal</option><option>Marketing</option><option>Impostos</option><option>Equipamentos</option><option>Outros</option></select><select value={payableEditForm.recurrence} onChange={(e) => setPayableEditForm((v) => ({ ...v, recurrence: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none"><option value="monthly">Recorrente todo mês</option><option value="once">Conta única</option></select><select value={payableEditForm.amount_mode} onChange={(e) => setPayableEditForm((v) => ({ ...v, amount_mode: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none"><option value="fixed">Valor fixo</option><option value="variable">Valor variável por mês</option></select><textarea value={payableEditForm.notes} onChange={(e) => setPayableEditForm((v) => ({ ...v, notes: e.target.value }))} placeholder="Observação (opcional)" className="min-h-24 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none sm:col-span-2" /></div><div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={() => savePayableEdit(row)} className="rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black">Salvar alterações</button><button type="button" onClick={() => setPayableDeleteTarget(row)} className="rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-2.5 text-sm font-bold text-rose-200">Excluir lançamento</button><button type="button" onClick={() => { setPayableEditingId(null); setPayableEditForm(null); }} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button></div></div></div>; })()}

      {payableDeleteTarget && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4" onClick={() => setPayableDeleteTarget(null)}><div className="w-full max-w-sm rounded-2xl border border-rose-400/20 bg-[#0a0a0a] p-5" onClick={(e) => e.stopPropagation()}><h3 className="text-lg font-bold text-white">Excluir lançamento?</h3><p className="mt-2 text-sm leading-6 text-slate-400">O lançamento <strong className="text-white">{payableDeleteTarget.description}</strong> deixará de entrar nos cálculos. Esta ação não marca a conta como paga.</p><div className="mt-5 grid grid-cols-2 gap-2"><button onClick={() => setPayableDeleteTarget(null)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button><button onClick={() => deletePayableOccurrence(payableDeleteTarget)} className="rounded-xl bg-rose-400 px-4 py-2.5 text-sm font-bold text-black">Excluir</button></div></div></div>}

      {payableRefundTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setPayableRefundTarget(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/10 text-amber-200"><RefreshCw className="h-5 w-5" /></div>
            <h3 className="mt-4 text-lg font-bold text-white">Estornar pagamento?</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">A despesa <strong className="text-slate-200">{payableRefundTarget.description}</strong> voltará para pendente. Depois disso você poderá editar o valor ou outros dados e marcar como paga novamente.</p>
            <div className="mt-5 grid grid-cols-2 gap-2"><button type="button" onClick={() => setPayableRefundTarget(null)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-300">Cancelar</button><button type="button" onClick={async () => { const row = payableRefundTarget; setPayableRefundTarget(null); await togglePayablePaid(row, true); }} className="rounded-xl border border-amber-300/30 bg-amber-300/15 px-4 py-2.5 text-sm font-bold text-amber-100">Sim, estornar</button></div>
          </div>
        </div>
      )}

      {selectedOrder && (
        <div className="next-delivery-overlay fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm" onClick={() => setSelectedOrder(null)}>
          <div className="next-delivery-drawer h-full border-l border-white/10 bg-black" onClick={(e) => e.stopPropagation()}>
            <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs uppercase tracking-[.2em] text-cyan-300">Pedido</p><h2 className="next-delivery-drawer__text mt-1 text-2xl font-bold text-white">#{selectedOrder.order_id}</h2></div><button aria-label="Fechar detalhes do pedido" onClick={() => setSelectedOrder(null)} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button></div>
            <div className="mt-5 flex min-w-0 max-w-full flex-wrap items-center gap-2"><StatusPill status={selectedOrder.status} label={selectedOrder.status_label} order={selectedOrder} /><ServicePill order={selectedOrder} /><span className="next-delivery-drawer__text text-sm text-slate-500">{safeDate(selectedOrder.sold_at)}</span></div>
            {selectedOrder._operational && <div className={`mt-4 rounded-xl border p-3 text-xs leading-5 ${selectedOrder._operational.needsUpdate ? "border-amber-400/20 bg-amber-400/[0.06] text-amber-100/80" : selectedOrder._operational.confidence === "inferred" ? "border-violet-400/20 bg-violet-400/[0.06] text-violet-100/80" : "border-cyan-400/15 bg-cyan-400/[0.04] text-slate-400"}`}><strong className="text-slate-200">Leitura do status:</strong> {selectedOrder._operational.confidence === "inferred" ? "finalização inferida pela modalidade" : "último status confirmado pelo webhook"}. {selectedOrder._operational.needsUpdate && <span className="font-semibold text-amber-200">Aguardando nova atualização. </span>}<span className="text-slate-500">{selectedOrder._operational.reason}</span></div>}
            {isCancelled(selectedOrder) && <div className="mt-5 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] p-4 text-sm leading-6 text-rose-100"><strong>Pedido cancelado.</strong> O valor abaixo é apenas histórico e não entra no faturamento.</div>}
            <div className="mt-6 grid min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-2">
              <Detail label={isCancelled(selectedOrder) ? "Valor cancelado" : "Valor"} value={money.format(Number(selectedOrder.sale_value || 0))} />
              <Detail label="Taxa de entrega" value={money.format(Number(selectedOrder.delivery_fee || 0))} />
              <Detail label="Cliente" value={selectedOrder.customer_name || "—"} />
              <Detail label="Telefone" value={maskPhone(selectedOrder.customer_phone)} />
              <Detail label="Origem do pedido" value={`${orderOriginLabel(selectedOrder)}${selectedOrder.origin == null ? "" : ` · código ${selectedOrder.origin}`}`} />
              {orderServiceType(selectedOrder) === "delivery" && <Detail label="Responsável pela entrega" value={Number(selectedOrder.delivery_responsible) === 2 ? "Marketplace" : Number(selectedOrder.delivery_responsible) === 1 ? "Loja" : "Não informado"} />}
              {orderServiceType(selectedOrder) === "delivery" && <div className="sm:col-span-2"><Detail label="Endereço de entrega" value={orderAddress(selectedOrder)} /></div>}
              {selectedOrder.scheduled_for && <div className="sm:col-span-2"><Detail label="Agendamento" value={selectedOrder.scheduled_for} /></div>}
            </div>

            <div className="mt-7">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-white">Histórico de status</h3>
                <span className="text-xs text-slate-500">{orderHistory.length} evento(s)</span>
              </div>
              <div className="mt-3 space-y-2">
                {orderHistory.length ? orderHistory.map((entry, index) => {
                  const fallbackState = ({ 1: "received", 2: "preparing", 3: "ready", 4: "cancelled" })[Number(entry.status)] || "awaiting_confirmation";
                  const historicalState = entry.operational_state || fallbackState;
                  const historicalOrder = {
                    ...selectedOrder,
                    status: entry.status,
                    status_label: entry.status_label,
                    _operational: {
                      state: historicalState,
                      label: entry.operational_state ? (entry.status_label || operationalLabels[historicalState]) : operationalLabels[historicalState],
                      confidence: entry.confidence || "confirmed",
                    },
                  };
                  return (
                    <div key={entry.id || `${entry.status}-${index}`} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-3">
                      <div className="min-w-0"><StatusPill status={entry.status} label={entry.status_label} order={historicalOrder} />{entry.confidence && <p className="mt-1 text-[10px] text-slate-600">{entry.confidence === "confirmed" ? "Confirmado" : entry.confidence === "inferred" ? "Inferido" : "Status não mapeado"}</p>}</div>
                      <span className="next-delivery-drawer__text text-right text-xs text-slate-500">{safeDate(entry.event_at || entry.created_date)}</span>
                    </div>
                  );
                }) : <p className="text-sm text-slate-500">Ainda não há mudanças de status registradas para este pedido.</p>}
              </div>
            </div>

            <div className="mt-7"><h3 className="font-semibold text-white">Itens</h3><div className="mt-3 space-y-2">{orderItems.length ? orderItems.map((item) => <div key={item.id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-sm"><div className="min-w-0"><p className="next-delivery-drawer__text font-medium text-slate-200">{item.quantity}× {item.description}</p><p className="next-delivery-drawer__text text-xs text-slate-600">{item.group_name}</p></div><span className="shrink-0 font-semibold text-white">{money.format(Number(item.total_value || 0))}</span></div>) : <p className="text-sm text-slate-500">Nenhum item informado.</p>}</div></div>
            <div className="mt-7"><h3 className="font-semibold text-white">Pagamento</h3><div className="mt-3 space-y-2">{orderPayments.length ? orderPayments.map((payment) => <div key={payment.id} className="flex min-w-0 flex-wrap justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-sm"><span className="next-delivery-drawer__text text-slate-400"><strong className="font-semibold text-slate-200">{paymentMethodLabel(payment.method_code)}</strong><span className="ml-2 text-xs text-slate-600">cód. {payment.method_code}</span></span><strong className="shrink-0 text-emerald-300">{money.format(Number(payment.amount || 0))}</strong></div>) : <p className="text-sm text-slate-500">Nenhum pagamento informado.</p>}</div></div>
            <div className="mt-7 rounded-xl border border-white/8 bg-white/[0.025] p-4 text-sm"><p className="text-xs uppercase tracking-wider text-slate-600">Documento protegido</p><p className="mt-1 text-slate-400">{maskDocument(selectedOrder.customer_national_id)}</p></div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <div className="next-delivery-overlay fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm" onClick={() => setSelectedProduct(null)}>
          <div className="next-delivery-drawer h-full border-l border-white/10 bg-black" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-[.2em] text-cyan-300">Histórico do produto</p>
                <h2 className="mt-1 break-words text-2xl font-bold text-white">{selectedProduct.description}</h2>
                <p className="mt-2 text-sm text-slate-500">{selectedProduct.group_name} · {periodDisplayLabel(productPeriod, productStart, productEnd)}</p>
              </div>
              <button onClick={() => setSelectedProduct(null)} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <ProductFact label="Unidades vendidas" value={selectedProduct.quantity} tone="cyan" />
              <ProductFact label="Pedidos" value={selectedProduct.orders} />
              <ProductFact label="Preço médio" value={money.format(selectedProduct.average_price)} />
              <ProductFact label="Ticket médio" value={money.format(selectedProduct.average_ticket)} tone="violet" />
            </div>
            <div className="mt-3 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-4">
              <p className="text-xs text-emerald-200/60">Faturamento do produto</p>
              <p className="mt-1 text-2xl font-bold text-emerald-300">{money.format(selectedProduct.revenue)}</p>
              <p className="mt-1 text-xs text-slate-500">{selectedProduct.revenue_share.toFixed(1).replace(".", ",")}% do faturamento dos produtos no período</p>
            </div>

            <div className="mt-7">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-white">Vendas no período</h3>
                <span className="text-xs text-slate-500">{selectedProductHistory.length} pedido(s)</span>
              </div>
              <div className="mt-3 space-y-2">
                {selectedProductHistoryLoading && <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-sm text-slate-500">Carregando histórico...</div>}
                {!selectedProductHistoryLoading && !selectedProductHistory.length && <p className="text-sm text-slate-500">Nenhuma venda encontrada para este produto no período.</p>}
                {selectedProductHistory.map((entry) => (
                  <button key={entry.order.id} onClick={() => { setSelectedOrder(entry.order); setSelectedProduct(null); }} className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-left transition hover:bg-white/[0.055]">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-white">#{entry.order.order_id}</p>
                      <p className="mt-1 truncate text-xs text-slate-500">{entry.order.customer_name || "Cliente sem nome"} · {safeDate(entry.order.sold_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold text-emerald-300">{money.format(entry.revenue)}</p>
                      <p className="mt-1 text-xs text-slate-500">{entry.quantity} unidade(s)</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderTable({ orders, onSelect }) {
  return (
    <>
      <div className="divide-y divide-white/5 md:hidden">
        {orders.map((order) => {
          const cancelled = isCancelled(order);
          return (
            <button key={order.id} onClick={() => onSelect(order)} className={`w-full p-4 text-left transition active:bg-white/[0.05] ${cancelled ? "bg-rose-400/[0.025]" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-bold text-white">#{order.order_id}</p>
                  <p className="mt-1 break-words text-sm font-medium text-slate-200">{order.customer_name || "Cliente sem nome"}</p>
                </div>
                <StatusPill status={order.status} label={order.status_label} order={order} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2"><ServicePill order={order} /><span className="text-[11px] text-slate-600">{orderOriginLabel(order)}</span>{order._operational?.needsUpdate && <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300/80"><Clock3 className="h-3 w-3" />Aguardando atualização</span>}</div>
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="min-w-0 text-xs leading-5 text-slate-500">
                  <p>{safeDate(order.sold_at)}</p>
                  <p>{maskPhone(order.customer_phone)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-bold ${cancelled ? "text-rose-300 line-through" : "text-emerald-300"}`}>{money.format(Number(order.sale_value || 0))}</p>
                  {cancelled && <p className="mt-0.5 text-[10px] uppercase tracking-wider text-rose-300/70">fora do total</p>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-white/8 bg-white/[0.025] text-xs uppercase tracking-wider text-slate-500">
            <tr><th className="px-5 py-4">Pedido</th><th className="px-5 py-4">Cliente</th><th className="px-5 py-4">Modalidade</th><th className="px-5 py-4">Data</th><th className="px-5 py-4">Status</th><th className="px-5 py-4 text-right">Valor</th><th className="w-10" /></tr>
          </thead>
          <tbody>{orders.map((order) => {
            const cancelled = isCancelled(order);
            return (
              <tr key={order.id} onClick={() => onSelect(order)} className={`cursor-pointer border-b border-white/5 transition last:border-0 hover:bg-white/[0.035] ${cancelled ? "bg-rose-400/[0.025]" : ""}`}>
                <td className="px-5 py-4 font-mono font-semibold text-white">#{order.order_id}</td>
                <td className="px-5 py-4"><p className="font-medium text-slate-200">{order.customer_name || "Cliente sem nome"}</p><p className="mt-0.5 text-xs text-slate-600">{maskPhone(order.customer_phone)}</p></td>
                <td className="px-5 py-4"><ServicePill order={order} /><p className="mt-1 text-[11px] text-slate-600">{orderOriginLabel(order)}</p></td>
                <td className="px-5 py-4 text-slate-400">{safeDate(order.sold_at)}</td>
                <td className="px-5 py-4"><StatusPill status={order.status} label={order.status_label} order={order} />{order._operational?.needsUpdate && <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300/75"><Clock3 className="h-3 w-3" />Aguardando atualização</p>}</td>
                <td className={`px-5 py-4 text-right font-bold ${cancelled ? "text-rose-300 line-through" : "text-emerald-300"}`}>{money.format(Number(order.sale_value || 0))}</td>
                <td className="pr-4 text-slate-600"><ChevronRight className="h-4 w-4" /></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </>
  );
}

function ProductFact({ label, value, tone = "default" }) {
  const valueClass = tone === "cyan" ? "text-cyan-300" : tone === "violet" ? "text-violet-300" : "text-slate-200";
  return <div className="rounded-xl border border-white/8 bg-black/15 p-3"><p className="text-[11px] text-slate-600">{label}</p><p className={`mt-1 break-words text-sm font-bold ${valueClass}`}>{value}</p></div>;
}

function Detail({ label, value }) {
  return <div className="min-w-0 max-w-full rounded-xl border border-white/8 bg-white/[0.03] p-3"><p className="text-xs text-slate-600">{label}</p><p className="next-delivery-drawer__text mt-1 text-sm font-semibold text-slate-200">{value}</p></div>;
}
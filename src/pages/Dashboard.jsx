import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, CheckCircle2, ChevronRight,
  CircleDollarSign, Clock3, Copy, Database, FileJson, Instagram, LayoutDashboard, Menu,
  MessageCircle, Package, PlugZap, Plus, ReceiptText, RefreshCw, Search, ShoppingBag, Store, Truck,
  UserPlus, Users, WalletCards, LogOut, X, Target
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import { base44 } from "@/api/base44Client";
import { queryClientInstance } from "@/lib/query-client";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit"
});
const dayKey = (value) => {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date(value));
  } catch { return ""; }
};
const safeDate = (value) => {
  try { return dateTime.format(new Date(value)); } catch { return "—"; }
};
const hourKey = (value) => {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23"
    }).format(new Date(value)));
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
const orderServiceLabel = (order) => orderFulfillmentLabel(order);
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
const operationalStateFromSource = (order, snapshot = null, events = []) => {
  const sortedEvents = [...events]
    .filter((event) => String(event.order_id) === String(order.order_id) && event.processing_status !== "error")
    .sort((a, b) => String(a.received_at || "").localeCompare(String(b.received_at || "")));
  const latestEvent = sortedEvents[sortedEvents.length - 1] || null;
  const rawPayloadStatus = Number(order?.raw_last_payload?.status);
  const sourceStatus = Number(
    latestEvent?.status
    ?? (Number.isFinite(rawPayloadStatus) ? rawPayloadStatus : undefined)
    ?? order.status
    ?? snapshot?.source_status
  );
  const latestAt = latestEvent?.received_at || order.last_event_at || snapshot?.last_source_event_at || order.sold_at;
  let state = null;
  let confidence = "confirmed";
  let reason = "último status recebido diretamente do webhook";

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
const productKey = (item) => item.item_id || item.external_item_code || item.description || `item-${item.id}`;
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
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  { id: "orders", label: "Pedidos", icon: ShoppingBag },
  { id: "finance", label: "Financeiro", icon: WalletCards },
  { id: "goals", label: "Metas", icon: Target },
  { id: "analytics", label: "Análises", icon: BarChart3 },
  { id: "integration", label: "Integrações", icon: PlugZap },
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
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-1 break-words text-xl font-bold tracking-tight sm:text-2xl ${valueColors[color] || "text-white"}`}>{value}</p>
      <p className="mt-2 text-xs leading-5 text-slate-500">{helper}</p>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex min-h-[420px] items-center justify-center">
      <RefreshCw className="h-7 w-7 animate-spin text-cyan-300" />
    </div>
  );
}

function Empty({ title, detail }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
      <Database className="mb-3 h-8 w-8 text-slate-600" />
      <p className="font-semibold text-slate-200">{title}</p>
      <p className="mt-1 max-w-md text-sm text-slate-500">{detail}</p>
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

function HourlyTooltip({ active, payload }) {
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState("products");
  const [analyticsData, setAnalyticsData] = useState({ products: null, customers: null });
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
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
  const [financeDetailsOpen, setFinanceDetailsOpen] = useState(false);
  const [orderSort, setOrderSort] = useState("recent");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [productPeriod, setProductPeriod] = useState("30d");
  const [productStart, setProductStart] = useState(defaultDate);
  const [productEnd, setProductEnd] = useState(defaultDate);
  const [productGroup, setProductGroup] = useState("all");
  const [productSort, setProductSort] = useState("quantity");
  const [productSearch, setProductSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [customerPeriod, setCustomerPeriod] = useState("30d");
  const [customerStart, setCustomerStart] = useState(defaultDate);
  const [customerEnd, setCustomerEnd] = useState(defaultDate);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerSort, setCustomerSort] = useState("orders_desc");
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
  const { logout } = useAuth();

  const accessQuery = useQuery({
    queryKey: ["delivery-access"],
    queryFn: async () => {
      const [user, tenants] = await Promise.all([base44.auth.me(), base44.entities.Tenant.list("name", 100)]);
      return { user, tenants: Array.isArray(tenants) ? tenants : [] };
    },
    staleTime: 30000,
  });
  const currentUser = accessQuery.data?.user;
  const availableTenants = accessQuery.data?.tenants || [];
  const selectedOrganization = activeOrganization || currentUser?.organization_id || availableTenants[0]?.organization_id || "";

  useEffect(() => {
    if (!activeOrganization && selectedOrganization) setActiveOrganization(selectedOrganization);
  }, [activeOrganization, selectedOrganization]);

  const serverRange = useMemo(() => {
    const rangeFor = (period, start, end) => {
      const today = dayKey(new Date());
      if (period === "all") return { all_history: true };
      if (period === "today") return { start: today, end: today };
      if (period === "yesterday") { const d = new Date(); d.setDate(d.getDate() - 1); const key = dayKey(d); return { start: key, end: key }; }
      if (period === "month") return { start: `${today.slice(0, 7)}-01`, end: today };
      if (period === "custom") return { start: start || end || today, end: end || start || today };
      const d = new Date(); d.setDate(d.getDate() - (period === "7d" ? 6 : 29)); return { start: dayKey(d), end: today };
    };
    if (section === "orders") return rangeFor(orderPeriod, orderStart, orderEnd);
    if (section === "finance") return rangeFor(financialPeriod, financialStart, financialEnd);
    if (section === "overview") return rangeFor(overviewPeriod, overviewStart, overviewEnd);
    return {};
  }, [section, orderPeriod, orderStart, orderEnd, financialPeriod, financialStart, financialEnd, overviewPeriod, overviewStart, overviewEnd]);

  const dataProfile = useMemo(() => {
    const common = [
      ["stores", () => base44.entities.Store.list("-last_webhook_at", 10)],
      ["orders", () => base44.entities.InstaOrder.list("-sold_at", 1000)],
    ];
    const profiles = {
      overview: [
        ["snapshots", () => base44.entities.OrderStateSnapshot.list("-last_source_event_at", 1000)],
        ["goals", () => base44.entities.OperationGoal.list("-month", 24)],
      ],
      orders: [
        ["items", () => base44.entities.OrderItem.list("-created_date", 5000)],
        ["payments", () => base44.entities.OrderPayment.list("-created_date", 5000)],
        ["history", () => base44.entities.OrderStatusHistory.list("-event_at", 2000)],
        ["snapshots", () => base44.entities.OrderStateSnapshot.list("-last_source_event_at", 1000)],
      ],
      finance: [
        ["payments", () => base44.entities.OrderPayment.list("-created_date", 5000)],
        ["history", () => base44.entities.OrderStatusHistory.list("-event_at", 2000)],
        ["payables", () => base44.entities.Payable.list("-due_date", 1000)],
      ],
      goals: [
        ["payables", () => base44.entities.Payable.list("-due_date", 1000)],
        ["goals", () => base44.entities.OperationGoal.list("-month", 24)],
      ],
      analytics: [],
      integration: [
        ["items", () => base44.entities.OrderItem.list("-created_date", 5000)],
        ["payments", () => base44.entities.OrderPayment.list("-created_date", 5000)],
        ["events", () => base44.entities.WebhookEvent.list("-received_at", 1000)],
        ["history", () => base44.entities.OrderStatusHistory.list("-event_at", 2000)],
        ["snapshots", () => base44.entities.OrderStateSnapshot.list("-last_source_event_at", 1000)],
        ["credentials", () => base44.entities.IntegrationCredential.list("-updated_date", 20)],
      ],
    };
    return [...common, ...(profiles[section] || [])];
  }, [section]);

  const dataQuery = useQuery({
    queryKey: ["flowcontrol-data", selectedOrganization, section, serverRange.start || "", serverRange.end || "", serverRange.all_history ? "all" : "range"],
    enabled: Boolean(selectedOrganization) && !accessQuery.isLoading,
    queryFn: async () => {
      const previous = queryClientInstance.getQueryData(["flowcontrol-data", selectedOrganization, section, serverRange.start || "", serverRange.end || "", serverRange.all_history ? "all" : "range"]) || {
        stores: [], orders: [], customers: [], items: [], payments: [], events: [], history: [], snapshots: [], payables: [], goals: [], credentials: [],
      };
      if (["overview", "orders", "finance", "goals"].includes(section)) {
        const response = await base44.functions.invoke("getDeliverySectionData", { section, organization_id: selectedOrganization, ...serverRange });
        if (response?.data?.ok === false) throw new Error(response.data.error || "DELIVERY_DATA_FAILED");
        return response?.data || previous;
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
    placeholderData: (previousData) => previousData,
    staleTime: section === "overview" || section === "orders" ? 3000 : 10000,
    refetchInterval: section === "overview" || section === "orders" ? 5000 : section === "finance" || section === "integration" ? 15000 : 30000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    let refreshTimer = null;
    let settleTimer = null;
    const invalidate = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization], refetchType: "active" });
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization], refetchType: "active" });
        }, 900);
      }, 120);
    };

    const unsubscribers = [
      base44.entities.Store.subscribe(invalidate),
      base44.entities.InstaOrder.subscribe(invalidate),
      base44.entities.Customer.subscribe(invalidate),
      base44.entities.OrderItem.subscribe(invalidate),
      base44.entities.OrderPayment.subscribe(invalidate),
      base44.entities.WebhookEvent.subscribe(invalidate),
      base44.entities.OrderStatusHistory.subscribe(invalidate),
      base44.entities.OrderStateSnapshot.subscribe(invalidate),
      base44.entities.Payable.subscribe(invalidate),
      base44.entities.OperationGoal.subscribe(invalidate),
      base44.entities.IntegrationCredential.subscribe(invalidate),
    ];

    return () => {
      window.clearTimeout(refreshTimer);
      window.clearTimeout(settleTimer);
      unsubscribers.forEach((unsubscribe) => unsubscribe?.());
    };
  }, []);

  const rawData = dataQuery.data || { stores: [], orders: [], customers: [], items: [], payments: [], events: [], history: [], snapshots: [], payables: [], goals: [], credentials: [] };
  const scopeRows = (rows = []) => selectedOrganization ? rows.filter((row) => row.organization_id === selectedOrganization) : rows;
  const data = {
    stores: scopeRows(rawData.stores), orders: scopeRows(rawData.orders), customers: scopeRows(rawData.customers),
    items: scopeRows(rawData.items), payments: scopeRows(rawData.payments), events: scopeRows(rawData.events),
    history: scopeRows(rawData.history), snapshots: scopeRows(rawData.snapshots), payables: scopeRows(rawData.payables),
    goals: scopeRows(rawData.goals), credentials: scopeRows(rawData.credentials),
  };

  const snapshotsByOrder = useMemo(() => new Map((data.snapshots || []).map((snapshot) => [String(snapshot.order_id), snapshot])), [data.snapshots]);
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
      ),
    })), [data.orders, snapshotsByOrder, eventsByOrder]);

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
  const overviewCancelledOrders = overviewOrders.filter(isCancelled);
  const overviewValidOrders = overviewOrders.filter((order) => !isCancelled(order));
  const overviewReceivedOrders = overviewOrders.filter((order) => order._operational?.state === "received");
  const overviewPreparingOrders = overviewOrders.filter((order) => order._operational?.state === "preparing");
  const overviewReadyOrders = overviewOrders.filter((order) => ["ready", "out_for_delivery", "completed"].includes(order._operational?.state));
  const overviewRevenue = overviewValidOrders.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
  const overviewCancelledValue = overviewCancelledOrders.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
  const overviewDeliveryFees = overviewValidOrders.reduce((sum, order) => sum + Number(order.delivery_fee || 0), 0);
  const overviewAverageTicket = overviewValidOrders.length ? overviewRevenue / overviewValidOrders.length : 0;
  const lastEvent = data.events[0];
  const connected = data.stores.some((store) => store.connection_status === "connected");

  const decisionInsights = useMemo(() => {
    const today = dayKey(new Date());
    const month = today.slice(0, 7);
    const currentGoal = [...(data.goals || [])]
      .filter((row) => row.month === month && (!row.organization_id || row.organization_id === selectedOrganization))
      .sort((a, b) => new Date(b.updated_date || b.created_date || 0) - new Date(a.updated_date || a.created_date || 0))[0];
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
    if (targetRevenue > 0) insights.push({ tone: paceDelta >= 0 ? "good" : "attention", title: paceDelta >= 0 ? "Meta no ritmo" : "Meta precisa de atenção", detail: paceDelta >= 0 ? `Você está ${money.format(paceDelta)} acima do ritmo esperado do mês.` : `Faltam ${money.format(Math.abs(paceDelta))} para alcançar o ritmo esperado até hoje.` });
    if (cancelPct > maxCancel) insights.push({ tone: "danger", title: "Cancelamentos acima da meta", detail: `Atual: ${cancelPct.toFixed(1).replace(".", ",")}% · limite definido: ${maxCancel.toFixed(1).replace(".", ",")}%` });
    else if (monthOrders.length) insights.push({ tone: "good", title: "Cancelamentos controlados", detail: `${cancelPct.toFixed(1).replace(".", ",")}% no mês · limite: ${maxCancel.toFixed(1).replace(".", ",")}%` });
    if (avgDailyRevenue > 0) {
      const delta = (todayRevenue / avgDailyRevenue - 1) * 100;
      insights.push({ tone: delta >= 0 ? "good" : "neutral", title: delta >= 0 ? "Hoje acima da média" : "Hoje abaixo da média recente", detail: `${Math.abs(delta).toFixed(0)}% ${delta >= 0 ? "acima" : "abaixo"} da média diária dos últimos 7 dias.` });
    }
    if (!insights.length) insights.push({ tone: "neutral", title: "Operação acompanhada", detail: "Assim que houver histórico e meta suficientes, o Next Delivery destacará o que exige sua atenção." });
    return insights.slice(0, 3);
  }, [orders, data.goals, selectedOrganization]);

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

      const entryRows = paymentRows.map((row) => ({
        ...row,
        key: `entry-${row.baseKey}`,
        type: "entry",
        order,
        movementAt: order.sold_at,
      }));

      if (!isCancelled(order)) return entryRows;

      const cancellationAt = cancellationByOrder.get(String(order.order_id)) || order.last_event_at || order.sold_at;
      const cancellationRows = paymentRows.map((row) => ({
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
    queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], (current) => {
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
    queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], (current) => !current?.payables ? current : ({ ...current, payables: current.payables.map((item) => item.id === row.id ? { ...item, status: "cancelled" } : item) }));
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
    queryClientInstance.setQueryData(["flowcontrol-data", selectedOrganization], (current) => !current?.payables ? current : ({ ...current, payables: current.payables.map((item) => item.id === row.id ? { ...item, ...patch } : item) }));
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
    if (section !== "analytics" || !selectedOrganization) return;
    let cancelled = false;
    const period = analyticsTab === "products" ? productPeriod : customerPeriod;
    const start = analyticsTab === "products" ? productStart : customerStart;
    const end = analyticsTab === "products" ? productEnd : customerEnd;
    setAnalyticsLoading(true);
    base44.functions.invoke("getDeliveryAnalytics", { mode: analyticsTab, organization_id: selectedOrganization, period, start, end })
      .then((response) => { if (!cancelled && response?.data?.ok) setAnalyticsData((current) => ({ ...current, [analyticsTab]: response.data[analyticsTab] })); })
      .catch((error) => { if (!cancelled) { console.error("analytics_load_failed", error); toast.error("Não foi possível carregar as análises."); } })
      .finally(() => { if (!cancelled) setAnalyticsLoading(false); });
    return () => { cancelled = true; };
  }, [section, analyticsTab, selectedOrganization, productPeriod, productStart, productEnd, customerPeriod, customerStart, customerEnd]);

  const customerStats = useMemo(() => {
    const term = customerSearch.toLowerCase().trim();
    const serverRows = analyticsData.customers?.rows || [];
    const sorters = {
      orders_desc: (a, b) => b.orders_count - a.orders_count || b.total_spent - a.total_spent,
      orders_asc: (a, b) => a.orders_count - b.orders_count || a.total_spent - b.total_spent,
      value_desc: (a, b) => b.total_spent - a.total_spent || b.orders_count - a.orders_count,
      value_asc: (a, b) => a.total_spent - b.total_spent || a.orders_count - b.orders_count,
      recent: (a, b) => String(b.last_order_at || "").localeCompare(String(a.last_order_at || "")),
    };
    return serverRows.filter((customer) => !term || [customer.name, customer.phone].some((value) => String(value || "").toLowerCase().includes(term))).sort(sorters[customerSort] || sorters.orders_desc);
  }, [analyticsData.customers, customerSearch, customerSort]);

  /* Legacy client-side customer aggregation retained temporarily for rollback comparison. */
  const legacyCustomerStats = useMemo(() => {
    const term = customerSearch.toLowerCase().trim();
    const rows = data.customers.map((customer) => {
      const row = /** @type {any} */ (customer);
      const normalizedName = String(row.name || "").trim();
      const normalizedPhone = String(row.phone || "").replace(/\D/g, "");
      const syntheticCounter = /balc[aã]o\s*express/i.test(normalizedName) || normalizedPhone === "11111111111";
      if (syntheticCounter) return null;
      const allCustomerOrders = orders.filter((order) => row.phone && order.customer_phone === row.phone);
      const matches = allCustomerOrders.filter((order) => matchesProductPeriod(order.sold_at, customerPeriod, customerStart, customerEnd));
      const validMatches = matches.filter((order) => !isCancelled(order));
      const cancelledMatches = matches.filter(isCancelled);
      const firstOrderAt = allCustomerOrders.reduce((earliest, order) => !earliest || String(order.sold_at || "") < String(earliest) ? order.sold_at : earliest, null);
      const firstOrderInPeriod = firstOrderAt && matchesProductPeriod(firstOrderAt, customerPeriod, customerStart, customerEnd);
      const totalSpent = validMatches.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
      return {
        ...row,
        orders_count: validMatches.length,
        cancelled_count: cancelledMatches.length,
        total_spent: totalSpent,
        average_ticket: validMatches.length ? totalSpent / validMatches.length : 0,
        last_order_at: matches.reduce((latest, order) => !latest || String(order.sold_at || "") > String(latest) ? order.sold_at : latest, null),
        is_new: Boolean(firstOrderInPeriod),
        relationship: validMatches.length >= 5 ? "Frequente" : validMatches.length >= 2 ? "Recorrente" : "Novo",
      };
    }).filter(Boolean).filter((customer) => {
      if (customer.orders_count + customer.cancelled_count <= 0) return false;
      return !term || [customer.name, customer.phone].some((value) => String(value || "").toLowerCase().includes(term));
    });
    const sorters = {
      orders_desc: (a, b) => b.orders_count - a.orders_count || b.total_spent - a.total_spent,
      orders_asc: (a, b) => a.orders_count - b.orders_count || a.total_spent - b.total_spent,
      value_desc: (a, b) => b.total_spent - a.total_spent || b.orders_count - a.orders_count,
      value_asc: (a, b) => a.total_spent - b.total_spent || a.orders_count - b.orders_count,
      recent: (a, b) => String(b.last_order_at || "").localeCompare(String(a.last_order_at || "")),
    };
    return rows.sort(sorters[customerSort] || sorters.orders_desc);
  }, [data.customers, orders, customerPeriod, customerStart, customerEnd, customerSearch, customerSort]);

  const customerInsights = useMemo(() => {
    if (analyticsData.customers?.insights) return analyticsData.customers.insights;
    const active = customerStats.filter((customer) => customer.orders_count > 0);
    const totalRevenue = active.reduce((sum, customer) => sum + customer.total_spent, 0);
    const totalOrders = active.reduce((sum, customer) => sum + customer.orders_count, 0);
    const byOrders = [...active].sort((a, b) => b.orders_count - a.orders_count || b.total_spent - a.total_spent);
    const byValue = [...active].sort((a, b) => b.total_spent - a.total_spent || b.orders_count - a.orders_count);
    const recurring = active.filter((customer) => customer.orders_count >= 2).length;
    return {
      total: active.length,
      recurring,
      recurrenceRate: active.length ? recurring / active.length * 100 : 0,
      newCustomers: active.filter((customer) => customer.is_new).length,
      averagePerCustomer: active.length ? totalRevenue / active.length : 0,
      averageTicket: totalOrders ? totalRevenue / totalOrders : 0,
      topOrders: byOrders[0] || null,
      topValue: byValue[0] || null,
    };
  }, [customerStats]);

  const productStats = useMemo(() => analyticsData.products?.rows || [], [analyticsData.products]);

  const legacyProductStats = useMemo(() => {
    const map = new Map();
    const validOrders = orders.filter((order) => !isCancelled(order) && Number(order.sale_value || 0) > 0 && matchesProductPeriod(order.sold_at, productPeriod, productStart, productEnd));
    const orderById = new Map(validOrders.map((order) => [String(order.order_id), order]));
    validItems.filter((item) => orderById.has(String(item.order_id))).forEach((item) => {
      const key = productKey(item);
      const order = orderById.get(String(item.order_id));
      const current = map.get(key) || {
        key,
        description: item.description || "Item sem descrição",
        group_name: item.group_name || "Sem grupo",
        quantity: 0,
        revenue: 0,
        orders: new Set(),
        last_sold_at: null,
      };
      current.quantity += Number(item.quantity || 0);
      current.revenue += Number(item.total_value || 0);
      current.orders.add(String(item.order_id));
      if (order?.sold_at && (!current.last_sold_at || String(order.sold_at) > String(current.last_sold_at))) current.last_sold_at = order.sold_at;
      map.set(key, current);
    });
    const rows = [...map.values()];
    const periodRevenue = rows.reduce((sum, item) => sum + item.revenue, 0);
    return rows.map((item) => ({
      ...item,
      order_ids: [...item.orders],
      orders: item.orders.size,
      average_price: item.quantity ? item.revenue / item.quantity : 0,
      average_ticket: item.orders.size ? item.revenue / item.orders.size : 0,
      revenue_share: periodRevenue ? (item.revenue / periodRevenue) * 100 : 0,
    }));
  }, [validItems, orders, productPeriod, productStart, productEnd]);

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
    return [...rows].sort(sorters[productSort] || sorters.quantity);
  }, [productStats, productSearch, productGroup, productSort]);

  const productSummary = useMemo(() => {
    if (!productSearch && productGroup === "all" && analyticsData.products?.summary) return analyticsData.products.summary;
    const revenue = filteredProductStats.reduce((sum, item) => sum + item.revenue, 0);
    const quantity = filteredProductStats.reduce((sum, item) => sum + item.quantity, 0);
    const productOrderOccurrences = filteredProductStats.reduce((sum, item) => sum + item.orders, 0);
    const champion = [...filteredProductStats].sort((a, b) => b.quantity - a.quantity)[0] || null;
    const byRevenue = [...filteredProductStats].sort((a, b) => b.revenue - a.revenue);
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
    { value: "received", label: "Recebidos", helper: "Ainda não aceitos", count: orderSummary.received, tone: "amber" },
    { value: "preparing", label: "Aceitos", helper: "Em preparação", count: orderSummary.preparing, tone: "cyan" },
    { value: "ready", label: "Prontos", helper: "Finalizados / concluídos", count: orderSummary.ready, tone: "emerald" },
    { value: "cancelled", label: "Cancelados", helper: "Fora da receita", count: orderSummary.cancelled, tone: "rose" },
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

  const renderOverview = () => (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="font-semibold text-white">Período do dashboard</h2><p className="mt-1 text-sm text-slate-500">Todos os cards e gráficos abaixo acompanham este período.</p></div>
          <p className="text-xs font-semibold text-cyan-300">{overviewPeriodLabel}</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3">
          <select aria-label="Período da visão geral" value={overviewPeriod} onChange={(event) => setOverviewPeriod(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
            {productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <DateRangeFields period={overviewPeriod} start={overviewStart} end={overviewEnd} onStart={setOverviewStart} onEnd={setOverviewEnd} />
      </div>

      <section className="rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-cyan-400/[0.07] to-transparent p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">Poder de decisão</p><h2 className="mt-1 text-lg font-bold text-white">Hoje, fique de olho</h2><p className="mt-1 text-sm text-slate-500">O Next Delivery cruza meta, vendas e cancelamentos para destacar o que merece atenção.</p></div><Activity className="mt-1 h-5 w-5 shrink-0 text-cyan-300" /></div>
        <div className="mt-4 grid gap-2.5 lg:grid-cols-3">
          {decisionInsights.map((insight, index) => <div key={`${insight.title}-${index}`} className={`rounded-xl border p-3.5 ${insight.tone === "danger" ? "border-rose-400/20 bg-rose-400/[0.07]" : insight.tone === "attention" ? "border-amber-400/20 bg-amber-400/[0.07]" : insight.tone === "good" ? "border-emerald-400/20 bg-emerald-400/[0.06]" : "border-white/10 bg-white/[0.035]"}`}><p className="text-sm font-bold text-white">{insight.title}</p><p className="mt-1 text-xs leading-5 text-slate-400">{insight.detail}</p></div>)}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Receita" value={money.format(overviewRevenue)} helper={`${overviewPeriodLabel} · cancelados excluídos`} color="green" />
        <MetricCard icon={ShoppingBag} label="Pedidos válidos" value={overviewValidOrders.length} helper={`${overviewOrders.length} pedido(s) no período`} color="cyan" />
        <MetricCard icon={BarChart3} label="Ticket médio" value={money.format(overviewAverageTicket)} helper="Somente pedidos válidos" color="violet" />
        <MetricCard icon={Truck} label="Taxas de entrega" value={money.format(overviewDeliveryFees)} helper={`Pedidos válidos · ${overviewPeriodLabel}`} color="pink" />
      </div>

      <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-4">
        <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-white">Operação no período</h2><p className="mt-0.5 text-xs text-slate-500">Toque em um status para abrir os pedidos de {overviewPeriodLabel.toLowerCase()}.</p></div><Activity className="h-4 w-4 text-cyan-300" /></div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            { value: "received", label: "Recebidos", count: overviewReceivedOrders.length, tone: "border-amber-400/15 bg-amber-400/[0.06] text-amber-200" },
            { value: "preparing", label: "Aceitos", count: overviewPreparingOrders.length, tone: "border-cyan-400/15 bg-cyan-400/[0.06] text-cyan-200" },
            { value: "ready", label: "Prontos", count: overviewReadyOrders.length, tone: "border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-200" },
            { value: "cancelled", label: "Cancelados", count: overviewCancelledOrders.length, tone: "border-rose-400/15 bg-rose-400/[0.06] text-rose-200" },
          ].map((item) => <button key={item.value} onClick={() => { setOrderPeriod(overviewPeriod); setOrderStart(overviewStart); setOrderEnd(overviewEnd); setStatusFilter(item.value); setSection("orders"); }} className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-3 text-left transition hover:brightness-125 ${item.tone}`}><span className="truncate text-xs font-semibold">{item.label}</span><strong className="text-lg text-white">{item.count}</strong></button>)}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span><strong className="text-slate-300">{overviewOrders.length}</strong> pedido(s) no total</span>
          {overviewCancelledOrders.length > 0 && <span className="text-rose-300/70">Cancelados: {money.format(overviewCancelledValue)}</span>}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_.9fr]">
        <div className="order-2 rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-white">Receita líquida nos últimos 7 dias</h2>
              <p className="mt-1 text-sm text-slate-500">Pedidos cancelados não entram no gráfico</p>
            </div>
            <BarChart3 className="h-5 w-5 text-cyan-300" />
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#ffffff0d" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} width={58} tickFormatter={(v) => `R$${v}`} />
                <Tooltip formatter={(value) => money.format(Number(value || 0))} contentStyle={{ background: "#000000", border: "1px solid #ffffff18", borderRadius: 12 }} />
                <Area type="monotone" dataKey="vendas" stroke="#22d3ee" strokeWidth={2.5} fill="url(#salesFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="order-1 rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-semibold text-white">Volume de pedidos por horário</h2>
              <p className="mt-1 text-sm text-slate-500">{overviewPeriodLabel} · {hourlyOrdersTotal} pedido(s) válido(s) distribuído(s) pelas 24h</p>
            </div>
            <Activity className="h-5 w-5 shrink-0 text-fuchsia-300" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-xl border border-fuchsia-400/15 bg-fuchsia-400/[0.06] p-3">
              <p className="text-[11px] text-fuchsia-200/60">Maior pico</p>
              <p className="mt-1 truncate text-sm font-bold text-white">{peakHour?.label || "Sem vendas"}</p>
              <p className="mt-1 text-xs text-slate-500">{peakHour ? `${peakHour.pedidos} pedido(s) · ${hourlyOrdersTotal ? ((peakHour.pedidos / hourlyOrdersTotal) * 100).toFixed(1).replace(".", ",") : "0"}% do período` : "—"}</p>
            </div>
            <div className="min-w-0 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.05] p-3">
              <p className="text-[11px] text-cyan-200/60">2º maior pico</p>
              <p className="mt-1 truncate text-sm font-bold text-white">{secondPeakHour?.label || "Sem vendas"}</p>
              <p className="mt-1 text-xs text-slate-500">{secondPeakHour ? `${secondPeakHour.pedidos} pedido(s) · ${hourlyOrdersTotal ? ((secondPeakHour.pedidos / hourlyOrdersTotal) * 100).toFixed(1).replace(".", ",") : "0"}% do período` : "—"}</p>
            </div>
          </div>

          <div className="mt-4 h-64 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlyData} margin={{ top: 8, right: 2, left: -28, bottom: 0 }}>
                <defs>
                  <linearGradient id="hourlyBars" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#e879f9" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.55} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#ffffff0d" vertical={false} />
                <XAxis dataKey="shortLabel" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 9 }} interval={1} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 10 }} />
                <Tooltip content={<HourlyTooltip />} cursor={{ fill: "#ffffff08" }} />
                <Bar dataKey="pedidos" fill="url(#hourlyBars)" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-center text-[11px] text-slate-600">Soma das barras: {hourlyOrdersTotal} pedido(s) · mesmo período do filtro · horários de Brasília · cancelados excluídos</p>
        </div>
      </div>

      <div className="rounded-2xl border border-white/8 bg-white/[0.035]">
        <div className="flex items-center justify-between border-b border-white/8 p-5">
          <div><h2 className="font-semibold text-white">Pedidos recentes</h2><p className="mt-1 text-sm text-slate-500">Últimos pedidos capturados</p></div>
          <button onClick={() => { setOrderPeriod(overviewPeriod); setOrderStart(overviewStart); setOrderEnd(overviewEnd); setStatusFilter("all"); setSection("orders"); }} className="text-sm font-semibold text-cyan-300 hover:text-cyan-200">Ver todos</button>
        </div>
        {overviewOrders.length ? (
          <OrderTable orders={[...overviewOrders].sort((a, b) => String(b.sold_at || "").localeCompare(String(a.sold_at || ""))).slice(0, 6)} onSelect={setSelectedOrder} />
        ) : (
          <div className="p-5"><Empty title="Nenhum pedido recebido" detail="Configure o webhook e use o botão “Enviar pedido teste” no InstaDelivery." /></div>
        )}
      </div>
    </div>
  );

  const renderOrders = () => {
    const toneClasses = {
      slate: "border-white/10 bg-white/[0.035] text-slate-300",
      amber: "border-amber-400/20 bg-amber-400/[0.07] text-amber-200",
      cyan: "border-cyan-400/20 bg-cyan-400/[0.07] text-cyan-200",
      violet: "border-violet-400/20 bg-violet-400/[0.07] text-violet-200",
      emerald: "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200",
      rose: "border-rose-400/20 bg-rose-400/[0.07] text-rose-200",
    };
    const filtersActive = search || statusFilter !== "all" || orderPeriod !== "today" || serviceFilter !== "all" || originFilter !== "all" || orderSort !== "recent";
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-semibold text-white">Controle operacional</h2>
              <p className="mt-1 text-sm text-slate-500">Filtre por status, modalidade, origem e período.</p>
            </div>
            <p className="text-xs text-slate-500">{filteredOrders.length} pedido(s) exibido(s)</p>
          </div>

          <label className="relative mt-4 block">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pedido, cliente, telefone ou marketplace" className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/40" />
          </label>

          <div className="mt-3 grid grid-cols-2 gap-2.5 md:max-w-2xl">
            <select aria-label="Período dos pedidos" value={orderPeriod} onChange={(event) => setOrderPeriod(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
              {productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <select aria-label="Modalidade do pedido" value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
              <option value="all">Todas as modalidades</option><option value="delivery">Delivery</option><option value="pickup">Retirada balcão</option><option value="counter_express">Balcão Express</option><option value="table">Mesa</option><option value="unknown">Não identificado</option>
            </select>
          </div>
          <button type="button" onClick={() => setOrderAdvancedFiltersOpen((value) => !value)} className="mt-3 text-xs font-semibold text-cyan-300">{orderAdvancedFiltersOpen ? "Ocultar filtros avançados" : "Mais filtros"}</button>
          {orderAdvancedFiltersOpen && <div className="mt-3 grid grid-cols-2 gap-2.5 md:max-w-2xl"><select aria-label="Origem do pedido" value={originFilter} onChange={(event) => setOriginFilter(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none"><option value="all">Todas as origens</option>{orderOriginOptions.map((origin) => <option key={origin.key} value={origin.key}>{origin.label}</option>)}</select><select aria-label="Ordenação dos pedidos" value={orderSort} onChange={(event) => setOrderSort(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none"><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="highest_value">Maior valor</option><option value="lowest_value">Menor valor</option></select></div>}
          <DateRangeFields period={orderPeriod} start={orderStart} end={orderEnd} onStart={setOrderStart} onEnd={setOrderEnd} />

          <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
            {orderStatusCards.map((card) => (
              <button key={card.value} onClick={() => setStatusFilter(card.value)} className={`min-w-0 rounded-xl border p-3 text-left transition hover:brightness-125 ${toneClasses[card.tone]} ${statusFilter === card.value ? "ring-2 ring-white/20" : "opacity-80"}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-xs font-semibold">{card.label}</p>
                  <strong className="text-lg leading-none text-white">{card.count}</strong>
                </div>
                <p className="mt-1 truncate text-[10px] text-slate-500">{card.helper}</p>
              </button>
            ))}
          </div>

          <div className="mt-3 rounded-xl border border-white/8 bg-black/10 px-3 py-2.5 text-[11px] leading-5 text-slate-500">
            <span className="font-semibold text-slate-300">Fluxo do webhook:</span> Recebido → Aceito → Pronto. No Next Delivery, <strong className="text-emerald-300">Pronto é o estado final</strong>. Cancelados ficam separados.
          </div>

          {filtersActive && <button onClick={() => { setSearch(""); setStatusFilter("all"); setOrderPeriod("today"); setOrderStart(defaultDate); setOrderEnd(defaultDate); setServiceFilter("all"); setOriginFilter("all"); setOrderSort("recent"); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <MetricCard icon={CircleDollarSign} label="Receita líquida" value={money.format(orderSummary.revenue)} helper={`${periodDisplayLabel(orderPeriod, orderStart, orderEnd)} · cancelados excluídos`} color="green" />
          <MetricCard icon={ShoppingBag} label="Pedidos válidos" value={orderSummary.valid} helper={`${orderSummary.total} recebido(s) no período`} color="cyan" />
          <MetricCard icon={Truck} label="Delivery" value={orderSummary.delivery} helper="Com endereço ou taxa de entrega" color="violet" />
          <MetricCard icon={Store} label="Retirada" value={orderSummary.pickup + orderSummary.counter_express} helper={`${orderSummary.pickup} Retirada balcão · ${orderSummary.counter_express} Balcão Express${orderSummary.table ? ` · ${orderSummary.table} Mesa` : ""}`} color="pink" />
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
          {filteredOrders.length ? <OrderTable orders={filteredOrders} onSelect={setSelectedOrder} /> : <div className="p-5"><Empty title="Nenhum pedido encontrado" detail="Altere os filtros ou aguarde novos pedidos." /></div>}
        </div>
      </div>
    );
  };

  const renderCustomers = () => (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="font-semibold text-white">Filtros de clientes</h2><p className="mt-1 text-sm text-slate-500">Veja quem comprou e compare o relacionamento no período.</p></div>
          <p className="text-xs text-slate-500">{customerInsights.total} cliente(s) real(is)</p>
        </div>
        <label className="relative mt-4 block">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          <input value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} placeholder="Buscar cliente ou telefone" className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/40" />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3">
          <select aria-label="Período dos clientes" value={customerPeriod} onChange={(event) => setCustomerPeriod(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
            {productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select aria-label="Ordenar clientes" value={customerSort} onChange={(event) => setCustomerSort(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
            <option value="orders_desc">Mais pedidos</option><option value="orders_asc">Menos pedidos</option><option value="value_desc">Maior valor comprado</option><option value="value_asc">Menor valor comprado</option><option value="recent">Mais recentes</option>
          </select>
        </div>
        <DateRangeFields period={customerPeriod} start={customerStart} end={customerEnd} onStart={setCustomerStart} onEnd={setCustomerEnd} />
        {(customerSearch || customerPeriod !== "30d" || customerSort !== "orders_desc") && <button onClick={() => { setCustomerSearch(""); setCustomerPeriod("30d"); setCustomerSort("orders_desc"); setCustomerStart(defaultDate); setCustomerEnd(defaultDate); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
      </div>

      <section className={`rounded-2xl border p-4 sm:p-5 ${customerInsights.recurrenceRate >= 30 ? "border-emerald-400/20 bg-emerald-400/[0.05]" : "border-amber-400/20 bg-amber-400/[0.05]"}`}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Leitura de clientes</p><h3 className="mt-1 text-lg font-bold text-white">{customerInsights.recurrenceRate >= 30 ? "Sua base está gerando recompra" : "Há espaço para aumentar a recompra"}</h3><p className="mt-2 text-sm leading-6 text-slate-400"><strong className="text-white">{customerInsights.recurrenceRate.toFixed(1).replace(".", ",")}%</strong> dos clientes do período fizeram 2 ou mais pedidos. {customerInsights.topValue ? <span>O cliente de maior valor gerou <strong className="text-emerald-300">{money.format(customerInsights.topValue.total_spent)}</strong>.</span> : null}</p></section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard icon={Users} label="Clientes" value={customerInsights.total} helper="Compraram no período" color="cyan" />
        <MetricCard icon={RefreshCw} label="Taxa de recorrência" value={`${customerInsights.recurrenceRate.toFixed(1).replace(".", ",")}%`} helper={`${customerInsights.recurring} cliente(s) com 2+ pedidos`} color="pink" />
        <MetricCard icon={UserPlus} label="Novos clientes" value={customerInsights.newCustomers} helper="Primeira compra no período" color="violet" />
        <MetricCard icon={CircleDollarSign} label="Média por cliente" value={money.format(customerInsights.averagePerCustomer)} helper={`Ticket médio ${money.format(customerInsights.averageTicket)}`} color="green" />
      </div>

      {(customerInsights.topOrders || customerInsights.topValue) && <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div><h2 className="font-semibold text-white">Destaques do período</h2><p className="mt-1 text-sm text-slate-500">Quem mais pediu e quem mais gerou receita.</p></div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-xl border border-fuchsia-400/15 bg-fuchsia-400/[0.06] p-3"><p className="text-[11px] text-fuchsia-200/60">Mais pedidos</p><p className="mt-1 truncate text-sm font-bold text-white">{customerInsights.topOrders?.name || "—"}</p><p className="mt-1 text-xs text-slate-500">{customerInsights.topOrders ? `${customerInsights.topOrders.orders_count} pedido(s)` : "—"}</p></div>
          <div className="min-w-0 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-3"><p className="text-[11px] text-emerald-200/60">Maior valor comprado</p><p className="mt-1 truncate text-sm font-bold text-white">{customerInsights.topValue?.name || "—"}</p><p className="mt-1 text-xs text-slate-500">{customerInsights.topValue ? money.format(customerInsights.topValue.total_spent) : "—"}</p></div>
        </div>
      </div>}

      {customerStats.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {customerStats.map((customer, index) => (
          <div key={customer.id} className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-fuchsia-400/10 font-bold text-fuchsia-300">{(customer.name || "?").slice(0, 1).toUpperCase()}</div><div><span className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">#{index + 1} no ranking</span><p className={`mt-1 text-[11px] font-semibold ${customer.relationship === "Frequente" ? "text-emerald-300" : customer.relationship === "Recorrente" ? "text-cyan-300" : "text-violet-300"}`}>{customer.relationship}</p></div></div>
              <span className="text-right text-xs leading-5 text-slate-600">{customer.orders_count} pedido(s){customer.cancelled_count ? <><br /><span className="text-rose-300/70">{customer.cancelled_count} cancelado(s)</span></> : null}</span>
            </div>
            <h3 className="mt-4 font-semibold text-white">{customer.name || "Cliente sem nome"}</h3>
            <p className="mt-1 text-sm text-slate-400">{maskPhone(customer.phone)}</p>
            <div className="mt-4 border-t border-white/8 pt-4 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Total comprado</span><strong className="text-emerald-300">{money.format(customer.total_spent)}</strong></div>
              <div className="mt-2 flex justify-between"><span className="text-slate-500">Ticket médio</span><span className="text-slate-300">{money.format(customer.average_ticket)}</span></div>
              <div className="mt-2 flex justify-between"><span className="text-slate-500">Último pedido</span><span className="text-slate-300">{safeDate(customer.last_order_at)}</span></div>
            </div>
          </div>
        ))}
      </div> : <Empty title="Nenhum cliente encontrado" detail="Altere o período ou a busca para visualizar outros clientes." />}
    </div>
  );

  const renderProducts = () => (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="mb-4">
          <h2 className="font-semibold text-white">Análise de produtos</h2>
          <p className="mt-1 text-sm text-slate-500">Compare desempenho e toque em um produto para abrir seu histórico. Pedidos cancelados ou zerados não entram nos cálculos.</p>
        </div>
        <label className="relative block">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Buscar produto ou grupo" className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/40" />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3">
          <select aria-label="Período dos produtos" value={productPeriod} onChange={(event) => { setProductPeriod(event.target.value); setProductGroup("all"); setSelectedProduct(null); }} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
            {productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select aria-label="Grupo dos produtos" value={productGroup} onChange={(event) => setProductGroup(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
            <option value="all">Todos os grupos</option>
            {productGroups.map((group) => <option key={group} value={group}>{group}</option>)}
          </select>
          <select aria-label="Classificação dos produtos" value={productSort} onChange={(event) => setProductSort(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">
            <option value="quantity">Mais vendidos</option>
            <option value="revenue">Maior faturamento</option>
            <option value="ticket">Maior ticket médio</option>
            <option value="orders">Mais pedidos</option>
            <option value="recent">Venda mais recente</option>
            <option value="low_sales">Menos vendidos</option>
          </select>
        </div>
        <DateRangeFields period={productPeriod} start={productStart} end={productEnd} onStart={setProductStart} onEnd={setProductEnd} />
        {(productSearch || productPeriod !== "30d" || productGroup !== "all" || productSort !== "quantity") && <button onClick={() => { setProductSearch(""); setProductPeriod("30d"); setProductStart(defaultDate); setProductEnd(defaultDate); setProductGroup("all"); setProductSort("quantity"); setSelectedProduct(null); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
      </div>

      {productSummary.products > 0 && <section className={`rounded-2xl border p-4 sm:p-5 ${productSummary.top5Share >= 70 ? "border-amber-400/20 bg-amber-400/[0.05]" : "border-cyan-400/20 bg-cyan-400/[0.04]"}`}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Leitura do mix</p><h3 className="mt-1 text-lg font-bold text-white">{productSummary.top5Share >= 70 ? "Seu faturamento está concentrado em poucos produtos" : "Seu faturamento está relativamente distribuído"}</h3><p className="mt-2 text-sm leading-6 text-slate-400">Os <strong className="text-white">5 produtos de maior faturamento</strong> representam <strong className={productSummary.top5Share >= 70 ? "text-amber-300" : "text-cyan-300"}>{productSummary.top5Share.toFixed(1).replace(".", ",")}%</strong> da receita dos produtos filtrados. {productSummary.top5[0] ? <span>O principal é <strong className="text-white">{productSummary.top5[0].description}</strong>, com {productSummary.top5[0].revenue_share.toFixed(1).replace(".", ",")}%.</span> : null}</p></section>}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Faturamento dos produtos" value={money.format(productSummary.revenue)} helper={`${periodDisplayLabel(productPeriod, productStart, productEnd)} · itens filtrados`} color="green" />
        <MetricCard icon={Package} label="Unidades vendidas" value={productSummary.quantity} helper={`${productSummary.products} produto(s) no resultado`} color="cyan" />
        <MetricCard icon={BarChart3} label="Concentração Top 5" value={`${productSummary.top5Share.toFixed(1).replace(".", ",")}%`} helper="Participação dos 5 líderes na receita" color="violet" />
        <MetricCard icon={ShoppingBag} label="Produto campeão" value={productSummary.champion?.description || "—"} helper={productSummary.champion ? `${productSummary.champion.quantity} unidade(s) vendida(s)` : "Sem vendas no período"} color="pink" />
      </div>

      {filteredProductStats.length ? (
        <div className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
          <div className="divide-y divide-white/5 md:hidden">
            {filteredProductStats.map((item, index) => (
              <button key={item.key} onClick={() => setSelectedProduct(item)} className="block w-full p-4 text-left transition active:bg-white/[0.05]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-600">#{index + 1} · {item.group_name}</p>
                    <h3 className="mt-1 break-words font-semibold text-white">{item.description}</h3>
                  </div>
                  <strong className="shrink-0 text-emerald-300">{money.format(item.revenue)}</strong>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <ProductFact label="Unidades" value={item.quantity} tone="cyan" />
                  <ProductFact label="Pedidos" value={item.orders} />
                  <ProductFact label="Preço médio" value={money.format(item.average_price)} />
                  <ProductFact label="Ticket médio" value={money.format(item.average_ticket)} tone="violet" />
                </div>
                <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                  <span>{item.revenue_share.toFixed(1).replace(".", ",")}% do faturamento</span>
                  <span>Última venda: {safeDate(item.last_sold_at)}</span>
                </div>
                <p className="mt-3 flex items-center justify-end gap-1 text-xs font-semibold text-cyan-300">Ver histórico <ChevronRight className="h-3.5 w-3.5" /></p>
              </button>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="border-b border-white/8 bg-white/[0.025] text-xs uppercase tracking-wider text-slate-500">
                <tr><th className="px-5 py-4">Produto</th><th className="px-5 py-4">Grupo</th><th className="px-5 py-4">Unidades</th><th className="px-5 py-4">Pedidos</th><th className="px-5 py-4">Preço médio</th><th className="px-5 py-4">Ticket médio</th><th className="px-5 py-4 text-right">Faturamento</th><th className="px-5 py-4 text-right">Última venda</th></tr>
              </thead>
              <tbody>{filteredProductStats.map((item, index) => (
                <tr key={item.key} onClick={() => setSelectedProduct(item)} className="cursor-pointer border-b border-white/5 last:border-0 hover:bg-white/[0.025]">
                  <td className="px-5 py-4"><span className="mr-3 text-slate-600">#{index + 1}</span><span className="font-medium text-white">{item.description}</span><p className="mt-1 pl-7 text-xs text-slate-600">{item.revenue_share.toFixed(1).replace(".", ",")}% do faturamento</p></td>
                  <td className="px-5 py-4 text-slate-400">{item.group_name}</td>
                  <td className="px-5 py-4 font-semibold text-cyan-300">{item.quantity}</td>
                  <td className="px-5 py-4 text-slate-300">{item.orders}</td>
                  <td className="px-5 py-4 text-slate-300">{money.format(item.average_price)}</td>
                  <td className="px-5 py-4 font-semibold text-violet-300">{money.format(item.average_ticket)}</td>
                  <td className="px-5 py-4 text-right font-semibold text-emerald-300">{money.format(item.revenue)}</td>
                  <td className="px-5 py-4 text-right text-xs text-slate-400">{safeDate(item.last_sold_at)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      ) : (
        <Empty title="Nenhum produto encontrado" detail="Altere o período, o grupo ou a busca para visualizar outros resultados." />
      )}
    </div>
  );

  const renderFinance = () => (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-white"><WalletCards className="h-5 w-5 text-cyan-300" />Financeiro</h2>
            <p className="mt-1 text-sm text-slate-500">Veja primeiro o resultado do caixa. Use os filtros apenas quando quiser comparar uma parte da operação.</p>
          </div>
          <p className="text-xs text-slate-500">{financialSummary.entryOrders} pedido(s) com entrada</p>
        </div>

        <label className="relative mt-4 block">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          <input value={financialSearch} onChange={(event) => setFinancialSearch(event.target.value)} placeholder="Pedido, cliente, pagamento ou origem" className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/40" />
        </label>

        <div className="mt-3 md:max-w-sm"><select aria-label="Período financeiro" value={financialPeriod} onChange={(event) => { setFinancialPeriod(event.target.value); setFinancialMethod("all"); }} className="w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40">{productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
        <button type="button" onClick={() => setFinanceAdvancedFiltersOpen((value) => !value)} className="mt-3 text-xs font-semibold text-cyan-300">{financeAdvancedFiltersOpen ? "Ocultar filtros avançados" : "Mais filtros"}</button>
        {financeAdvancedFiltersOpen && <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-3"><select aria-label="Forma de pagamento no financeiro" value={financialMethod} onChange={(event) => setFinancialMethod(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none"><option value="all">Todas as formas de pagamento</option>{financialMethodOptions.map((row) => <option key={row.code} value={row.code}>{row.label}</option>)}</select><select aria-label="Origem das vendas no financeiro" value={financialOrigin} onChange={(event) => { setFinancialOrigin(event.target.value); setFinancialMethod("all"); }} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none"><option value="all">Todas as origens</option>{financialOriginOptions.map((row) => <option key={row.key} value={row.key}>{row.label}</option>)}</select><select aria-label="Modalidade no financeiro" value={financialService} onChange={(event) => { setFinancialService(event.target.value); setFinancialMethod("all"); }} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none"><option value="all">Todas as modalidades</option><option value="delivery">Delivery</option><option value="pickup">Retirada balcão</option><option value="counter_express">Balcão Express</option><option value="table">Mesa</option><option value="unknown">Não identificado</option></select><select aria-label="Tipo de movimentação no financeiro" value={financialMovement} onChange={(event) => setFinancialMovement(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none"><option value="all">Entradas e cancelamentos</option><option value="entry">Somente entradas</option><option value="cancelled">Somente cancelamentos</option></select></div>}
        <DateRangeFields period={financialPeriod} start={financialStart} end={financialEnd} onStart={setFinancialStart} onEnd={setFinancialEnd} />

        {(financialPeriod !== "today" || financialMethod !== "all" || financialOrigin !== "all" || financialService !== "all" || financialMovement !== "all" || financialSearch) && <button onClick={() => { setFinancialPeriod("today"); setFinancialStart(defaultDate); setFinancialEnd(defaultDate); setFinancialMethod("all"); setFinancialOrigin("all"); setFinancialService("all"); setFinancialMovement("all"); setFinancialSearch(""); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
      </div>

      <div><p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Resultado atual</p><div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Receita líquida" value={money.format(financialSummary.net)} helper="Entradas menos cancelamentos" color="green" />
        <MetricCard icon={WalletCards} label="Despesas pagas" value={money.format(paidPayableTotal)} helper={`${paidPayableRows.length} conta(s) paga(s) no período`} color="rose" />
        <MetricCard icon={ArrowUpRight} label="Lucro aproximado" value={money.format(approximateProfit)} helper="Receita líquida menos despesas já pagas" color={approximateProfit >= 0 ? "cyan" : "rose"} />
        <MetricCard icon={BarChart3} label="Margem aproximada" value={`${approximateMargin.toFixed(1).replace(".", ",")}%`} helper="Calculada somente sobre despesas pagas" color="violet" />
      </div></div>
      <div><p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Próximos compromissos</p><div className="grid grid-cols-2 gap-3 sm:gap-4"><MetricCard icon={WalletCards} label="Despesas previstas" value={money.format(pendingPayableTotal)} helper={`${pendingPayableRows.length} conta(s) em aberto`} color="amber" /><MetricCard icon={ArrowUpRight} label="Resultado projetado" value={money.format(projectedResult)} helper="Se todas as contas em aberto forem pagas" color={projectedResult >= 0 ? "cyan" : "rose"} /></div></div>

      <section className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
        <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
          <button onClick={() => setPayablesOpen((value) => !value)} className="min-w-0 text-left">
            <h2 className="font-semibold text-white">Contas a pagar</h2>
            <p className="mt-1 text-sm text-slate-500">Despesas únicas e recorrentes usadas no cálculo do lucro aproximado.</p>
          </button>
          <button onClick={() => { setPayablesOpen(true); setPayableFormOpen((value) => !value); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200"><Plus className="h-4 w-4" />Nova conta</button>
        </div>
        {payablesOpen && <div className="border-t border-white/8">
          {payableFormOpen && <form onSubmit={savePayable} className="grid gap-3 border-b border-white/8 p-4 sm:grid-cols-2 sm:p-5">
            <input value={payableForm.description} onChange={(e) => setPayableForm((v) => ({ ...v, description: e.target.value }))} placeholder="Descrição da despesa" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
            <input value={payableForm.supplier} onChange={(e) => setPayableForm((v) => ({ ...v, supplier: e.target.value }))} placeholder="Fornecedor (opcional)" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
            <input inputMode="decimal" value={payableForm.amount} onChange={(e) => setPayableForm((v) => ({ ...v, amount: e.target.value }))} placeholder="Valor (R$)" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
            <input type="date" value={payableForm.due_date} onChange={(e) => setPayableForm((v) => ({ ...v, due_date: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
            <select value={payableForm.category} onChange={(e) => setPayableForm((v) => ({ ...v, category: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none"><option>Despesa fixa</option><option>Fornecedor</option><option>Aluguel</option><option>Energia</option><option>Internet</option><option>Folha / pessoal</option><option>Marketing</option><option>Impostos</option><option>Equipamentos</option><option>Outros</option></select>
            <select value={payableForm.recurrence} onChange={(e) => setPayableForm((v) => ({ ...v, recurrence: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none"><option value="monthly">Recorrente todo mês</option><option value="once">Conta única</option></select>
            <textarea value={payableForm.notes} onChange={(e) => setPayableForm((v) => ({ ...v, notes: e.target.value }))} placeholder="Observação (opcional)" className="min-h-20 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none sm:col-span-2" />
            <div className="flex gap-2 sm:col-span-2"><button type="submit" className="rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black">Salvar conta</button><button type="button" onClick={() => setPayableFormOpen(false)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button></div>
          </form>}
          <div className="divide-y divide-white/5">
            {payableRows.length ? payableRows.map((row) => <div key={row.id} className="p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-semibold text-white">{row.description}</p><span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">{row.recurrence === "monthly" ? "Mensal" : "Única"}</span>{row.amount_mode === "variable" && <span className="rounded-full border border-violet-400/20 bg-violet-400/10 px-2 py-0.5 text-[10px] text-violet-200">Valor variável</span>}</div><p className="mt-1 text-xs text-slate-500">{row.category || "Despesa"}{row.supplier ? ` · ${row.supplier}` : ""} · vence {formatInputDate(row.due_date)}</p><button type="button" onClick={() => startPayableEdit(row)} className={`mt-2 inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${row.status === "paid" ? "border-white/5 text-slate-600" : "border-cyan-400/20 bg-cyan-400/5 text-cyan-300"}`}>{row.status === "paid" ? "Estorne para editar" : "Editar despesa"}</button></div><div className="flex shrink-0 flex-col items-end gap-3 text-right"><strong className="block text-base font-bold text-rose-300 sm:text-lg">− {money.format(Number(row.amount || 0))}</strong><button type="button" disabled={payableUpdatingIds.has(row.id)} onClick={() => togglePayablePaid(row)} className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-[0.98] disabled:cursor-wait disabled:opacity-80 ${row.status === "paid" ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300" : "border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/15"}`}>{payableUpdatingIds.has(row.id) ? <><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Salvando</> : row.status === "paid" ? <><CheckCircle2 className="h-3.5 w-3.5" /> Pago</> : <><CheckCircle2 className="h-3.5 w-3.5" /> Marcar como pago</>}</button></div></div></div>) : <p className="p-4 text-sm text-slate-500 sm:p-5">Nenhuma despesa registrada neste período.</p>}
          </div>
        </div>}
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={ArrowUpRight} label="Entradas" value={money.format(financialSummary.gross)} helper={`${financialSummary.entryOrders} pedido(s) no filtro`} color="cyan" />
        <MetricCard icon={ArrowDownRight} label="Cancelamentos" value={money.format(financialSummary.cancelled)} helper={`${financialSummary.cancelledOrders} pedido(s) cancelado(s)`} color="rose" />
        <MetricCard icon={Truck} label="Taxas de entrega" value={money.format(financialSummary.deliveryFees)} helper="Pedidos com entrada no período" color="violet" />
        <MetricCard icon={CircleDollarSign} label="Saldo real dos pedidos" value={money.format(realOrderBalance)} helper="Entradas − cancelamentos − taxas de entrega" color="green" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.03]">
          <div className="border-b border-white/8 p-4"><h3 className="font-semibold text-white">Por origem</h3><p className="mt-1 text-xs text-slate-500">Onde a venda foi lançada.</p></div>
          <div className="divide-y divide-white/5">
            {financialChannels.length ? financialChannels.map((channel) => <div key={channel.label} className="flex items-center justify-between gap-4 p-4"><div className="min-w-0"><p className="break-words text-sm font-medium text-slate-200">{channel.label}</p><p className="mt-1 text-xs text-slate-600">{channel.orders} pedido(s){channel.cancelled ? ` · ${money.format(channel.cancelled)} cancelado` : ""}</p></div><strong className={channel.net < 0 ? "shrink-0 text-rose-300" : "shrink-0 text-emerald-300"}>{money.format(channel.net)}</strong></div>) : <p className="p-4 text-sm text-slate-500">Sem dados no filtro atual.</p>}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.03]">
          <div className="border-b border-white/8 p-4"><h3 className="font-semibold text-white">Por modalidade</h3><p className="mt-1 text-xs text-slate-500">Como o pedido foi atendido, independentemente de ter vindo do cardápio online ou do PDV.</p></div>
          <div className="divide-y divide-white/5">
            {financialServiceStats.length ? financialServiceStats.map((row) => <div key={row.type} className="flex items-center justify-between gap-4 p-4"><div><p className="text-sm font-medium text-slate-200">{row.label}</p><p className="mt-1 text-xs text-slate-600">{row.orders} pedido(s)</p></div><strong className={row.net < 0 ? "text-rose-300" : "text-emerald-300"}>{money.format(row.net)}</strong></div>) : <p className="p-4 text-sm text-slate-500">Sem dados no filtro atual.</p>}
          </div>
        </section>
      </div>

      <p className="px-1 text-[11px] leading-5 text-slate-600">Saldo operacional = valores informados pelo webhook menos cancelamentos registrados. Não representa conciliação bancária nem desconta taxas de adquirente que não sejam enviadas pelo InstaDelivery.</p>

      <section className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
        <button onClick={() => setFinancialDetailsOpen((value) => !value)} className="flex w-full items-center justify-between gap-4 p-4 text-left transition hover:bg-white/[0.025] sm:p-5">
          <div className="min-w-0"><h2 className="flex items-center gap-2 font-semibold text-white"><ReceiptText className="h-5 w-5 text-fuchsia-300" />Movimentações detalhadas</h2><p className="mt-1 text-sm text-slate-500">Abra somente quando precisar conferir pedido por pedido.</p></div>
          <div className="flex shrink-0 items-center gap-2"><span className="hidden text-xs text-slate-500 sm:inline">{filteredFinancialMovements.length} lançamento(s)</span><ChevronRight className={`h-4 w-4 text-slate-500 transition-transform ${financialDetailsOpen ? "rotate-90" : ""}`} /></div>
        </button>

        {financialDetailsOpen && <>
          <div className="border-t border-white/8 px-4 py-3 text-xs text-slate-600 sm:px-5">{filteredFinancialMovements.length} lançamento(s) encontrado(s)</div>

          {filteredFinancialMovements.length ? <>
          <div className="divide-y divide-white/5 md:hidden">
            {filteredFinancialMovements.map((row) => {
              const cancelled = row.type === "cancelled";
              return <button key={row.key} onClick={() => setSelectedOrder(row.order)} className="block w-full p-4 text-left transition active:bg-white/[0.05]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3"><div className={`mt-0.5 rounded-xl p-2 ${cancelled ? "bg-rose-400/10 text-rose-300" : "bg-emerald-400/10 text-emerald-300"}`}>{cancelled ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</div><div className="min-w-0"><p className="font-mono text-sm font-bold text-white">#{row.order.order_id}</p><p className="mt-1 break-words text-sm text-slate-300">{row.order.customer_name || "Cliente sem nome"}</p><p className="mt-1 text-xs text-slate-600">{paymentMethodLabel(row.methodCode)} · {orderChannelLabel(row.order)}</p></div></div>
                  <div className="shrink-0 text-right"><strong className={cancelled ? "text-rose-300" : "text-emerald-300"}>{cancelled ? "−" : "+"}{money.format(row.amount)}</strong><p className="mt-1 text-[11px] text-slate-600">{safeDate(row.movementAt)}</p></div>
                </div>
                {row.change > 0 && <p className="mt-2 pl-11 text-xs text-slate-500">Troco informado: {money.format(row.change)}</p>}
              </button>;
            })}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1080px] text-left text-sm">
              <thead className="border-b border-white/8 bg-white/[0.025] text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-4">Data</th><th className="px-5 py-4">Pedido</th><th className="px-5 py-4">Cliente</th><th className="px-5 py-4">Forma</th><th className="px-5 py-4">Canal</th><th className="px-5 py-4">Movimento</th><th className="px-5 py-4 text-right">Troco</th><th className="px-5 py-4 text-right">Valor</th></tr></thead>
              <tbody>{filteredFinancialMovements.map((row) => { const cancelled = row.type === "cancelled"; return <tr key={row.key} onClick={() => setSelectedOrder(row.order)} className="cursor-pointer border-b border-white/5 last:border-0 hover:bg-white/[0.025]"><td className="px-5 py-4 text-xs text-slate-400">{safeDate(row.movementAt)}</td><td className="px-5 py-4 font-mono font-semibold text-white">#{row.order.order_id}</td><td className="px-5 py-4 text-slate-300">{row.order.customer_name || "Cliente sem nome"}</td><td className="px-5 py-4"><p className="text-slate-200">{paymentMethodLabel(row.methodCode)}</p><p className="mt-0.5 text-xs text-slate-600">{row.methodCode ? `Código ${row.methodCode}` : "Código não informado"}</p></td><td className="px-5 py-4 text-slate-400">{orderChannelLabel(row.order)}</td><td className="px-5 py-4"><span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${cancelled ? "border-rose-400/20 bg-rose-400/10 text-rose-200" : "border-emerald-400/20 bg-emerald-400/10 text-emerald-200"}`}>{cancelled ? <ArrowDownRight className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}{cancelled ? "Cancelamento" : "Entrada"}</span></td><td className="px-5 py-4 text-right text-slate-400">{row.change > 0 ? money.format(row.change) : "—"}</td><td className={`px-5 py-4 text-right font-bold ${cancelled ? "text-rose-300" : "text-emerald-300"}`}>{cancelled ? "−" : "+"}{money.format(row.amount)}</td></tr>; })}</tbody>
            </table>
          </div>
          </> : <div className="p-5"><Empty title="Nenhuma movimentação encontrada" detail="Altere os filtros ou aguarde novos pedidos." /></div>}
        </>}
      </section>
    </div>
  );

  const renderAnalytics = () => (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-2">
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setAnalyticsTab("products")} className={`rounded-xl px-4 py-3 text-sm font-bold transition ${analyticsTab === "products" ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04] hover:text-white"}`}><Package className="mr-2 inline h-4 w-4" />Produtos</button>
          <button onClick={() => setAnalyticsTab("customers")} className={`rounded-xl px-4 py-3 text-sm font-bold transition ${analyticsTab === "customers" ? "bg-cyan-400/10 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04] hover:text-white"}`}><Users className="mr-2 inline h-4 w-4" />Clientes</button>
        </div>
      </div>
      {analyticsLoading && <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/[0.04] px-4 py-3 text-sm text-cyan-200">Atualizando análise no servidor...</div>}
      {analyticsTab === "products" ? renderProducts() : renderCustomers()}
    </div>
  );

  const renderEvents = () => data.events.length ? (
    <div className="space-y-3">
      {data.events.slice(0, 50).map((event) => (
        <div key={event.id} className="flex flex-col gap-3 rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:flex-row sm:items-center">
          <div className={`rounded-xl p-2.5 ${event.processing_status === "error" ? "bg-rose-400/10 text-rose-300" : "bg-emerald-400/10 text-emerald-300"}`}>
            <FileJson className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-white">Pedido #{event.order_id || "sem identificação"}</p>
            <p className="truncate text-xs text-slate-500">{event.error_message || `Evento ${event.processing_status}`}</p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-sm text-slate-300">{safeDate(event.received_at)}</p>
            <p className="mt-1 text-xs uppercase tracking-wider text-slate-600">{event.processing_status}</p>
          </div>
        </div>
      ))}
    </div>
  ) : <Empty title="Nenhum evento recebido" detail="Os pedidos e mudanças de status enviados pelo InstaDelivery aparecerão aqui." />;

  const integrationCredential = (data.credentials || []).find((row) => row.active !== false) || null;
  const integrationStoreId = integrationCredential?.store_id || data.stores[0]?.instadelivery_store_id || availableTenants.find((tenant) => tenant.organization_id === selectedOrganization)?.store_id || "—";
  const endpoint = integrationCredential?.webhook_key ? `${window.location.origin}/functions/instadeliveryWebhook?key=${encodeURIComponent(integrationCredential.webhook_key)}` : "Integração ainda não provisionada";
  const mcpEndpoint = integrationCredential?.mcp_token ? `${window.location.origin}/functions/instadeliveryMcp?key=${encodeURIComponent(integrationCredential.mcp_token)}` : "Integração ainda não provisionada";
  const manageIntegration = async (action) => {
    if (integrationUpdating || !selectedOrganization || !Number(integrationStoreId)) return;
    const warnings = { rotate: "Regenerar invalida imediatamente as URLs atuais de Webhook e MCP. Você precisará atualizar as integrações externas. Continuar?", revoke: "Revogar interrompe o Webhook e o MCP desta empresa imediatamente. Continuar?" };
    if (warnings[action] && !window.confirm(warnings[action])) return;
    setIntegrationUpdating(true);
    try {
      const response = await base44.functions.invoke("manageIntegrationCredential", { action, organization_id: selectedOrganization, store_id: Number(integrationStoreId) });
      if (response?.data?.error) throw new Error(response.data.message || response.data.error);
      await queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
      toast.success(action === "revoke" ? "Credenciais revogadas." : action === "rotate" ? "Novas credenciais geradas." : "Integração provisionada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar a integração.");
    } finally { setIntegrationUpdating(false); }
  };
  const renderIntegration = () => (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <div className="flex items-start gap-3">
            <div className={`rounded-xl p-2.5 ${connected ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>
              {connected ? <CheckCircle2 className="h-5 w-5" /> : <Clock3 className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-white">Status da integração</h2>
              <p className="mt-1 text-sm text-slate-500">{connected ? "Webhook de produção conectado" : "Aguardando o primeiro evento"}</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <ProductFact label="Negócio" value={integrationStoreId} />
            <ProductFact label="Processados" value={data.events.filter((event) => event.processing_status === "processed").length} tone="cyan" />
            <ProductFact label="Erros" value={data.events.filter((event) => event.processing_status === "error").length} tone={data.events.some((event) => event.processing_status === "error") ? "violet" : "default"} />
          </div>
          <p className="mt-4 text-xs text-slate-500">{lastEvent ? `Último evento recebido em ${safeDate(lastEvent.received_at)}` : "Nenhum evento recebido até agora."}</p>
        </div>

        <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.06] p-5">
          <div className="flex gap-3">
            <RefreshCw className={`mt-0.5 h-5 w-5 shrink-0 text-cyan-300 ${dataQuery.isFetching ? "animate-spin" : ""}`} />
            <div>
              <h2 className="font-semibold text-white">Atualização automática</h2>
              <p className="mt-1 text-sm leading-6 text-slate-400">Quando o webhook grava um pedido, o painel atualiza sozinho. Se um evento em tempo real não chegar, a conferência automática ocorre a cada 5 segundos.</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/15 p-3 text-xs"><span className="text-slate-500">Estado atual</span><strong className={dataQuery.isFetching ? "text-amber-300" : "text-emerald-300"}>{dataQuery.isFetching ? "Sincronizando" : "Dados atualizados"}</strong></div>
        </div>
      </div>

      {currentUser?.role === "admin" && <section className="rounded-2xl border border-white/8 bg-white/[0.03] p-4 sm:p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Credenciais da empresa</p><h2 className="mt-1 font-semibold text-white">Gerenciar acesso da integração</h2><p className="mt-1 text-sm text-slate-500">Cada empresa possui chaves próprias. Regenerar ou revogar afeta somente a empresa selecionada.</p></div><div className="flex flex-wrap gap-2">{integrationCredential ? <><button disabled={integrationUpdating} onClick={() => manageIntegration("rotate")} className="rounded-xl border border-amber-400/20 bg-amber-400/[0.08] px-4 py-2.5 text-sm font-semibold text-amber-200 disabled:opacity-50">{integrationUpdating ? "Atualizando..." : "Regenerar chaves"}</button><button disabled={integrationUpdating} onClick={() => manageIntegration("revoke")} className="rounded-xl border border-rose-400/20 bg-rose-400/[0.08] px-4 py-2.5 text-sm font-semibold text-rose-200 disabled:opacity-50">Revogar</button></> : <button disabled={integrationUpdating || !Number(integrationStoreId)} onClick={() => manageIntegration("provision")} className="rounded-xl bg-emerald-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-40">{integrationUpdating ? "Gerando..." : "Gerar integração"}</button>}</div></div></section>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.055] p-5">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-cyan-400/10 p-2.5 text-cyan-300"><Database className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Entrada de dados</p><h2 className="mt-1 font-bold text-white">Receber dados do InstaDelivery</h2><p className="mt-1 text-sm leading-6 text-slate-400">O Webhook é o endereço que você cadastra no InstaDelivery. É por ele que pedidos, pagamentos e mudanças de status chegam ao Next Delivery.</p></div></div>
          <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3"><p className="text-[11px] font-semibold text-slate-500">URL DO WEBHOOK · EXCLUSIVA DESTA EMPRESA</p><div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all text-xs text-cyan-200">{endpoint}</code><button disabled={!integrationCredential?.webhook_key} onClick={() => integrationCredential?.webhook_key && copyText(endpoint)} className="shrink-0 rounded-lg bg-cyan-300 px-3 py-2 text-xs font-bold text-black disabled:opacity-40"><Copy className="mr-1 inline h-3.5 w-3.5" />Copiar</button></div></div>
          <p className="mt-3 text-xs leading-5 text-slate-500">No InstaDelivery, cole este endereço no campo de URL do webhook do parceiro.</p>
        </section>
        <section className="rounded-2xl border border-fuchsia-400/20 bg-fuchsia-400/[0.055] p-5">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-fuchsia-400/10 p-2.5 text-fuchsia-300"><PlugZap className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-wider text-fuchsia-300">IA e automações</p><h2 className="mt-1 font-bold text-white">Conectar ao GPT, Claude ou n8n</h2><p className="mt-1 text-sm leading-6 text-slate-400">O MCP permite que uma IA consulte a operação: vendas, pedidos, clientes, produtos e formas de pagamento.</p></div></div>
          <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3"><p className="text-[11px] font-semibold text-slate-500">ENDEREÇO MCP · EXCLUSIVO DESTA EMPRESA</p><div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all text-xs text-fuchsia-200">{mcpEndpoint}</code><button disabled={!integrationCredential?.mcp_token} onClick={() => integrationCredential?.mcp_token && copyText(mcpEndpoint)} className="shrink-0 rounded-lg bg-fuchsia-300 px-3 py-2 text-xs font-bold text-black disabled:opacity-40"><Copy className="mr-1 inline h-3.5 w-3.5" />Copiar</button></div></div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Use esta conexão em agentes compatíveis com MCP. O WhatsApp poderá consumir a mesma inteligência através do n8n.</p>
        </section>
      </div>

      <details className="rounded-2xl border border-white/8 bg-white/[0.03] p-4 sm:p-5">
        <summary className="cursor-pointer list-none"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-white">Diagnóstico e conferência</h2><p className="mt-1 text-sm text-slate-500">Informações técnicas para verificar a integridade dos dados.</p></div><ChevronRight className="h-4 w-4 text-slate-500" /></div></summary>
        <div className="mt-5"><div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="font-semibold text-white">Conferência dos dados</h2><p className="mt-1 text-sm text-slate-500">O painel compara o que foi salvo com o último payload de cada pedido antes de somar.</p></div>
          <span className="text-xs text-slate-500">{dataAudit.orders} pedido(s) reais auditados</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <ProductFact label="Itens x venda" value={`${dataAudit.itemMatched}/${dataAudit.itemChecked}`} tone={dataAudit.itemMismatchOrders.length ? "violet" : "cyan"} />
          <ProductFact label="Pagamento x venda" value={`${dataAudit.paymentMatched}/${dataAudit.paymentChecked}`} tone={dataAudit.paymentMismatchOrders.length ? "violet" : "cyan"} />
          <ProductFact label="Atualização pendente" value={dataAudit.needsUpdateStatus} tone={dataAudit.needsUpdateStatus ? "violet" : "cyan"} />
          <ProductFact label="Registros antigos ignorados" value={dataAudit.ignoredStaleItems + dataAudit.ignoredStalePayments} tone={dataAudit.ignoredStaleItems + dataAudit.ignoredStalePayments ? "violet" : "cyan"} />
        </div>
        {(dataAudit.itemMismatchOrders.length > 0 || dataAudit.paymentMismatchOrders.length > 0) && <p className="mt-3 text-xs leading-5 text-amber-200/70">Há pedido(s) em que o valor do último payload não fecha com os registros normalizados. Eles continuam visíveis, mas ficam sinalizados para conferência em vez de serem tratados como matemática confiável.</p>}
        {(dataAudit.ignoredStaleItems > 0 || dataAudit.ignoredStalePayments > 0) && <p className="mt-2 text-xs leading-5 text-slate-500">Foram ignorados {dataAudit.ignoredStaleItems} item(ns) e {dataAudit.ignoredStalePayments} pagamento(s) de índices que não existem mais no último payload. Eles não entram nos totais.</p>}
        </div>
      </details>

      <details className="rounded-2xl border border-white/8 bg-white/[0.025] p-4 sm:p-5">
        <summary className="cursor-pointer list-none"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-white">Configuração técnica</h2><p className="mt-1 text-sm text-slate-500">Webhook de produção, segredos protegidos e MCP.</p></div><ChevronRight className="h-4 w-4 text-slate-500" /></div></summary>
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <Step number="1" title="Configuração do backend">
            <div className="mt-3 space-y-2 font-mono text-xs text-slate-300">
              <CodeRow label="ORGANIZATION_ID" value="nextflows" onCopy={copyText} />
              <CodeRow label="INSTADELIVERY_STORE_ID" value="135743" onCopy={copyText} />
              <CodeRow label="WEBHOOK_SECRET" value="Protegido no Base44" />
              <CodeRow label="MCP_TOKEN" value="Protegido no Base44" />
            </div>
          </Step>

          <Step number="2" title="URL do webhook">
            <p className="mt-2 text-sm leading-6 text-slate-400">No InstaDelivery, abra Configurações → Integrações e cole a URL no campo principal <strong className="text-white">URL do webhook do parceiro</strong>.</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
              <code className="min-w-0 flex-1 break-all text-xs text-cyan-200">{endpoint}</code>
              <button aria-label="Copiar URL do webhook" onClick={() => copyText(endpoint)} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"><Copy className="h-4 w-4" /></button>
            </div>
          </Step>

          <Step number="3" title="Recebimento em produção">
            <p className="mt-2 text-sm leading-6 text-slate-400">Depois de salvar no InstaDelivery, os novos pedidos e as mudanças de status aparecem automaticamente no histórico abaixo. O botão de pedido teste é opcional.</p>
          </Step>

          <Step number="4" title="URL do MCP">
            <p className="mt-2 text-sm leading-6 text-slate-400">Esta é a conexão de leitura que será usada pelo outro GPT quando você solicitar a configuração.</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
              <code className="min-w-0 flex-1 break-all text-xs text-fuchsia-200">{mcpEndpoint}</code>
              <button aria-label="Copiar URL do MCP" onClick={() => copyText(mcpEndpoint)} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"><Copy className="h-4 w-4" /></button>
            </div>
          </Step>
        </div>
      </details>

      <details className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.025]">
        <summary className="cursor-pointer list-none p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3"><div className="rounded-xl bg-violet-400/10 p-2.5 text-violet-300"><Activity className="h-5 w-5" /></div><div className="min-w-0"><h2 className="font-semibold text-white">Histórico de eventos</h2><p className="mt-0.5 truncate text-xs text-slate-500">Abra para consultar os registros recebidos do InstaDelivery</p></div></div>
            <span className="shrink-0 text-xs text-slate-500">{data.events.length}</span>
          </div>
        </summary>
        <div className="border-t border-white/8 p-4 sm:p-5">{renderEvents()}</div>
      </details>
    </div>
  );

  const renderGoals = () => {
    const nowKey = dayKey(new Date());
    const monthKey = nowKey.slice(0, 7);
    const goal = [...(data.goals || [])]
      .filter((row) => row.month === monthKey && (!row.organization_id || row.organization_id === selectedOrganization))
      .sort((a, b) => new Date(b.updated_date || b.created_date || 0) - new Date(a.updated_date || a.created_date || 0))[0]
      || { target_revenue: 35000, target_orders: 1500, target_margin_pct: 50, target_max_cancel_pct: 3 };
    const monthOrders = orders.filter((order) => dayKey(order.sold_at).startsWith(monthKey));
    const valid = monthOrders.filter((order) => Number(order.status) !== 4);
    const cancelled = monthOrders.filter((order) => Number(order.status) === 4);
    const revenue = valid.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
    const fees = valid.reduce((sum, order) => sum + Number(order.delivery_fee || 0), 0);
    const expenses = (data.payables || []).filter((row) => row.status !== "cancelled" && String(row.due_date || "").startsWith(monthKey)).reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const targetRevenue = Number(goal.target_revenue || 0);
    const targetMargin = Number(goal.target_margin_pct || 0);
    const recentCutoff = new Date(); recentCutoff.setDate(recentCutoff.getDate() - 6);
    const recentValid = orders.filter((order) => !isCancelled(order) && dayKey(order.sold_at) >= dayKey(recentCutoff) && dayKey(order.sold_at) <= nowKey);
    const recentRevenue = recentValid.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
    const recentTicket = recentValid.length ? recentRevenue / recentValid.length : (valid.length ? revenue / valid.length : 0);
    const ticket = valid.length ? revenue / valid.length : recentTicket;
    const targetOrders = recentTicket > 0 ? Math.ceil(targetRevenue / recentTicket) : Number(goal.target_orders || 0);
    const revenuePct = targetRevenue > 0 ? Math.min(100, revenue / targetRevenue * 100) : 0;
    const orderPct = targetOrders > 0 ? Math.min(100, valid.length / targetOrders * 100) : 0;
    const daysInMonth = new Date(Number(monthKey.slice(0,4)), Number(monthKey.slice(5,7)), 0).getDate();
    const dayOfMonth = Number(nowKey.slice(8,10));
    const elapsedPct = dayOfMonth / daysInMonth * 100;
    const remainingDays = Math.max(1, daysInMonth - dayOfMonth + 1);
    const revenueLeft = Math.max(0, targetRevenue - revenue);
    const ordersLeft = Math.max(0, targetOrders - valid.length);
    const dailyRevenueNeeded = revenueLeft / remainingDays;
    const dailyOrdersNeeded = Math.ceil(ordersLeft / remainingDays);
    const feeRate = revenue > 0 ? fees / revenue : (recentRevenue > 0 ? recentValid.reduce((sum, order) => sum + Number(order.delivery_fee || 0), 0) / recentRevenue : 0);
    const projectedFees = targetRevenue * feeRate;
    const projectedProfit = targetRevenue - expenses - projectedFees;
    const projectedMargin = targetRevenue > 0 ? projectedProfit / targetRevenue * 100 : 0;
    const desiredProfit = targetRevenue * (targetMargin / 100);
    const maxCostForTargetMargin = Math.max(0, targetRevenue - desiredProfit);
    const remainingCostBudget = maxCostForTargetMargin - expenses - projectedFees;
    const paceGapPct = revenuePct - elapsedPct;
    const cancelPct = monthOrders.length ? cancelled.length / monthOrders.length * 100 : 0;
    const progress = (label, pct, value, target) => <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><div className="flex items-center justify-between gap-3"><span className="text-sm text-slate-400">{label}</span><strong className="text-white">{pct.toFixed(1)}%</strong></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-white/8"><div className="h-full rounded-full bg-cyan-300 transition-all" style={{ width: `${pct}%` }} /></div><p className="mt-2 text-xs text-slate-500">{value} de {target}</p></div>;
    const openGoalEditor = () => setGoalEditOpen(true);
    const saveGoal = async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const revenueInput = Number(String(form.get("target_revenue") || "").replace(",", "."));
      const marginInput = Number(String(form.get("target_margin_pct") || "").replace(",", "."));
      const cancelInput = Number(String(form.get("target_max_cancel_pct") || "").replace(",", "."));
      const derivedOrders = recentTicket > 0 ? Math.ceil(revenueInput / recentTicket) : Number(goal.target_orders || 1);
      const patch = {
        target_revenue: revenueInput,
        target_orders: derivedOrders,
        target_margin_pct: marginInput,
        target_max_cancel_pct: cancelInput,
      };
      if (!Number.isFinite(patch.target_revenue) || patch.target_revenue <= 0 || !Number.isFinite(patch.target_margin_pct) || patch.target_margin_pct < 0 || patch.target_margin_pct > 100 || !Number.isFinite(patch.target_max_cancel_pct) || patch.target_max_cancel_pct < 0 || patch.target_max_cancel_pct > 100) {
        toast.error("Confira os valores da meta.");
        return;
      }
      const queryKey = ["flowcontrol-data", selectedOrganization];
      const previousData = queryClientInstance.getQueryData(queryKey);
      setGoalSaving(true);
      try {
        let savedGoal;
        if (goal.id) {
          savedGoal = await base44.entities.OperationGoal.update(goal.id, patch);
          savedGoal = { ...goal, ...patch, ...(savedGoal && typeof savedGoal === "object" ? savedGoal : {}) };
        } else {
          savedGoal = await base44.entities.OperationGoal.create({ organization_id: selectedOrganization, month: monthKey, ...patch });
          savedGoal = { organization_id: selectedOrganization, month: monthKey, ...patch, ...(savedGoal && typeof savedGoal === "object" ? savedGoal : {}) };
        }
        queryClientInstance.setQueryData(queryKey, (current) => {
          if (!current) return current;
          const existingGoals = Array.isArray(current.goals) ? current.goals : [];
          const nextGoals = goal.id
            ? existingGoals.map((row) => row.id === goal.id ? { ...row, ...savedGoal } : row)
            : [savedGoal, ...existingGoals.filter((row) => !(row.organization_id === selectedOrganization && row.month === monthKey))];
          return { ...current, goals: nextGoals };
        });
        setGoalEditOpen(false);
        toast.success("Meta salva e atualizada.");
      } catch (error) {
        if (previousData) queryClientInstance.setQueryData(queryKey, previousData);
        toast.error("Não foi possível salvar a meta.");
        console.error("goal_save_failed", error);
      } finally {
        setGoalSaving(false);
      }
    };
    return <div className="space-y-5">
      <section className="rounded-3xl border border-white/10 bg-white/[0.025] p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><div className="rounded-2xl bg-cyan-400/10 p-3 text-cyan-300"><Target className="h-6 w-6" /></div><div><h2 className="text-xl font-bold text-white">Meta da operação</h2><p className="mt-1 text-sm text-slate-500">Defina faturamento e margem. O Next Delivery calcula o volume de pedidos necessário com base no ticket recente.</p></div></div><button type="button" onClick={openGoalEditor} className="shrink-0 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-400/15">Editar meta</button></div>{goalEditOpen && <form onSubmit={saveGoal} className="mt-5 grid gap-3 rounded-2xl border border-white/10 bg-black/30 p-4 sm:grid-cols-2"><label className="text-xs text-slate-500">Meta de faturamento (R$)<input name="target_revenue" inputMode="decimal" defaultValue={goal.target_revenue ?? 35000} className="mt-1 w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none focus:border-cyan-400/40" /></label><label className="text-xs text-slate-500">Margem-alvo (%)<input name="target_margin_pct" inputMode="decimal" defaultValue={goal.target_margin_pct ?? 50} className="mt-1 w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none focus:border-cyan-400/40" /></label><label className="text-xs text-slate-500">Limite de cancelamentos (%)<input name="target_max_cancel_pct" inputMode="decimal" defaultValue={goal.target_max_cancel_pct ?? 3} className="mt-1 w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none focus:border-cyan-400/40" /></label><div className="rounded-xl border border-cyan-400/15 bg-cyan-400/[0.05] p-3"><p className="text-xs text-slate-500">Pedidos sugeridos automaticamente</p><p className="mt-1 text-xl font-bold text-cyan-200">{targetOrders}</p><p className="mt-1 text-xs text-slate-600">Base: ticket recente de {money.format(recentTicket)}</p></div><div className="flex gap-2 sm:col-span-2"><button type="submit" disabled={goalSaving} className="rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-60">{goalSaving ? "Salvando..." : "Salvar meta"}</button><button type="button" onClick={() => setGoalEditOpen(false)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button></div></form>}<div className="mt-5 grid gap-3 sm:grid-cols-2">{progress("Faturamento", revenuePct, money.format(revenue), money.format(targetRevenue))}{progress("Pedidos estimados", orderPct, `${valid.length} pedidos`, `${targetOrders} pedidos`)}</div></section>
      <div className="grid grid-cols-2 gap-3"><MetricCard icon={CircleDollarSign} label="Meta de faturamento" value={money.format(targetRevenue)} helper={`${money.format(dailyRevenueNeeded)}/dia ainda necessários`} color="green" /><MetricCard icon={ShoppingBag} label="Pedidos necessários" value={targetOrders} helper={`${dailyOrdersNeeded} pedido(s)/dia no ritmo atual`} color="cyan" /><MetricCard icon={ReceiptText} label="Ticket de referência" value={money.format(recentTicket)} helper="Média dos últimos 7 dias" color="violet" /><MetricCard icon={Target} label="Margem-alvo" value={`${targetMargin.toFixed(0)}%`} helper={`Projeção atual: ${projectedMargin.toFixed(1).replace(".", ",")}%`} color="pink" /></div>
      <section className={`rounded-3xl border p-5 ${paceGapPct >= 0 ? "border-emerald-400/20 bg-emerald-400/[0.05]" : "border-amber-400/20 bg-amber-400/[0.05]"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Ritmo do mês</p><h3 className="mt-1 text-lg font-bold text-white">{paceGapPct >= 0 ? "Você está acima do ritmo esperado" : "Você está abaixo do ritmo esperado"}</h3></div><strong className={paceGapPct >= 0 ? "text-emerald-300" : "text-amber-300"}>{paceGapPct >= 0 ? "+" : ""}{paceGapPct.toFixed(1).replace(".", ",")} p.p.</strong></div><p className="mt-2 text-sm text-slate-400">Até hoje, o mês consumiu {elapsedPct.toFixed(1).replace(".", ",")}% do calendário e você atingiu {revenuePct.toFixed(1).replace(".", ",")}% da meta de faturamento.</p><div className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><p className="text-slate-500">Falta faturar</p><p className="mt-1 font-bold text-white">{money.format(revenueLeft)}</p></div><div><p className="text-slate-500">Faltam pedidos estimados</p><p className="mt-1 font-bold text-white">{ordersLeft}</p></div><div><p className="text-slate-500">Cancelamentos</p><p className={`mt-1 font-bold ${cancelPct > Number(goal.target_max_cancel_pct || 3) ? "text-rose-300" : "text-emerald-300"}`}>{cancelPct.toFixed(1).replace(".", ",")}%</p><p className="text-xs text-slate-600">limite: {Number(goal.target_max_cancel_pct || 3).toFixed(1).replace(".", ",")}%</p></div><div><p className="text-slate-500">Taxa de entrega projetada</p><p className="mt-1 font-bold text-white">{money.format(projectedFees)}</p><p className="text-xs text-slate-600">{(feeRate * 100).toFixed(1).replace(".", ",")}% do faturamento atual</p></div></div></section>
      <section className="rounded-3xl border border-white/10 bg-white/[0.025] p-5"><h3 className="font-semibold text-white">Margem e limite de custos</h3><p className="mt-2 text-sm text-slate-500">Aqui o sistema compara a margem desejada com despesas e taxas projetadas para mostrar quanto ainda pode ser gasto sem ultrapassar a meta de margem.</p><div className="mt-4 grid grid-cols-2 gap-3"><MetricCard icon={WalletCards} label="Despesas cadastradas" value={money.format(expenses)} helper="Pagas e previstas no mês" color="rose" /><MetricCard icon={Truck} label="Taxas projetadas" value={money.format(projectedFees)} helper="Projeção pelo comportamento atual" color="violet" /><MetricCard icon={ArrowUpRight} label="Lucro projetado" value={money.format(projectedProfit)} helper={`${projectedMargin.toFixed(1).replace(".", ",")}% sobre a meta`} color={projectedMargin >= targetMargin ? "green" : "rose"} /><MetricCard icon={CircleDollarSign} label="Limite para outros custos" value={money.format(Math.max(0, remainingCostBudget))} helper={remainingCostBudget >= 0 ? "Orçamento restante para insumos e custos sem romper a margem-alvo" : `Margem-alvo já excedida em ${money.format(Math.abs(remainingCostBudget))}`} color={remainingCostBudget >= 0 ? "cyan" : "rose"} /></div></section>
      <p className="px-1 text-xs leading-5 text-slate-600">Meta gerencial, não resultado contábil. A projeção melhora conforme despesas, insumos, impostos e demais custos forem cadastrados.</p>
    </div>;
  };

  const sections = {
    overview: renderOverview,
    orders: renderOrders,
    finance: renderFinance,
    goals: renderGoals,
    analytics: renderAnalytics,
    integration: renderIntegration,
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-black text-slate-200">
      <aside className={`fixed inset-y-0 left-0 z-40 w-72 border-r border-white/8 bg-black/95 p-5 backdrop-blur-xl transition-transform lg:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-300 to-fuchsia-400 font-black text-slate-950">N</div><div><p className="font-bold tracking-tight text-white">Next Delivery</p><p className="text-xs text-slate-500">Control</p></div></div>
          <button className="lg:hidden" onClick={() => setMenuOpen(false)}><X className="h-5 w-5" /></button>
        </div>
        <nav className="mt-10 space-y-1.5">
          {nav.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => { setSection(id); setMenuOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition ${section === id ? "bg-white/8 text-white" : "text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"}`}>
              <Icon className={`h-4.5 w-4.5 ${section === id ? "text-cyan-300" : ""}`} />{label}
            </button>
          ))}
        </nav>
        <div className="absolute bottom-5 left-5 right-5 space-y-2">
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
            <div className="flex items-center gap-2 text-xs"><span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-300" : "bg-amber-300"}`} /><span className="text-slate-400">{connected ? "InstaDelivery conectado" : "Aguardando configuração"}</span></div>
            {currentUser?.email && <p className="mt-2 truncate text-[11px] text-slate-600">{currentUser.email}</p>}
          </div>
          <button onClick={() => logout(true)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-rose-400/20 hover:bg-rose-400/10 hover:text-rose-200">
            <LogOut className="h-4 w-4" /> Sair da conta
          </button>
        </div>
      </aside>

      {menuOpen && <button aria-label="Fechar menu" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} />}
      <main className="relative min-w-0 max-w-full lg:ml-72">
        <header className="sticky top-0 z-20 border-b border-white/8 bg-black/90 px-4 py-4 backdrop-blur-xl sm:px-7">
          <div className="mx-auto flex max-w-[1500px] items-center justify-between">
            <div className="flex items-center gap-3">
              <button className="rounded-lg p-2 hover:bg-white/5 lg:hidden" onClick={() => setMenuOpen(true)}><Menu className="h-5 w-5" /></button>
              <div><h1 className="text-lg font-bold text-white">{nav.find((item) => item.id === section)?.label}</h1><p className="hidden text-xs text-slate-500 sm:block">Operação espelhada do InstaDelivery</p></div>
            </div>
            <div className="flex items-center gap-2">
              {currentUser?.role === "admin" && availableTenants.length > 0 && <select aria-label="Empresa em suporte" value={selectedOrganization} onChange={(event) => setActiveOrganization(event.target.value)} className="max-w-[150px] rounded-xl border border-fuchsia-400/20 bg-black px-2.5 py-2 text-xs font-semibold text-fuchsia-200 outline-none sm:max-w-[220px]">
                {availableTenants.map((tenant) => <option key={tenant.organization_id} value={tenant.organization_id}>{tenant.name}</option>)}
              </select>}
              <button onClick={() => dataQuery.refetch()} disabled={dataQuery.isFetching} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">
                <RefreshCw className={`h-3.5 w-3.5 ${dataQuery.isFetching ? "animate-spin" : ""}`} /><span className="hidden sm:inline">{dataQuery.isFetching ? "Sincronizando" : "Atualizar"}</span>
              </button>
            </div>
          </div>
        </header>
        <div className="mx-auto max-w-[1500px] p-4 sm:p-7">
          {dataQuery.isLoading && !dataQuery.data ? <Loading /> : dataQuery.isError && !dataQuery.data ? <Empty title="Não foi possível carregar os dados" detail="Confira as permissões das entidades e tente novamente." /> : sections[section]()}
        </div>
        <footer className="mx-auto max-w-[1500px] px-4 pb-8 sm:px-7 sm:pb-10">
          <div className="flex flex-col gap-3 border-t border-white/8 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <div><span className="font-semibold text-slate-300">Um produto Next</span><span className="mx-2 text-slate-700">•</span><span>Next Flows</span></div>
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

function Step({ number, title, children }) {
  return <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5"><div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-300 to-fuchsia-400 text-sm font-black text-slate-950">{number}</span><h3 className="font-semibold text-white">{title}</h3></div><div className="pl-11">{children}</div></div>;
}
function CodeRow({ label, value, onCopy = null }) {
  return <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/20 px-3 py-2"><span className="text-cyan-300">{label}</span><span className="text-slate-600">=</span><span className="min-w-0 flex-1 truncate">{value}</span>{onCopy && <button onClick={() => onCopy(value)} className="text-slate-500 hover:text-white"><Copy className="h-3.5 w-3.5" /></button>}</div>;
}
function Detail({ label, value }) {
  return <div className="min-w-0 max-w-full rounded-xl border border-white/8 bg-white/[0.03] p-3"><p className="text-xs text-slate-600">{label}</p><p className="next-delivery-drawer__text mt-1 text-sm font-semibold text-slate-200">{value}</p></div>;
}

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, BarChart3, CheckCircle2, ChevronRight, CircleDollarSign, Clock3,
  Copy, Database, FileJson, LayoutDashboard, Menu, Package,
  PlugZap, RefreshCw, Search, ShieldCheck, ShoppingBag, Users, X
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import { base44 } from "@/api/base44Client";
import { queryClientInstance } from "@/lib/query-client";
import { toast } from "sonner";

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

const nav = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  { id: "orders", label: "Pedidos", icon: ShoppingBag },
  { id: "customers", label: "Clientes", icon: Users },
  { id: "products", label: "Produtos", icon: Package },
  { id: "events", label: "Eventos", icon: Activity },
  { id: "integration", label: "Integração", icon: PlugZap },
];

function StatusPill({ status, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1 text-xs font-semibold text-cyan-200">
      <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
      {label || `Status ${status ?? "—"}`}
    </span>
  );
}

function MetricCard({ icon: Icon, label, value, helper, color = "cyan" }) {
  const colors = {
    cyan: "from-cyan-400/20 to-cyan-400/5 text-cyan-300 border-cyan-400/20",
    pink: "from-fuchsia-400/20 to-fuchsia-400/5 text-fuchsia-300 border-fuchsia-400/20",
    violet: "from-violet-400/20 to-violet-400/5 text-violet-300 border-violet-400/20",
    green: "from-emerald-400/20 to-emerald-400/5 text-emerald-300 border-emerald-400/20",
  };
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5 shadow-2xl shadow-black/10">
      <div className={`mb-5 inline-flex rounded-xl border bg-gradient-to-br p-2.5 ${colors[color]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-white">{value}</p>
      <p className="mt-2 text-xs text-slate-500">{helper}</p>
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

export default function Dashboard() {
  const [section, setSection] = useState("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState(null);

  const dataQuery = useQuery({
    queryKey: ["flowcontrol-data"],
    queryFn: async () => {
      const [stores, orders, customers, items, payments, events] = await Promise.all([
        base44.entities.Store.list("-last_webhook_at", 10),
        base44.entities.InstaOrder.list("-sold_at", 1000),
        base44.entities.Customer.list("-last_order_at", 1000),
        base44.entities.OrderItem.list("-created_date", 5000),
        base44.entities.OrderPayment.list("-created_date", 5000),
        base44.entities.WebhookEvent.list("-received_at", 300),
      ]);
      return { stores, orders, customers, items, payments, events };
    },
    staleTime: 15000,
    refetchInterval: 30000,
  });

  useEffect(() => {
    const invalidate = () => queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data"] });
    const offOrders = base44.entities.InstaOrder.subscribe(invalidate);
    const offEvents = base44.entities.WebhookEvent.subscribe(invalidate);
    return () => { offOrders?.(); offEvents?.(); };
  }, []);

  const data = dataQuery.data || { stores: [], orders: [], customers: [], items: [], payments: [], events: [] };
  const today = dayKey(new Date());
  const todayOrders = data.orders.filter((order) => dayKey(order.sold_at) === today);
  const todayRevenue = todayOrders.reduce((sum, order) => sum + Number(order.sale_value || 0), 0);
  const averageTicket = todayOrders.length ? todayRevenue / todayOrders.length : 0;
  const lastEvent = data.events[0];
  const connected = data.stores.some((store) => store.connection_status === "connected");

  const chartData = useMemo(() => {
    const rows = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const key = dayKey(date);
      const orders = data.orders.filter((item) => dayKey(item.sold_at) === key);
      rows.push({
        key,
        label: new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "America/Sao_Paulo" }).format(date).replace(".", ""),
        vendas: orders.reduce((sum, order) => sum + Number(order.sale_value || 0), 0),
        pedidos: orders.length,
      });
    }
    return rows;
  }, [data.orders]);

  const customerStats = useMemo(() => data.customers.map((customer) => {
    const row = /** @type {any} */ (customer);
    const matches = data.orders.filter((order) => row.phone && order.customer_phone === row.phone);
    return {
      ...row,
      orders_count: matches.length,
      total_spent: matches.reduce((sum, order) => sum + Number(order.sale_value || 0), 0),
    };
  }).sort((a, b) => b.total_spent - a.total_spent), [data.customers, data.orders]);

  const productStats = useMemo(() => {
    const map = new Map();
    data.items.forEach((item) => {
      const key = item.item_id || item.external_item_code || item.description || `item-${item.id}`;
      const current = map.get(key) || {
        key, description: item.description || "Item sem descrição", group_name: item.group_name || "Sem grupo",
        quantity: 0, revenue: 0, orders: new Set(),
      };
      current.quantity += Number(item.quantity || 0);
      current.revenue += Number(item.total_value || 0);
      current.orders.add(item.order_id);
      map.set(key, current);
    });
    return [...map.values()].map((item) => ({ ...item, orders: item.orders.size })).sort((a, b) => b.quantity - a.quantity);
  }, [data.items]);

  const filteredOrders = data.orders.filter((order) => {
    const term = search.toLowerCase().trim();
    const matchesSearch = !term || [order.order_id, order.customer_name, order.customer_phone]
      .some((value) => String(value || "").toLowerCase().includes(term));
    const matchesStatus = statusFilter === "all" || String(order.status) === statusFilter;
    return matchesSearch && matchesStatus;
  });
  const statuses = [...new Set(data.orders.map((order) => String(order.status)))].sort();

  const orderItems = selectedOrder ? data.items.filter((item) => item.order_id === selectedOrder.order_id) : [];
  const orderPayments = selectedOrder ? data.payments.filter((item) => item.order_id === selectedOrder.order_id) : [];

  const copyText = async (value) => {
    await navigator.clipboard.writeText(value);
    toast.success("Copiado");
  };

  const renderOverview = () => (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Vendas de hoje" value={money.format(todayRevenue)} helper="Soma dos pedidos capturados hoje" color="green" />
        <MetricCard icon={ShoppingBag} label="Pedidos de hoje" value={todayOrders.length} helper="Novos pedidos recebidos" color="cyan" />
        <MetricCard icon={BarChart3} label="Ticket médio" value={money.format(averageTicket)} helper="Média por pedido hoje" color="violet" />
        <MetricCard icon={Users} label="Clientes registrados" value={data.customers.length} helper="Identificados pelos webhooks" color="pink" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_.85fr]">
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-white">Vendas nos últimos 7 dias</h2>
              <p className="mt-1 text-sm text-slate-500">Pedidos recebidos do InstaDelivery</p>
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
                <Tooltip formatter={(value) => money.format(Number(value || 0))} contentStyle={{ background: "#111827", border: "1px solid #ffffff18", borderRadius: 12 }} />
                <Area type="monotone" dataKey="vendas" stroke="#22d3ee" strokeWidth={2.5} fill="url(#salesFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <h2 className="font-semibold text-white">Status da integração</h2>
          <div className="mt-6 flex items-center gap-4 rounded-xl border border-white/8 bg-black/15 p-4">
            <div className={`rounded-full p-2 ${connected ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>
              {connected ? <CheckCircle2 className="h-5 w-5" /> : <Clock3 className="h-5 w-5" />}
            </div>
            <div>
              <p className="font-semibold text-white">{connected ? "Webhook conectado" : "Aguardando pedido teste"}</p>
              <p className="text-xs text-slate-500">{lastEvent ? `Último evento: ${safeDate(lastEvent.received_at)}` : "Nenhum evento recebido ainda"}</p>
            </div>
          </div>
          <div className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Negócio</span><span className="font-mono text-slate-200">135743</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Eventos processados</span><span className="text-slate-200">{data.events.filter((e) => e.processing_status === "processed").length}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Erros</span><span className={data.events.some((e) => e.processing_status === "error") ? "text-rose-300" : "text-slate-200"}>{data.events.filter((e) => e.processing_status === "error").length}</span></div>
          </div>
          <button onClick={() => setSection("integration")} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-200">
            Configurar webhook <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/8 bg-white/[0.035]">
        <div className="flex items-center justify-between border-b border-white/8 p-5">
          <div><h2 className="font-semibold text-white">Pedidos recentes</h2><p className="mt-1 text-sm text-slate-500">Últimos pedidos capturados</p></div>
          <button onClick={() => setSection("orders")} className="text-sm font-semibold text-cyan-300 hover:text-cyan-200">Ver todos</button>
        </div>
        {data.orders.length ? (
          <OrderTable orders={data.orders.slice(0, 6)} onSelect={setSelectedOrder} />
        ) : (
          <div className="p-5"><Empty title="Nenhum pedido recebido" detail="Configure o webhook e use o botão “Enviar pedido teste” no InstaDelivery." /></div>
        )}
      </div>
    </div>
  );

  const renderOrders = () => (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row">
        <label className="relative flex-1">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por pedido, cliente ou telefone" className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/40" />
        </label>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-white/10 bg-slate-900 px-4 py-2.5 text-sm text-slate-200 outline-none">
          <option value="all">Todos os status</option>
          {statuses.map((status) => <option key={status} value={status}>Status {status}</option>)}
        </select>
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
        {filteredOrders.length ? <OrderTable orders={filteredOrders} onSelect={setSelectedOrder} /> : <div className="p-5"><Empty title="Nenhum pedido encontrado" detail="Altere os filtros ou aguarde novos pedidos." /></div>}
      </div>
    </div>
  );

  const renderCustomers = () => customerStats.length ? (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {customerStats.map((customer) => (
        <div key={customer.id} className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-fuchsia-400/10 font-bold text-fuchsia-300">{(customer.name || "?").slice(0, 1).toUpperCase()}</div>
            <span className="text-xs text-slate-600">{customer.orders_count} pedido(s)</span>
          </div>
          <h3 className="mt-4 font-semibold text-white">{customer.name || "Cliente sem nome"}</h3>
          <p className="mt-1 text-sm text-slate-400">{maskPhone(customer.phone)}</p>
          <div className="mt-4 border-t border-white/8 pt-4 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Total comprado</span><strong className="text-emerald-300">{money.format(customer.total_spent)}</strong></div>
            <div className="mt-2 flex justify-between"><span className="text-slate-500">Último pedido</span><span className="text-slate-300">{safeDate(customer.last_order_at)}</span></div>
          </div>
        </div>
      ))}
    </div>
  ) : <Empty title="Nenhum cliente registrado" detail="Os clientes serão criados automaticamente a partir dos pedidos." />;

  const renderProducts = () => productStats.length ? (
    <div className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-white/8 bg-white/[0.025] text-xs uppercase tracking-wider text-slate-500">
          <tr><th className="px-5 py-4">Produto</th><th className="px-5 py-4">Grupo</th><th className="px-5 py-4">Quantidade</th><th className="px-5 py-4">Pedidos</th><th className="px-5 py-4 text-right">Faturamento</th></tr>
        </thead>
        <tbody>{productStats.map((item, index) => (
          <tr key={item.key} className="border-b border-white/5 last:border-0">
            <td className="px-5 py-4"><span className="mr-3 text-slate-600">#{index + 1}</span><span className="font-medium text-white">{item.description}</span></td>
            <td className="px-5 py-4 text-slate-400">{item.group_name}</td>
            <td className="px-5 py-4 font-semibold text-cyan-300">{item.quantity}</td>
            <td className="px-5 py-4 text-slate-400">{item.orders}</td>
            <td className="px-5 py-4 text-right font-semibold text-emerald-300">{money.format(item.revenue)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  ) : <Empty title="Nenhum produto registrado" detail="O ranking será montado automaticamente com os itens dos pedidos." />;

  const renderEvents = () => data.events.length ? (
    <div className="space-y-3">
      {data.events.map((event) => (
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
  ) : <Empty title="Nenhum evento recebido" detail="O primeiro evento aparecerá após clicar em “Enviar pedido teste” no InstaDelivery." />;

  const endpoint = `${window.location.origin}/functions/instadeliveryWebhook?key=SUA_CHAVE_SECRETA`;
  const mcpEndpoint = `${window.location.origin}/functions/instadeliveryMcp?key=SUA_CHAVE_MCP`;
  const renderIntegration = () => (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.06] p-5">
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" />
          <div><h2 className="font-semibold text-white">Integração protegida</h2><p className="mt-1 text-sm leading-6 text-slate-400">A chave secreta fica dentro da URL porque o InstaDelivery não oferece campo separado para cabeçalhos de autenticação.</p></div>
        </div>
      </div>
      <Step number="1" title="Configure os segredos no Base44">
        <div className="mt-3 space-y-2 font-mono text-xs text-slate-300">
          <CodeRow label="ORGANIZATION_ID" value="nextflows" onCopy={copyText} />
          <CodeRow label="INSTADELIVERY_STORE_ID" value="135743" onCopy={copyText} />
          <CodeRow label="INSTADELIVERY_WEBHOOK_SECRET" value="Crie uma chave longa e aleatória" />
          <CodeRow label="INSTADELIVERY_MCP_TOKEN" value="Crie outra chave longa e diferente" />
        </div>
      </Step>
      <Step number="2" title="Copie a URL para o Webhook 2">
        <p className="mt-2 text-sm leading-6 text-slate-400">No InstaDelivery, abra Configurações → Integrações e cole esta URL no segundo campo de webhook.</p>
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
          <code className="min-w-0 flex-1 break-all text-xs text-cyan-200">{endpoint}</code>
          <button onClick={() => copyText(endpoint)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"><Copy className="h-4 w-4" /></button>
        </div>
      </Step>
      <Step number="3" title="Salve e envie o pedido teste">
        <p className="mt-2 text-sm leading-6 text-slate-400">Clique em <strong className="text-white">Salvar</strong> e depois em <strong className="text-white">Enviar pedido teste</strong>. O InstaDelivery informa que o webhook é disparado sempre que chega um novo pedido.</p>
      </Step>
      <Step number="4" title="Confirme o recebimento">
        <p className="mt-2 text-sm leading-6 text-slate-400">Volte para “Eventos”. O pedido de teste deve aparecer como <strong className="text-emerald-300">processed</strong>. Somente depois faça um pedido real controlado.</p>
      </Step>
      <Step number="5" title="Guarde a URL do MCP para o outro GPT">
        <p className="mt-2 text-sm leading-6 text-slate-400">O MCP é somente de leitura e usa uma chave diferente. Não conectaremos sua outra conta aqui; quando você solicitar, basta usar esta URL nas configurações do outro GPT.</p>
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
          <code className="min-w-0 flex-1 break-all text-xs text-fuchsia-200">{mcpEndpoint}</code>
          <button onClick={() => copyText(mcpEndpoint)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"><Copy className="h-4 w-4" /></button>
        </div>
      </Step>
      <div className="rounded-2xl border border-amber-400/15 bg-amber-400/[0.05] p-5 text-sm leading-6 text-amber-100/70">
        O manual mostrado confirma envio em novo pedido. Mudanças posteriores de status só serão consideradas automáticas se os testes reais provarem que o InstaDelivery envia novos eventos.
      </div>
    </div>
  );

  const sections = {
    overview: renderOverview,
    orders: renderOrders,
    customers: renderCustomers,
    products: renderProducts,
    events: renderEvents,
    integration: renderIntegration,
  };

  return (
    <div className="min-h-screen bg-[#080d19] text-slate-200">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_0%,rgba(34,211,238,.09),transparent_34%),radial-gradient(circle_at_95%_12%,rgba(217,70,239,.08),transparent_28%)]" />
      <aside className={`fixed inset-y-0 left-0 z-40 w-72 border-r border-white/8 bg-[#0a101e]/95 p-5 backdrop-blur-xl transition-transform lg:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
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
        <div className="absolute bottom-5 left-5 right-5 rounded-xl border border-white/8 bg-white/[0.03] p-3">
          <div className="flex items-center gap-2 text-xs"><span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-300" : "bg-amber-300"}`} /><span className="text-slate-400">{connected ? "InstaDelivery conectado" : "Aguardando configuração"}</span></div>
        </div>
      </aside>

      {menuOpen && <button aria-label="Fechar menu" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} />}
      <main className="relative lg:ml-72">
        <header className="sticky top-0 z-20 border-b border-white/8 bg-[#080d19]/85 px-4 py-4 backdrop-blur-xl sm:px-7">
          <div className="mx-auto flex max-w-[1500px] items-center justify-between">
            <div className="flex items-center gap-3">
              <button className="rounded-lg p-2 hover:bg-white/5 lg:hidden" onClick={() => setMenuOpen(true)}><Menu className="h-5 w-5" /></button>
              <div><h1 className="text-lg font-bold text-white">{nav.find((item) => item.id === section)?.label}</h1><p className="hidden text-xs text-slate-500 sm:block">Operação espelhada do InstaDelivery</p></div>
            </div>
            <button onClick={() => dataQuery.refetch()} disabled={dataQuery.isFetching} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">
              <RefreshCw className={`h-3.5 w-3.5 ${dataQuery.isFetching ? "animate-spin" : ""}`} />Atualizar
            </button>
          </div>
        </header>
        <div className="mx-auto max-w-[1500px] p-4 sm:p-7">
          {dataQuery.isLoading ? <Loading /> : dataQuery.isError ? <Empty title="Não foi possível carregar os dados" detail="Confira as permissões das entidades e tente novamente." /> : sections[section]()}
        </div>
      </main>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm" onClick={() => setSelectedOrder(null)}>
          <div className="h-full w-full max-w-xl overflow-y-auto border-l border-white/10 bg-[#0d1424] p-5 sm:p-7" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between"><div><p className="text-xs uppercase tracking-[.2em] text-cyan-300">Pedido</p><h2 className="mt-1 text-2xl font-bold text-white">#{selectedOrder.order_id}</h2></div><button onClick={() => setSelectedOrder(null)} className="rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button></div>
            <div className="mt-5 flex flex-wrap items-center gap-3"><StatusPill status={selectedOrder.status} label={selectedOrder.status_label} /><span className="text-sm text-slate-500">{safeDate(selectedOrder.sold_at)}</span></div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Detail label="Valor" value={money.format(Number(selectedOrder.sale_value || 0))} />
              <Detail label="Taxa de entrega" value={money.format(Number(selectedOrder.delivery_fee || 0))} />
              <Detail label="Cliente" value={selectedOrder.customer_name || "—"} />
              <Detail label="Telefone" value={maskPhone(selectedOrder.customer_phone)} />
            </div>
            <div className="mt-7"><h3 className="font-semibold text-white">Itens</h3><div className="mt-3 space-y-2">{orderItems.length ? orderItems.map((item) => <div key={item.id} className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.03] p-3 text-sm"><div><p className="font-medium text-slate-200">{item.quantity}× {item.description}</p><p className="text-xs text-slate-600">{item.group_name}</p></div><span className="font-semibold text-white">{money.format(Number(item.total_value || 0))}</span></div>) : <p className="text-sm text-slate-500">Nenhum item informado.</p>}</div></div>
            <div className="mt-7"><h3 className="font-semibold text-white">Pagamento</h3><div className="mt-3 space-y-2">{orderPayments.length ? orderPayments.map((payment) => <div key={payment.id} className="flex justify-between rounded-xl border border-white/8 bg-white/[0.03] p-3 text-sm"><span className="text-slate-400">Código {payment.method_code}</span><strong className="text-emerald-300">{money.format(Number(payment.amount || 0))}</strong></div>) : <p className="text-sm text-slate-500">Nenhum pagamento informado.</p>}</div></div>
            <div className="mt-7 rounded-xl border border-white/8 bg-white/[0.025] p-4 text-sm"><p className="text-xs uppercase tracking-wider text-slate-600">Documento protegido</p><p className="mt-1 text-slate-400">{maskDocument(selectedOrder.customer_national_id)}</p></div>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderTable({ orders, onSelect }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[780px] text-left text-sm">
        <thead className="border-b border-white/8 bg-white/[0.025] text-xs uppercase tracking-wider text-slate-500">
          <tr><th className="px-5 py-4">Pedido</th><th className="px-5 py-4">Cliente</th><th className="px-5 py-4">Data</th><th className="px-5 py-4">Status</th><th className="px-5 py-4 text-right">Valor</th><th className="w-10" /></tr>
        </thead>
        <tbody>{orders.map((order) => (
          <tr key={order.id} onClick={() => onSelect(order)} className="cursor-pointer border-b border-white/5 transition last:border-0 hover:bg-white/[0.035]">
            <td className="px-5 py-4 font-mono font-semibold text-white">#{order.order_id}</td>
            <td className="px-5 py-4"><p className="font-medium text-slate-200">{order.customer_name || "Cliente sem nome"}</p><p className="mt-0.5 text-xs text-slate-600">{maskPhone(order.customer_phone)}</p></td>
            <td className="px-5 py-4 text-slate-400">{safeDate(order.sold_at)}</td>
            <td className="px-5 py-4"><StatusPill status={order.status} label={order.status_label} /></td>
            <td className="px-5 py-4 text-right font-bold text-emerald-300">{money.format(Number(order.sale_value || 0))}</td>
            <td className="pr-4 text-slate-600"><ChevronRight className="h-4 w-4" /></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Step({ number, title, children }) {
  return <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5"><div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-300 to-fuchsia-400 text-sm font-black text-slate-950">{number}</span><h3 className="font-semibold text-white">{title}</h3></div><div className="pl-11">{children}</div></div>;
}
function CodeRow({ label, value, onCopy = null }) {
  return <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/20 px-3 py-2"><span className="text-cyan-300">{label}</span><span className="text-slate-600">=</span><span className="min-w-0 flex-1 truncate">{value}</span>{onCopy && <button onClick={() => onCopy(value)} className="text-slate-500 hover:text-white"><Copy className="h-3.5 w-3.5" /></button>}</div>;
}
function Detail({ label, value }) {
  return <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3"><p className="text-xs text-slate-600">{label}</p><p className="mt-1 truncate text-sm font-semibold text-slate-200">{value}</p></div>;
}

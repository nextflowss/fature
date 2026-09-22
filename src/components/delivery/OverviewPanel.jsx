import { Activity, BarChart3, CircleDollarSign, ShoppingBag, Truck } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function createOverviewPanel(ctx) {
  const {
    overviewPeriod, setOverviewPeriod, overviewStart, setOverviewStart, overviewEnd, setOverviewEnd,
    productPeriodOptions, DateRangeFields, overviewPeriodLabel, overviewRevenue, overviewAverageTicket, overviewValidOrders, overviewCancelledOrders,
    overviewDeliveryFees, chartData, overviewReceivedOrders, overviewPreparingOrders, overviewReadyOrders, overviewCancelledValue, decisionInsights,
    hourlyData, hourlyOrdersTotal, peakHour, secondPeakHour, monthlyWeekdayData, monthlyWeekdayTotal, monthlyWeekdayOrders, bestWeekday, weekdayMonthLabel,
    overviewOrders, setOrderPeriod, setOrderStart, setOrderEnd, setStatusFilter, setSection,
    setSelectedOrder, MetricCard, OrderTable, Empty, HourlyTooltip, money
  } = ctx;

  const renderOverview = () => (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="font-semibold text-white">Período</h2></div>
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
        <div className="flex items-center justify-between gap-3"><h2 className="text-base font-bold leading-snug text-white [text-wrap:balance]">Pontos de atenção</h2><Activity className="h-5 w-5 shrink-0 text-cyan-300" /></div>
        <div className="mt-4 grid gap-2.5 lg:grid-cols-3">
          {decisionInsights.map((insight, index) => <div key={`${insight.title}-${index}`} className={`rounded-xl border p-3.5 ${insight.tone === "danger" ? "border-rose-400/20 bg-rose-400/[0.07]" : insight.tone === "attention" ? "border-amber-400/20 bg-amber-400/[0.07]" : insight.tone === "good" ? "border-emerald-400/20 bg-emerald-400/[0.06]" : insight.tone === "opportunity" ? "border-violet-400/20 bg-violet-400/[0.06]" : "border-white/10 bg-white/[0.035]"}`}><p className="text-sm font-bold leading-snug text-white [text-wrap:balance]">{insight.title}</p><p className="mt-1 text-xs leading-relaxed text-slate-400 [text-wrap:pretty]">{insight.detail}</p>{insight.action && <p className="mt-2 text-[11px] font-semibold leading-relaxed text-cyan-200/80 [text-wrap:pretty]">{insight.action}</p>}</div>)}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Receita" value={money.format(overviewRevenue)} color="green" />
        <MetricCard icon={ShoppingBag} label="Pedidos válidos" value={overviewValidOrders.length} color="cyan" />
        <MetricCard icon={BarChart3} label="Ticket médio" value={money.format(overviewAverageTicket)} color="violet" />
        <MetricCard icon={Truck} label="Taxas de entrega" value={money.format(overviewDeliveryFees)} color="pink" />
      </div>

      <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-4">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-white">Operação</h2><Activity className="h-4 w-4 text-cyan-300" /></div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            { value: "all", label: "Todos", count: overviewOrders.length, tone: "border-white/10 bg-white/[0.035] text-slate-300" },
            { value: "cancelled", label: "Cancelados", count: overviewCancelledOrders.length, tone: "border-rose-400/15 bg-rose-400/[0.06] text-rose-200" },
            { value: "preparing", label: "Aceitos", count: overviewPreparingOrders.length, tone: "border-cyan-400/15 bg-cyan-400/[0.06] text-cyan-200" },
            { value: "ready", label: "Prontos", count: overviewReadyOrders.length, tone: "border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-200" },
          ].map((item) => <button key={item.value} onClick={() => { setOrderPeriod(overviewPeriod); setOrderStart(overviewStart); setOrderEnd(overviewEnd); setStatusFilter(item.value); setSection("orders"); }} className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-3 text-left transition hover:brightness-125 ${item.tone}`}><span className="truncate text-xs font-semibold">{item.label}</span><strong className="text-lg text-white">{item.count}</strong></button>)}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span><strong className="text-slate-300">{overviewOrders.length}</strong> pedido(s) no total</span>
          {overviewCancelledOrders.length > 0 && <span className="text-rose-300/70">Cancelados: {money.format(overviewCancelledValue)}</span>}
        </div>
      </div>

      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-semibold leading-snug text-white [text-wrap:balance]">Vendas por dia da semana</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-500 [text-wrap:pretty]"><span className="block">{weekdayMonthLabel}</span><span className="block">faturamento bruto dos pedidos registrados no mês</span></p>
          </div>
          <BarChart3 className="h-5 w-5 shrink-0 text-emerald-300" />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="min-w-0 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.06] p-3">
            <p className="text-[11px] text-emerald-200/60">Melhor dia da semana</p>
            <p className="mt-1 truncate text-sm font-bold text-white">{bestWeekday?.label || "Sem vendas"}</p>
            <p className="mt-1 text-xs text-slate-500">{bestWeekday ? <><span className="block">{money.format(bestWeekday.vendas)}</span><span className="block">{bestWeekday.pedidos} pedido(s)</span></> : "—"}</p>
          </div>
          <div className="min-w-0 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.05] p-3">
            <p className="text-[11px] text-cyan-200/60">Acumulado do mês</p>
            <p className="mt-1 truncate text-sm font-bold text-white">{money.format(monthlyWeekdayTotal)}</p>
            <p className="mt-1 text-xs text-slate-500">{monthlyWeekdayOrders} pedido(s) registrados</p>
          </div>
        </div>

        <div className="mt-4 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyWeekdayData} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid stroke="#ffffff0d" horizontal={false} />
              <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={(v) => `R$${v}`} />
              <YAxis type="category" dataKey="label" axisLine={false} tickLine={false} width={72} tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <Tooltip
                formatter={(value, name, props) => [money.format(Number(value || 0)), `${props?.payload?.pedidos || 0} pedido(s)`]}
                contentStyle={{ background: "#000000", border: "1px solid #ffffff18", borderRadius: 12 }}
                cursor={{ fill: "#ffffff08" }}
              />
              <Bar dataKey="vendas" fill="#34d399" radius={[0, 6, 6, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_.9fr]">
        <div className="order-2 rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="font-semibold leading-snug text-white [text-wrap:balance]">Receita líquida nos últimos 7 dias</h2>
              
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
              <h2 className="font-semibold leading-snug text-white [text-wrap:balance]">Volume de pedidos por horário</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-500 [text-wrap:pretty]"><span className="block">{overviewPeriodLabel}</span><span className="block">{hourlyOrdersTotal} pedido(s) válido(s) com horário conhecido distribuído(s) pelas 24h</span></p>
            </div>
            <Activity className="h-5 w-5 shrink-0 text-fuchsia-300" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-xl border border-fuchsia-400/15 bg-fuchsia-400/[0.06] p-3">
              <p className="text-[11px] text-fuchsia-200/60">Maior pico</p>
              <p className="mt-1 truncate text-sm font-bold text-white">{peakHour?.label || "Sem vendas"}</p>
              <p className="mt-1 text-xs text-slate-500">{peakHour ? <><span className="block">{peakHour.pedidos} pedido(s)</span><span className="block">{hourlyOrdersTotal ? ((peakHour.pedidos / hourlyOrdersTotal) * 100).toFixed(1).replace(".", ",") : "0"}% do período</span></> : "—"}</p>
            </div>
            <div className="min-w-0 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.05] p-3">
              <p className="text-[11px] text-cyan-200/60">2º maior pico</p>
              <p className="mt-1 truncate text-sm font-bold text-white">{secondPeakHour?.label || "Sem vendas"}</p>
              <p className="mt-1 text-xs text-slate-500">{secondPeakHour ? <><span className="block">{secondPeakHour.pedidos} pedido(s)</span><span className="block">{hourlyOrdersTotal ? ((secondPeakHour.pedidos / hourlyOrdersTotal) * 100).toFixed(1).replace(".", ",") : "0"}% do período</span></> : "—"}</p>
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
          
        </div>
      </div>


    </div>
  );


  return { renderOverview };
}

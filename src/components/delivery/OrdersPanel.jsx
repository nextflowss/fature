import { useState } from "react";
import { Search, CircleDollarSign, ShoppingBag, Truck, Store, ChevronDown } from "lucide-react";

export function createOrdersPanel(ctx) {
  const {
    search, setSearch, statusFilter, setStatusFilter, orderPeriod, setOrderPeriod, serviceFilter, setServiceFilter, originFilter, setOriginFilter,
    orderSort, setOrderSort, orderAdvancedFiltersOpen, setOrderAdvancedFiltersOpen, orderOriginOptions, orderStatusCards, orderStart, setOrderStart,
    orderEnd, setOrderEnd, defaultDate, filteredOrders, orderSummary, setSelectedOrder, productPeriodOptions, DateRangeFields, MetricCard, OrderTable, Empty,
    money, periodDisplayLabel
  } = ctx;

  const renderOrders = () => {
    const [openMonths, setOpenMonths] = useState({});
    const toggleMonth = (monthLabel) => setOpenMonths((current) => ({ ...current, [monthLabel]: !current[monthLabel] }));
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
              <h2 className="font-semibold leading-snug text-white [text-wrap:balance]">Controle operacional</h2>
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

          <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-2 xl:grid-cols-2">
            {orderStatusCards.map((card) => (
              <button key={card.value} onClick={() => setStatusFilter(card.value)} className={`min-w-0 rounded-xl border p-3 text-left transition hover:brightness-125 ${toneClasses[card.tone]} ${statusFilter === card.value ? "ring-2 ring-white/20" : "opacity-80"}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold leading-snug [text-wrap:balance]">{card.label}</p>
                  <strong className="text-lg leading-none text-white">{card.count}</strong>
                </div>
              </button>
            ))}
          </div>

          {filtersActive && <button onClick={() => { setSearch(""); setStatusFilter("all"); setOrderPeriod("today"); setOrderStart(defaultDate); setOrderEnd(defaultDate); setServiceFilter("all"); setOriginFilter("all"); setOrderSort("recent"); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <MetricCard icon={CircleDollarSign} label="Receita líquida" value={money.format(orderSummary.revenue)} color="green" />
          <MetricCard icon={ShoppingBag} label="Pedidos válidos" value={orderSummary.valid} color="cyan" />
          <MetricCard icon={Truck} label="Delivery" value={orderSummary.delivery} color="violet" />
          <MetricCard icon={Store} label="Retirada" value={orderSummary.pickup + orderSummary.counter_express} helper={`${orderSummary.pickup} Retirada balcão · ${orderSummary.counter_express} Balcão Express${orderSummary.table ? ` · ${orderSummary.table} Mesa` : ""}`} color="pink" />
        </div>

        <div className="space-y-4">
          {filteredOrders.length ? Object.entries(filteredOrders.reduce((groups, order) => {
            const date = new Date(order.sold_at || order.created_date || 0);
            const key = Number.isNaN(date.getTime()) ? "Sem data" : date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
            if (!groups[key]) groups[key] = [];
            groups[key].push(order);
            return groups;
          }, {})).map(([monthLabel, monthOrders]) => {
            const isOpen = Boolean(openMonths[monthLabel]);
            return (
              <section key={monthLabel} className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
                <button type="button" onClick={() => toggleMonth(monthLabel)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.025] sm:px-5">
                  <div>
                    <h3 className="text-sm font-bold capitalize text-white">{monthLabel}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{monthOrders.length} pedido(s)</p>
                  </div>
                  <ChevronDown className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && <div className="border-t border-white/8"><OrderTable orders={monthOrders} onSelect={setSelectedOrder} /></div>}
              </section>
            );
          }) : <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5"><Empty title="Nenhum pedido encontrado" detail="Altere os filtros ou aguarde novos pedidos." /></div>}
        </div>
      </div>
    );
  };


  return { renderOrders };
}

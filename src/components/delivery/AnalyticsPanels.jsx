import { Search, Users, RefreshCw, UserPlus, CircleDollarSign, Package, BarChart3, ShoppingBag, ChevronRight } from "lucide-react";

export function createAnalyticsPanels(ctx) {
  const {
    customerInsights, customerSearch, setCustomerSearch, customerPeriod, setCustomerPeriod, customerSort, setCustomerSort,
    customerStart, setCustomerStart, customerEnd, setCustomerEnd, customerStats, defaultDate,
    productSearch, setProductSearch, productPeriod, setProductPeriod, productGroup, setProductGroup, productSort, setProductSort,
    productStart, setProductStart, productEnd, setProductEnd, productGroups, productSummary, filteredProductStats, setSelectedProduct,
    productPeriodOptions, DateRangeFields, MetricCard, Empty, ProductFact, money, maskPhone, safeDate, periodDisplayLabel,
    productAdvancedFiltersOpen, setProductAdvancedFiltersOpen, customerAdvancedFiltersOpen, setCustomerAdvancedFiltersOpen
  } = ctx;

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
        <div className="mt-3 grid grid-cols-2 gap-2">
          <select aria-label="Período dos clientes" value={customerPeriod} onChange={(event) => setCustomerPeriod(event.target.value)} className="min-w-0 rounded-lg border border-white/10 bg-black px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
            {productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => setCustomerAdvancedFiltersOpen((value) => !value)} className="mt-3 text-xs font-semibold text-cyan-300">{customerAdvancedFiltersOpen ? "Ocultar filtros" : "Mais filtros"}</button>
        {customerAdvancedFiltersOpen && <div className="mt-3 grid grid-cols-2 gap-2">
          <select aria-label="Ordenar clientes" value={customerSort} onChange={(event) => setCustomerSort(event.target.value)} className="min-w-0 rounded-lg border border-white/10 bg-black px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
            <option value="value_desc">Maior valor gasto</option><option value="value_asc">Menor valor gasto</option><option value="recent">Mais recentes</option>
          </select>
        </div>}
        <DateRangeFields period={customerPeriod} start={customerStart} end={customerEnd} onStart={setCustomerStart} onEnd={setCustomerEnd} />
        {(customerSearch || customerPeriod !== "30d" || customerSort !== "value_desc") && <button onClick={() => { setCustomerSearch(""); setCustomerPeriod("30d"); setCustomerSort("value_desc"); setCustomerStart(defaultDate); setCustomerEnd(defaultDate); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
      </div>

      <section className={`rounded-2xl border p-4 sm:p-5 ${customerInsights.recurrenceRate >= 30 ? "border-emerald-400/20 bg-emerald-400/[0.05]" : "border-amber-400/20 bg-amber-400/[0.05]"}`}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Leitura de clientes</p><h3 className="mt-1 text-lg font-bold leading-snug text-white [text-wrap:balance]">{customerInsights.recurrenceRate >= 30 ? "Sua base está gerando recompra" : "Há espaço para aumentar a recompra"}</h3><p className="mt-2 text-sm leading-relaxed text-slate-400 [text-wrap:pretty]"><strong className="text-white">{customerInsights.recurrenceRate.toFixed(1).replace(".", ",")}%</strong> dos clientes do período fizeram 2 ou mais pedidos. {customerInsights.topValue ? <span>O cliente de maior valor gerou <strong className="text-emerald-300">{money.format(customerInsights.topValue.total_spent)}</strong>.</span> : null}</p></section>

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

      {customerStats.length ? <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-white">Top 10 clientes</h2>
          <span className="text-xs text-slate-500">{Math.min(customerStats.length, 10)} exibido(s)</span>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {customerStats.slice(0, 10).map((customer, index) => {
            const medalClass = index === 0
              ? "border-amber-400/30 bg-amber-400/[0.08] text-amber-200"
              : index === 1
                ? "border-slate-300/25 bg-slate-300/[0.07] text-slate-200"
                : index === 2
                  ? "border-orange-400/25 bg-orange-400/[0.07] text-orange-200"
                  : "border-white/8 bg-black/15 text-slate-400";
            return (
              <div key={customer.id} className="rounded-xl border border-white/8 bg-black/15 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-black ${medalClass}`}>#{index + 1}</div>
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold text-white">{customer.name || "Cliente sem nome"}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">{maskPhone(customer.phone)}</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-right text-xs text-slate-500">{customer.orders_count} pedido(s)</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/8 pt-3 text-sm">
                  <div><p className="text-xs text-slate-500">Total comprado</p><strong className="mt-1 block text-emerald-300">{money.format(customer.total_spent)}</strong></div>
                  <div className="text-right"><p className="text-xs text-slate-500">Ticket médio</p><span className="mt-1 block text-slate-300">{money.format(customer.average_ticket)}</span></div>
                </div>
              </div>
            );
          })}
        </div>
      </section> : <Empty title="Nenhum cliente encontrado" detail="Altere o período ou a busca para visualizar outros clientes." />}
    </div>
  );

  const renderProducts = () => (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="mb-4">
          <h2 className="font-semibold leading-snug text-white [text-wrap:balance]">Análise de produtos</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500 [text-wrap:pretty]">Compare desempenho e toque em um produto para abrir seu histórico. Pedidos cancelados ou zerados não entram nos cálculos.</p>
        </div>
        <label className="relative block">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Buscar produto ou grupo" className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/40" />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <select aria-label="Período dos produtos" value={productPeriod} onChange={(event) => { setProductPeriod(event.target.value); setProductGroup("all"); setSelectedProduct(null); }} className="min-w-0 rounded-lg border border-white/10 bg-black px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
            {productPeriodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => setProductAdvancedFiltersOpen((value) => !value)} className="mt-3 text-xs font-semibold text-cyan-300">{productAdvancedFiltersOpen ? "Ocultar filtros" : "Mais filtros"}</button>
        {productAdvancedFiltersOpen && <div className="mt-3 grid grid-cols-2 gap-2">
          <select aria-label="Grupo dos produtos" value={productGroup} onChange={(event) => setProductGroup(event.target.value)} className="min-w-0 rounded-lg border border-white/10 bg-black px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
            <option value="all">Todos os grupos</option>
            {productGroups.map((group) => <option key={group} value={group}>{group}</option>)}
          </select>
          <select aria-label="Classificação dos produtos" value={productSort} onChange={(event) => setProductSort(event.target.value)} className="min-w-0 rounded-lg border border-white/10 bg-black px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
            <option value="quantity">Mais vendidos</option>
            <option value="revenue">Maior faturamento</option>
            <option value="ticket">Maior ticket médio</option>
            <option value="orders">Mais pedidos</option>
            <option value="recent">Venda mais recente</option>
            <option value="low_sales">Menos vendidos</option>
          </select>
        </div>}
        <DateRangeFields period={productPeriod} start={productStart} end={productEnd} onStart={setProductStart} onEnd={setProductEnd} />
        {(productSearch || productPeriod !== "30d" || productGroup !== "all" || productSort !== "revenue") && <button onClick={() => { setProductSearch(""); setProductPeriod("30d"); setProductStart(defaultDate); setProductEnd(defaultDate); setProductGroup("all"); setProductSort("revenue"); setSelectedProduct(null); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
      </div>

      {productSummary.products > 0 && <section className={`rounded-2xl border p-4 sm:p-5 ${productSummary.top5Share >= 70 ? "border-amber-400/20 bg-amber-400/[0.05]" : "border-cyan-400/20 bg-cyan-400/[0.04]"}`}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Leitura do mix</p><h3 className="mt-1 text-lg font-bold leading-snug text-white [text-wrap:balance]">{productSummary.top5Share >= 70 ? "Seu faturamento está concentrado em poucos produtos" : "Seu faturamento está relativamente distribuído"}</h3><p className="mt-2 text-sm leading-relaxed text-slate-400 [text-wrap:pretty]">Os <strong className="text-white">5 produtos de maior faturamento</strong> representam <strong className={productSummary.top5Share >= 70 ? "text-amber-300" : "text-cyan-300"}>{productSummary.top5Share.toFixed(1).replace(".", ",")}%</strong> da receita dos produtos filtrados. {productSummary.top5[0] ? <span>O principal é <strong className="text-white">{productSummary.top5[0].description}</strong>, com {productSummary.top5[0].revenue_share.toFixed(1).replace(".", ",")}%.</span> : null}</p></section>}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Faturamento" value={money.format(productSummary.revenue)} color="green" />
        <MetricCard icon={Package} label="Unidades vendidas" value={productSummary.quantity} color="cyan" />
        <MetricCard icon={BarChart3} label="Top 5" value={`${productSummary.top5Share.toFixed(1).replace(".", ",")}%`} color="violet" />
        <MetricCard icon={ShoppingBag} label="Campeão de faturamento" value={productSummary.champion?.description || "—"} helper={productSummary.champion ? <><span>1º lugar</span><br /><span>{money.format(productSummary.champion.revenue)} faturados</span></> : "Sem vendas no período"} color="pink" />
      </div>

      {filteredProductStats.length ? (
        <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-white">Top 10 produtos</h2>
            <span className="text-xs text-slate-500">{Math.min(filteredProductStats.length, 10)} exibido(s)</span>
          </div>
          <div className="mt-4 space-y-2.5">
            {filteredProductStats.slice(0, 10).map((item, index) => {
              const medalClass = index === 0
                ? "border-amber-400/30 bg-amber-400/[0.12] text-amber-200"
                : index === 1
                  ? "border-slate-300/25 bg-slate-300/[0.09] text-slate-200"
                  : index === 2
                    ? "border-orange-400/25 bg-orange-400/[0.09] text-orange-200"
                    : "border-white/8 bg-white/[0.04] text-slate-300";
              return (
                <button key={item.key || `${item.description}-${index}`} onClick={() => setSelectedProduct(item)} className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-black/20 p-3 text-left transition hover:bg-white/[0.04]">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-black ${medalClass}`}>#{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{item.description}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500"><span className="block">{item.quantity} unidade(s)</span><span className="block">{item.orders} pedido(s)</span></p>
                  </div>
                  <strong className="shrink-0 text-emerald-300">{money.format(item.revenue)}</strong>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <Empty title="Nenhum produto encontrado" detail="Altere o período, o grupo ou a busca para visualizar outros resultados." />
      )}
    </div>
  );


  return { renderCustomers, renderProducts };
}
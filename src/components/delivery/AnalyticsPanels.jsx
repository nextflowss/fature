import { Search, Users, RefreshCw, UserPlus, CircleDollarSign, Package, BarChart3, ShoppingBag, ChevronRight } from "lucide-react";

export function createAnalyticsPanels(ctx) {
  const {
    customerInsights, customerSearch, setCustomerSearch, customerPeriod, setCustomerPeriod, customerSort, setCustomerSort,
    customerStart, setCustomerStart, customerEnd, setCustomerEnd, customerStats, defaultDate,
    productSearch, setProductSearch, productPeriod, setProductPeriod, productGroup, setProductGroup, productSort, setProductSort,
    productStart, setProductStart, productEnd, setProductEnd, productGroups, productSummary, filteredProductStats, setSelectedProduct,
    productPeriodOptions, DateRangeFields, MetricCard, Empty, ProductFact, money, maskPhone, safeDate, periodDisplayLabel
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
        {(productSearch || productPeriod !== "30d" || productGroup !== "all" || productSort !== "revenue") && <button onClick={() => { setProductSearch(""); setProductPeriod("30d"); setProductStart(defaultDate); setProductEnd(defaultDate); setProductGroup("all"); setProductSort("revenue"); setSelectedProduct(null); }} className="mt-3 text-xs font-semibold text-cyan-300 hover:text-cyan-200">Limpar filtros</button>}
      </div>

      {productSummary.products > 0 && <section className={`rounded-2xl border p-4 sm:p-5 ${productSummary.top5Share >= 70 ? "border-amber-400/20 bg-amber-400/[0.05]" : "border-cyan-400/20 bg-cyan-400/[0.04]"}`}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Leitura do mix</p><h3 className="mt-1 text-lg font-bold text-white">{productSummary.top5Share >= 70 ? "Seu faturamento está concentrado em poucos produtos" : "Seu faturamento está relativamente distribuído"}</h3><p className="mt-2 text-sm leading-6 text-slate-400">Os <strong className="text-white">5 produtos de maior faturamento</strong> representam <strong className={productSummary.top5Share >= 70 ? "text-amber-300" : "text-cyan-300"}>{productSummary.top5Share.toFixed(1).replace(".", ",")}%</strong> da receita dos produtos filtrados. {productSummary.top5[0] ? <span>O principal é <strong className="text-white">{productSummary.top5[0].description}</strong>, com {productSummary.top5[0].revenue_share.toFixed(1).replace(".", ",")}%.</span> : null}</p></section>}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard icon={CircleDollarSign} label="Faturamento dos produtos" value={money.format(productSummary.revenue)} helper={`${periodDisplayLabel(productPeriod, productStart, productEnd)} · itens filtrados`} color="green" />
        <MetricCard icon={Package} label="Unidades vendidas" value={productSummary.quantity} helper={`${productSummary.products} produto(s) no resultado`} color="cyan" />
        <MetricCard icon={BarChart3} label="Concentração Top 5" value={`${productSummary.top5Share.toFixed(1).replace(".", ",")}%`} helper="Participação dos 5 líderes na receita" color="violet" />
        <MetricCard icon={ShoppingBag} label="Campeão de faturamento" value={productSummary.champion?.description || "—"} helper={productSummary.champion ? `1º lugar · ${money.format(productSummary.champion.revenue)} faturados` : "Sem vendas no período"} color="pink" />
      </div>

      {productSummary.top5?.length ? <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5"><div><h2 className="font-semibold text-white">Top 5 por faturamento</h2><p className="mt-1 text-sm text-slate-500">Ranking dos produtos que mais geraram receita no período.</p></div><div className="mt-4 space-y-2.5">{productSummary.top5.map((item, index) => <button key={item.key || `${item.description}-${index}`} onClick={() => setSelectedProduct(item)} className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-black/20 p-3 text-left transition hover:bg-white/[0.04]"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-black ${index === 0 ? "bg-amber-400/15 text-amber-200" : "bg-white/[0.05] text-slate-300"}`}>{index + 1}º</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{item.description}</p><p className="mt-0.5 text-xs text-slate-500">{item.quantity} unidade(s) · {item.orders} pedido(s)</p></div><strong className="shrink-0 text-emerald-300">{money.format(item.revenue)}</strong></button>)}</div></section> : null}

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


  return { renderCustomers, renderProducts };
}

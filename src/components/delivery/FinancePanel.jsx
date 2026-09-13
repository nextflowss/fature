import { Search, WalletCards, CircleDollarSign, ArrowUpRight, BarChart3, Plus, RefreshCw, CheckCircle2, ArrowDownRight, Truck, ReceiptText, ChevronRight } from "lucide-react";

export function createFinancePanel(ctx) {
  const {
    financialSummary, financialSearch, setFinancialSearch, financialPeriod, setFinancialPeriod, financialMethod, setFinancialMethod,
    financeAdvancedFiltersOpen, setFinanceAdvancedFiltersOpen, financialMethodOptions, financialOrigin, setFinancialOrigin, financialOriginOptions,
    financialService, setFinancialService, financialMovement, setFinancialMovement, financialStart, setFinancialStart, financialEnd, setFinancialEnd,
    defaultDate, paidPayableTotal, paidPayableRows, approximateProfit, approximateMargin, pendingPayableTotal, pendingPayableRows, projectedResult,
    payablesOpen, setPayablesOpen, payableFormOpen, setPayableFormOpen, payableForm, setPayableForm, savePayable, payableRows, formatInputDate,
    startPayableEdit, payableUpdatingIds, togglePayablePaid, realOrderBalance, financialChannels, financialServiceStats, financialDetailsOpen,
    setFinancialDetailsOpen, filteredFinancialMovements, setSelectedOrder, paymentMethodLabel, orderChannelLabel, safeDate, productPeriodOptions,
    DateRangeFields, MetricCard, Empty, money
  } = ctx;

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


  return { renderFinance };
}

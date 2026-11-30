import { useState } from "react";
import { Search, WalletCards, CircleDollarSign, ArrowUpRight, Plus, RefreshCw, CheckCircle2, ReceiptText, ChevronRight, SlidersHorizontal } from "lucide-react";
const methodLabel=code=>({"01":"Dinheiro","17":"PIX","03":"Cartão de crédito","04":"Cartão de débito",card_unspecified:"Cartão (tipo não informado)",unknown:"Não informado"})[code]||"Não informado";
const sourceLabel=source=>source==="pos"?"PDV e mesas":"Pedidos próprios";
const typeLabel=type=>({delivery:"Delivery",pickup:"Retirada",counter:"Balcão",table:"Mesa",unknown:"Não identificado"})[type]||"Não identificado";
export default function FinancePanel({canWritePayables=false,periodControls,periodReceipts,summary,paidPayableRows,pendingPayableRows,paidPayableTotal,pendingPayableTotal,payablesOpen,setPayablesOpen,payableFormOpen,setPayableFormOpen,payableForm,setPayableForm,savePayable,payableRows,formatInputDate,startPayableEdit,payableUpdatingIds,togglePayablePaid,MetricCard,Empty,money,safeDate,onReceipt}){
  const [search,setSearch]=useState("");
  const [method,setMethod]=useState("all");
  const [source,setSource]=useState("all");
  const [type,setType]=useState("all");
  const [advanced,setAdvanced]=useState(false);
  const [details,setDetails]=useState(false);
  const methods=[...new Set(periodReceipts.map(row=>row.method))];
  const rows=periodReceipts.filter(row=>(method==="all"||row.method===method)&&(source==="all"||row.order.source===source)&&(type==="all"||row.order.type===type)&&[row.order.displayId,row.order.customer,row.order.table,methodLabel(row.method)].join(" ").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR").trim())).sort((a,b)=>b.order.paidAt.localeCompare(a.order.paidAt));
  const balance=summary.total-paidPayableTotal;
  return <div className="space-y-5">
    <div><h2 className="text-xl font-bold text-white">Financeiro</h2><p className="mt-1 text-xs text-slate-400">Recebimentos próprios confirmados e despesas registradas.</p></div>{periodControls}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <MetricCard icon={CircleDollarSign} label="Total recebido" value={money.format(summary.total)} helper={summary.count+" venda(s) paga(s)"} color="green"/>
      <MetricCard icon={WalletCards} label="Despesas pagas" value={money.format(paidPayableTotal)} helper={paidPayableRows.length+" conta(s) paga(s)"} color="rose"/>
      <MetricCard icon={ArrowUpRight} label="Saldo de caixa parcial" value={money.format(balance)} helper="Recebimentos menos despesas registradas; não é lucro contábil" color={balance>=0?"cyan":"rose"}/>
      <MetricCard icon={WalletCards} label="Despesas previstas" value={money.format(pendingPayableTotal)} helper={pendingPayableRows.length+" conta(s) em aberto"} color="violet"/>
    </div>
      <section className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035]">
        <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
          <button onClick={() => setPayablesOpen((value) => !value)} className="min-w-0 text-left">
            <h2 className="font-semibold text-white">Contas a pagar</h2>
          </button>
          {canWritePayables&&<button onClick={() => { setPayablesOpen(true); setPayableFormOpen((value) => !value); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200"><Plus className="h-4 w-4" />Nova conta</button>}
        </div>
        {payablesOpen && <div className="border-t border-white/8">
          {!canWritePayables&&<p className="px-4 py-2 text-xs text-slate-400">Acesso de consulta. Alterações de despesas exigem administração da plataforma.</p>}
          {canWritePayables && payableFormOpen && <form onSubmit={savePayable} className="grid gap-3 border-b border-white/8 p-4 sm:grid-cols-2 sm:p-5">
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
            {payableRows.length ? payableRows.map((row) => <div key={row.id} className="p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-semibold text-white">{row.description}</p><span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">{row.recurrence === "monthly" ? "Mensal" : "Única"}</span>{row.amount_mode === "variable" && <span className="rounded-full border border-violet-400/20 bg-violet-400/10 px-2 py-0.5 text-[10px] text-violet-200">Valor variável</span>}</div><p className="mt-1 text-xs text-slate-500">{row.category || "Despesa"}{row.supplier ? ` · ${row.supplier}` : ""} · vence {formatInputDate(row.due_date)}</p><button type="button" disabled={!canWritePayables} onClick={() => startPayableEdit(row)} className={`mt-2 inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${row.status === "paid" ? "border-white/5 text-slate-600" : "border-cyan-400/20 bg-cyan-400/5 text-cyan-300"}`}>{row.status === "paid" ? "Estorne para editar" : "Editar despesa"}</button></div><div className="flex shrink-0 flex-col items-end gap-3 text-right"><strong className="block text-base font-bold text-rose-300 sm:text-lg">− {money.format(Number(row.amount || 0))}</strong><button type="button" disabled={!canWritePayables||payableUpdatingIds.has(row.id)} onClick={() => togglePayablePaid(row)} className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-[0.98] disabled:cursor-wait disabled:opacity-80 ${row.status === "paid" ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300" : "border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/15"}`}>{payableUpdatingIds.has(row.id) ? <><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Salvando</> : row.status === "paid" ? <><CheckCircle2 className="h-3.5 w-3.5" /> Pago</> : <><CheckCircle2 className="h-3.5 w-3.5" /> Marcar como pago</>}</button></div></div></div>) : <p className="p-4 text-sm text-slate-500 sm:p-5">Nenhuma despesa registrada neste período.</p>}
          </div>
        </div>}
      </section>


    <section className="rounded-2xl border border-white/10 bg-white/[0.035]">
      <button onClick={()=>setDetails(v=>!v)} aria-expanded={details} className="flex w-full items-center justify-between gap-3 p-4 text-left"><span className="flex items-center gap-2 font-semibold"><ReceiptText className="h-5 w-5 text-cyan-300"/>Recebimentos detalhados</span><ChevronRight className={"h-4 w-4 "+(details?"rotate-90":"")}/></button>
      {details&&<div className="space-y-3 border-t border-white/10 p-4">
        <div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 py-2"><Search className="h-4 w-4"/><input aria-label="Buscar recebimento" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Venda, cliente ou mesa" className="w-full min-w-0 bg-transparent text-sm outline-none"/></label><button onClick={()=>setAdvanced(v=>!v)} aria-expanded={advanced} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs"><SlidersHorizontal className="h-4 w-4"/>Filtros</button></div>
        {advanced&&<div className="grid gap-2 sm:grid-cols-3"><select aria-label="Origem" value={source} onChange={e=>setSource(e.target.value)} className="rounded-lg border border-white/10 bg-black p-2 text-xs"><option value="all">Todas as origens</option><option value="native">Pedidos próprios</option><option value="pos">PDV e mesas</option></select><select aria-label="Pagamento" value={method} onChange={e=>setMethod(e.target.value)} className="rounded-lg border border-white/10 bg-black p-2 text-xs"><option value="all">Todas as formas</option>{methods.map(code=><option key={code} value={code}>{methodLabel(code)}</option>)}</select><select aria-label="Modalidade" value={type} onChange={e=>setType(e.target.value)} className="rounded-lg border border-white/10 bg-black p-2 text-xs"><option value="all">Todas as modalidades</option>{["delivery","pickup","counter","table","unknown"].map(value=><option key={value} value={value}>{typeLabel(value)}</option>)}</select><button className="text-left text-xs text-cyan-300" onClick={()=>{setSearch("");setMethod("all");setSource("all");setType("all");}}>Limpar filtros</button></div>}
        <p className="text-xs text-slate-500">Filtros da lista não alteram o saldo do período. {rows.length} recebimento(s) · {money.format(rows.reduce((sum,row)=>sum+row.cents,0)/100)}</p>
        {rows.length?<div className="divide-y divide-white/10">{rows.map(row=><button key={row.id} onClick={()=>onReceipt(row.order)} className="flex w-full items-center justify-between gap-3 py-3 text-left"><div className="min-w-0"><p className="font-semibold">#{row.order.displayId} · {row.order.customer||"Cliente não informado"}</p><p className="text-xs text-slate-400">{safeDate(row.order.paidAt)} · {sourceLabel(row.order.source)} · {methodLabel(row.method)}</p></div><strong className="shrink-0 text-emerald-300">{money.format(row.cents/100)}</strong></button>)}</div>:<Empty title="Nenhum recebimento" detail="Não há pagamento confirmado nos filtros selecionados."/>}
      </div>}
    </section>
  </div>;
}

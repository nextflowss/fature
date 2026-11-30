import { createRefreshBatch } from "@/components/delivery/performance/refreshBatch.mjs";
import { readOwnRows, moneyCents } from "./finance/nativeFinanceModel.mjs";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { CircleDollarSign, ShoppingBag, Store, Utensils, Wallet, TrendingUp, Clock, Receipt, FileDown, BarChart3 } from "lucide-react";
import {toast} from "sonner";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const dayKey = (v) => { try { return dayFormatter.format(new Date(v)); } catch { return ""; } };

const PERIOD_OPTIONS = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "30d", label: "Últimos 30 dias" },
  { value: "month", label: "Mês atual" },
  { value: "all", label: "Todo o histórico" },
];

const PAYMENT_COLORS = {
  "PIX": "border-cyan-400/25 bg-cyan-400/10 text-cyan-200",
  "Dinheiro": "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  "Cartão de crédito": "border-violet-400/25 bg-violet-400/10 text-violet-200",
  "Cartão de débito": "border-amber-400/25 bg-amber-400/10 text-amber-200",
};

export default function PosReportPanel({ selectedOrganization }) {
  const client = useQueryClient();
  const [exportingPDF, setExportingPDF] = useState(false);
  const defaultDate = dayKey(new Date());
  const [period, setPeriod] = useState("today");
  const [start, setStart] = useState(defaultDate);
  const [end, setEnd] = useState(defaultDate);

  const range = useMemo(() => {
    const today = dayKey(new Date());
    if (period === "all") return null;
    if (period === "today") return { start: today, end: today };
    if (period === "yesterday") { const d = new Date(); d.setDate(d.getDate() - 1); const k = dayKey(d); return { start: k, end: k }; }
    if (period === "month") return { start: `${today.slice(0, 7)}-01`, end: today };
    if (period === "7d") { const d = new Date(); d.setDate(d.getDate() - 6); return { start: dayKey(d), end: today }; }
    if (period === "30d") { const d = new Date(); d.setDate(d.getDate() - 29); return { start: dayKey(d), end: today }; }
    return null;
  }, [period]);

  const salesQuery = useQuery({
    // Read the complete bounded history once, and apply periods locally.
    // A failed page must never be presented as an empty or complete report.
    queryKey: ["pos-sales-report", selectedOrganization],
    enabled: Boolean(selectedOrganization),
    queryFn: async () => {
      const rows=await readOwnRows(base44.entities.PosSale,selectedOrganization,{status:"completed"},{pageSize:500});
      for(const row of rows){
        if(row.status!=="completed")throw Error("Venda fora do escopo do relatório.");
        moneyCents(row.total);
      }
      return rows;
    },
    staleTime: 30000,
  });

  useEffect(() => {
    if (!selectedOrganization) return;
    const batch=createRefreshBatch(()=>client.invalidateQueries({queryKey:["pos-sales-report",selectedOrganization]}),350);
    const unsub = base44.entities.PosSale.subscribe((event) => {
      if (event?.data?.organization_id && event.data.organization_id !== selectedOrganization) return;
      batch.request();
    });
    return () => {batch.dispose();unsub?.();};
  }, [selectedOrganization, client]);

  const filteredSales = useMemo(() => {
    if (salesQuery.isError || !salesQuery.data) return [];
    if (!range) return salesQuery.data;
    return salesQuery.data.filter((s) => {
      const k = dayKey(s.closed_at || s.opened_at || s.created_date);
      return k >= range.start && k <= range.end;
    });
  }, [salesQuery.data, salesQuery.isError, range]);

  const summary = useMemo(() => {
    const revenue = filteredSales.reduce((s, r) => s + Number(r.total || 0), 0);
    const counterSales = filteredSales.filter((s) => s.sale_type === "counter");
    const tableSales = filteredSales.filter((s) => s.sale_type === "table");
    const counterRevenue = counterSales.reduce((s, r) => s + Number(r.total || 0), 0);
    const tableRevenue = tableSales.reduce((s, r) => s + Number(r.total || 0), 0);
    const avgTicket = filteredSales.length ? revenue / filteredSales.length : 0;

    const byMethod = {};
    filteredSales.forEach((s) => {
      const m = s.payment_method || "Não informado";
      if (!byMethod[m]) byMethod[m] = { count: 0, revenue: 0 };
      byMethod[m].count += 1;
      byMethod[m].revenue += Number(s.total || 0);
    });
    const methodRows = Object.entries(byMethod).sort((a, b) => b[1].revenue - a[1].revenue);

    const productMap = {};
    filteredSales.forEach((s) => {
      (s.items || []).forEach((item) => {
        const key = item.product_id || item.name;
        if (!productMap[key]) productMap[key] = { name: item.name, quantity: 0, revenue: 0 };
        productMap[key].quantity += Number(item.quantity || 0);
        productMap[key].revenue += Number(item.unit_price || 0) * Number(item.quantity || 0);
      });
    });
    const topProducts = Object.values(productMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

    return { revenue, count: filteredSales.length, counterRevenue, tableRevenue, counterCount: counterSales.length, tableCount: tableSales.length, avgTicket, methodRows, topProducts };
  }, [filteredSales]);

  const sortedSales = useMemo(() => [...filteredSales].sort((a, b) => String(b.closed_at || b.created_date || "").localeCompare(String(a.closed_at || a.created_date || ""))), [filteredSales]);

  const periodLabel = PERIOD_OPTIONS.find((o) => o.value === period)?.label || "Período";

  const chartData = useMemo(() => {
    const map = new Map();
    filteredSales.forEach((s) => {
      const key = dayKey(s.closed_at || s.opened_at || s.created_date);
      if (!key) return;
      const cur = map.get(key) || { date: key, revenue: 0, count: 0 };
      cur.revenue += Number(s.total || 0);
      cur.count += 1;
      map.set(key, cur);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, val]) => {
      const [y2, m, d] = key.split("-");
      return { ...val, label: `${d}/${m}` };
    });
  }, [filteredSales]);

  const chartHeight = Math.max(200, Math.min(400, chartData.length * 32));

  const exportPDF = async () => {
    if (exportingPDF || salesQuery.isError || !filteredSales.length) return;
    setExportingPDF(true);
    try {
    // PDF generation is a heavy dependency: load only after the user requests export.
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = 16;

    // Header
    doc.setFillColor(0, 0, 0);
    doc.rect(0, 0, pageW, 28, "F");
    doc.setTextColor(103, 232, 249);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("Faturê - Relatório de Vendas PDV", margin, 12);
    doc.setTextColor(180, 180, 180);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(`Período: ${periodLabel}`, margin, 18);
    doc.text(`Gerado em: ${new Date().toLocaleString("pt-BR")}`, margin, 23);
    y = 36;

    // Summary
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Resumo", margin, y);
    y += 6;
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    const summaryLines = [
      `Faturamento total: ${money.format(summary.revenue)}`,
      `Total de vendas: ${summary.count}  |  Ticket médio: ${money.format(summary.avgTicket)}`,
      `Balcão: ${summary.counterCount} venda(s) - ${money.format(summary.counterRevenue)}`,
      `Mesas: ${summary.tableCount} venda(s) - ${money.format(summary.tableRevenue)}`,
    ];
    summaryLines.forEach((line) => { doc.text(line, margin, y); y += 5; });
    y += 3;

    // Payment methods
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Formas de pagamento", margin, y);
    y += 6;
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    summary.methodRows.forEach(([method, data]) => {
      const pct = summary.revenue ? (data.revenue / summary.revenue) * 100 : 0;
      doc.text(`${method}: ${data.count} venda(s) - ${money.format(data.revenue)} (${pct.toFixed(1).replace(".", ",")}%)`, margin, y);
      y += 5;
    });
    y += 3;

    // Top products
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Produtos mais vendidos", margin, y);
    y += 6;
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    summary.topProducts.forEach((p, i) => {
      if (y > 275) { doc.addPage(); y = 16; }
      doc.text(`${i + 1}. ${p.name} - ${p.quantity} un. - ${money.format(p.revenue)}`, margin, y);
      y += 5;
    });
    y += 3;

    // Sales table
    if (y > 260) { doc.addPage(); y = 16; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Vendas detalhadas", margin, y);
    y += 6;
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("Data", margin, y);
    doc.text("Tipo", 60, y);
    doc.text("Mesa", 80, y);
    doc.text("Pagamento", 100, y);
    doc.text("Itens", 145, y);
    doc.text("Total", pageW - margin - 4, y, { align: "right" });
    y += 4;
    doc.setDrawColor(200, 200, 200);
    doc.line(margin, y, pageW - margin, y);
    y += 4;
    doc.setFont("helvetica", "normal");
    sortedSales.forEach((s) => {
      if (y > 280) { doc.addPage(); y = 16; }
      const date = s.closed_at ? dateTime.format(new Date(s.closed_at)) : "—";
      const type = s.sale_type === "table" ? "Mesa" : "Balcão";
      doc.text(date, margin, y);
      doc.text(type, 60, y);
      doc.text(s.table_label || "—", 80, y);
      doc.text(s.payment_method || "—", 100, y);
      doc.text(String((s.items || []).length), 145, y);
      doc.text(money.format(Number(s.total || 0)), pageW - margin - 4, y, { align: "right" });
      y += 4.5;
    });

    doc.save(`relatorio-pdv-${dayKey(new Date())}.pdf`);
    } catch (error) {
      console.error("pos_report_pdf_failed", error);
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setExportingPDF(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-white">Relatório de vendas PDV</h2>
            <p className="mt-1 text-sm text-slate-500">Vendas de balcão e mesas finalizadas no período.</p>
          </div>
          <div className="flex items-center gap-2">
            <select aria-label="Período" value={period} onChange={(e) => setPeriod(e.target.value)} className="min-w-0 rounded-lg border border-white/10 bg-black px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
              {PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <button onClick={exportPDF} disabled={filteredSales.length === 0 || exportingPDF} className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-400/20 disabled:opacity-40">
              <FileDown className="h-3.5 w-3.5" /> {exportingPDF?"Gerando...":"PDF"}
            </button>
          </div>
        </div>
      </div>

      {salesQuery.isLoading ? (
        <div className="flex min-h-[300px] items-center justify-center"><Clock className="h-7 w-7 animate-spin text-cyan-300" /></div>
      ) : salesQuery.isError ? (
        <div role="alert" className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-5 text-sm text-amber-200">
          <p className="font-semibold">Não foi possível confirmar o histórico de vendas.</p>
          <p className="mt-1 text-xs">Nenhum total parcial ou PDF será exibido. Confira a conexão e tente novamente.</p>
          <button type="button" onClick={()=>salesQuery.refetch()} disabled={salesQuery.isFetching} className="mt-3 rounded-lg border border-amber-400/30 px-3 py-2 font-semibold disabled:opacity-50">Tentar novamente</button>
        </div>
      ) : filteredSales.length === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
          <Receipt className="mb-3 h-8 w-8 text-slate-600" />
          <p className="font-semibold text-slate-200">Nenhuma venda no período</p>
          <p className="mt-1 text-sm text-slate-500">As vendas finalizadas no PDV aparecerão aqui.</p>
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <SummaryCard icon={CircleDollarSign} label="Faturamento" value={money.format(summary.revenue)} color="emerald" />
            <SummaryCard icon={ShoppingBag} label="Vendas" value={summary.count} helper={`Ticket ${money.format(summary.avgTicket)}`} color="cyan" />
            <SummaryCard icon={Store} label="Balcão" value={summary.counterCount} helper={money.format(summary.counterRevenue)} color="violet" />
            <SummaryCard icon={Utensils} label="Mesas" value={summary.tableCount} helper={money.format(summary.tableRevenue)} color="pink" />
          </div>

          {/* Daily chart */}
          <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-semibold text-white"><BarChart3 className="h-4 w-4 text-cyan-300" />Vendas por dia</h3>
            <div className="mt-4" style={{ height: chartHeight }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" tick={{ fill: "#94a3b8", fontSize: 11 }} axisLine={{ stroke: "rgba(255,255,255,0.1)" }} tickLine={false} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$ ${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`} />
                  <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} contentStyle={{ background: "#0a0a0a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 12 }} labelStyle={{ color: "#fff" }} formatter={(value, name) => name === "revenue" ? [money.format(Number(value)), "Faturamento"] : [value, "Vendas"]} />
                  <Bar dataKey="revenue" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Payment methods */}
            <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
              <h3 className="flex items-center gap-2 font-semibold text-white"><Wallet className="h-4 w-4 text-cyan-300" />Formas de pagamento</h3>
              <div className="mt-4 space-y-2">
                {summary.methodRows.map(([method, data]) => {
                  const pct = summary.revenue ? (data.revenue / summary.revenue) * 100 : 0;
                  return (
                    <div key={method} className={`rounded-xl border p-3 ${PAYMENT_COLORS[method] || "border-white/8 bg-black/15 text-slate-300"}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{method}</span>
                        <span className="text-xs">{data.count} venda(s)</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <strong className="text-base">{money.format(data.revenue)}</strong>
                        <span className="text-xs opacity-70">{pct.toFixed(1).replace(".", ",")}%</span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-full bg-black/20">
                        <div className="h-full rounded-full bg-current opacity-60" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Top products */}
            <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
              <h3 className="flex items-center gap-2 font-semibold text-white"><TrendingUp className="h-4 w-4 text-cyan-300" />Produtos mais vendidos</h3>
              <div className="mt-4 space-y-2">
                {summary.topProducts.map((p, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-xl border border-white/8 bg-black/20 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/8 bg-white/[0.04] text-xs font-black text-slate-300">#{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.quantity} unidade(s)</p>
                    </div>
                    <strong className="shrink-0 text-emerald-300">{money.format(p.revenue)}</strong>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Recent sales */}
          <section className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-white">Vendas recentes</h3>
              <span className="text-xs text-slate-500">{Math.min(50,sortedSales.length)} de {sortedSales.length} venda(s) · PDF completo</span>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-white/8 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-3 pr-4">Data</th>
                    <th className="py-3 pr-4">Tipo</th>
                    <th className="py-3 pr-4">Mesa</th>
                    <th className="py-3 pr-4">Pagamento</th>
                    <th className="py-3 pr-4 text-right">Itens</th>
                    <th className="py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSales.slice(0, 50).map((s) => (
                    <tr key={s.id} className="border-b border-white/5">
                      <td className="py-3 pr-4 text-slate-400">{s.closed_at ? dateTime.format(new Date(s.closed_at)) : "—"}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${s.sale_type === "table" ? "border-amber-400/20 bg-amber-400/10 text-amber-200" : "border-cyan-400/20 bg-cyan-400/10 text-cyan-200"}`}>
                          {s.sale_type === "table" ? <><Utensils className="h-3 w-3" />Mesa</> : <><Store className="h-3 w-3" />Balcão</>}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-400">{s.table_label || "—"}</td>
                      <td className="py-3 pr-4 text-slate-300">{s.payment_method || "—"}</td>
                      <td className="py-3 pr-4 text-right text-slate-400">{(s.items || []).length}</td>
                      <td className="py-3 text-right font-bold text-emerald-300">{money.format(Number(s.total || 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** @param {{icon: import("lucide-react").LucideIcon, label: React.ReactNode, value: React.ReactNode, helper?: React.ReactNode, color?: string}} props */
function SummaryCard({ icon: Icon, label, value, helper, color = "cyan" }) {
  const colors = {
    cyan: "from-cyan-400/20 to-cyan-400/5 text-cyan-300 border-cyan-400/20",
    pink: "from-fuchsia-400/20 to-fuchsia-400/5 text-fuchsia-300 border-fuchsia-400/20",
    violet: "from-violet-400/20 to-violet-400/5 text-violet-300 border-violet-400/20",
    green: "from-emerald-400/20 to-emerald-400/5 text-emerald-300 border-emerald-400/20",
  };
  const valueColors = {
    cyan: "text-cyan-100", pink: "text-fuchsia-100", violet: "text-violet-100", green: "text-emerald-300",
  };
  return (
    <div className="min-w-0 rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
      <div className={`mb-3 inline-flex rounded-xl border bg-gradient-to-br p-2.5 ${colors[color]}`}><Icon className="h-5 w-5" /></div>
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-bold sm:text-2xl ${valueColors[color]}`}>{value}</p>
      {helper && <p className="mt-2 text-xs text-slate-500">{helper}</p>}
    </div>
  );
}
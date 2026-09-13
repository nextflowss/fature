import { Target, CircleDollarSign, ShoppingBag, ReceiptText, WalletCards, Truck, ArrowUpRight } from "lucide-react";

export function createGoalsPanel(ctx) {
  const {
    data, selectedOrganization, orders, setGoalEditOpen, goalEditOpen, setGoalSaving, goalSaving,
    dayKey, isCancelled, money, MetricCard, base44, queryClientInstance, toast
  } = ctx;

  const renderGoals = () => {
    const nowKey = dayKey(new Date());
    const monthKey = nowKey.slice(0, 7);
    const goal = [...(data.goals || [])]
      .filter((row) => row.month === monthKey && (!row.organization_id || row.organization_id === selectedOrganization))
      .sort((a, b) => new Date(b.updated_date || b.created_date || 0).getTime() - new Date(a.updated_date || a.created_date || 0).getTime())[0]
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
        queryClientInstance.setQueryData(queryKey, (/** @type {any} */ current) => {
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


  return { renderGoals };
}

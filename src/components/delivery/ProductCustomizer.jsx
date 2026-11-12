import { useMemo, useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { isComplementActive, isOptionActive } from "@/components/delivery/catalog/catalogModel.mjs";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function ProductCustomizer({ product, groups, primaryColor, onClose, onAdd, initial = null, theme = "light" }) {
  const dark = theme === "dark";
  const [selected, setSelected] = useState(() => Object.fromEntries((initial?.selections || []).map(group => [group.group_id, group.option_ids || []])));
  const [quantity, setQuantity] = useState(() => Number(initial?.quantity || 1));
  const [notes, setNotes] = useState(() => initial?.notes || "");
  const relevantGroups = useMemo(() => (groups || []).filter(g => isComplementActive(g) && (g.product_ids || []).includes(product.id)).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)), [groups, product.id]);
  const optionsCost = relevantGroups.reduce((sum, group) => {
    const chosen = selected[group.id] || [];
    return sum + (group.options || []).filter(o => isOptionActive(o) && chosen.includes(o.id)).reduce((total, o) => total + Number(o.price || 0), 0);
  }, 0);
  const unitPrice = Math.round((Number(product.price || 0) + optionsCost) * 100) / 100;
  const complete = relevantGroups.every(g => {
    const chosen=selected[g.id]||[];
    const options=new Set((g.options||[]).filter(isOptionActive).map(o=>o.id));
    const count=chosen.length;
    return chosen.every(id=>options.has(id))&&count>=Number(g.min_select||0)&&count<=Number(g.max_select||1);
  });
  const toggle = (group, optionId) => {
    const current = selected[group.id] || [];
    const next = current.includes(optionId) ? current.filter(id => id !== optionId) : Number(group.max_select || 1) === 1 ? [optionId] : current.length < Number(group.max_select || 1) ? [...current, optionId] : current;
    setSelected(prev => ({ ...prev, [group.id]: next }));
  };
  const submit = () => {
    if (!complete || product.available === false) return;
    const selections = relevantGroups.filter(g => (selected[g.id] || []).length).map(g => ({ group_id: g.id, option_ids: selected[g.id] }));
    const selectedComplements = relevantGroups.filter(g => (selected[g.id] || []).length).map(g => ({ group_id: g.id, group_name: g.name, options: (g.options || []).filter(o => (selected[g.id] || []).includes(o.id)).map(o => ({ id: o.id, name: o.name, price: Number(o.price || 0) })) }));
    const optionLabels = selectedComplements.flatMap(g => g.options.map(o => o.name));
    onAdd({ id: crypto.randomUUID(), product_id: product.id, name: product.name, price: unitPrice, quantity, selections, selected_complements: selectedComplements, option_labels: optionLabels, notes: notes.trim().slice(0, 300) });
    onClose();
  };
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label={"Personalizar " + product.name} className={"flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl " + (dark ? "border-white/15 bg-[#151922] text-white" : "border-transparent bg-white text-slate-900")}>
      <div className="relative shrink-0">
        {product.image_url ? <img src={product.image_url} alt={product.name} className="h-36 w-full object-cover sm:h-44"/> : <div className={"h-10 " + (dark ? "bg-[#202733]" : "bg-slate-100")}/>}
        <button onClick={onClose} aria-label="Fechar" className={"absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full shadow " + (dark ? "bg-[#202733] text-white" : "bg-white text-slate-700")}><X className="h-4 w-4"/></button>
      </div>
      <div className="space-y-4 overflow-y-auto p-4 sm:p-5">
        <div><h2 className={"text-lg font-extrabold " + (dark ? "text-white" : "text-slate-900")}>{product.name}</h2>{product.description && <p className={"mt-1 text-sm leading-5 " + (dark ? "text-slate-400" : "text-slate-500")}>{product.description}</p>}<p className="mt-2 font-bold" style={{ color: primaryColor }}>{currency.format(product.price)}</p></div>
        {relevantGroups.map(group => <section key={group.id} className={"overflow-hidden rounded-2xl border " + (dark ? "border-white/10" : "border-slate-200")}>
          <div className={"px-4 py-3 " + (dark ? "bg-[#202633]" : "bg-slate-50")}><div className="flex items-start justify-between gap-2"><h3 className={"text-sm font-bold " + (dark ? "text-white" : "text-slate-900")}>{group.name}</h3><span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold " + (Number(group.min_select || 0) > 0 ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600")}>{Number(group.min_select || 0) > 0 ? "Obrigatório" : "Opcional"}</span></div>{group.description && <p className={"mt-1 text-xs " + (dark ? "text-slate-400" : "text-slate-500")}>{group.description}</p>}<p className={"mt-1 text-[11px] " + (dark ? "text-slate-400" : "text-slate-500")}>Escolha de {group.min_select || 0} a {group.max_select || 1} · {(selected[group.id] || []).length} selecionada(s)</p></div>
          <div className={"divide-y " + (dark ? "divide-white/10" : "divide-slate-100")}>{(group.options || []).filter(isOptionActive).map(option => {
            const checked = (selected[group.id] || []).includes(option.id);
            return <button type="button" key={option.id} aria-pressed={checked} onClick={() => toggle(group, option.id)} className={"flex w-full items-center gap-3 px-4 py-3 text-left " + (dark ? "hover:bg-white/5" : "hover:bg-slate-50")}>
              <span className={"flex h-5 w-5 shrink-0 items-center justify-center border " + (Number(group.max_select || 1) === 1 ? "rounded-full " : "rounded-md ") + (checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white")}>{checked && <Check className="h-3 w-3" />}</span>
              <span className={"flex-1 text-sm font-medium " + (dark ? "text-slate-200" : "text-slate-700")}>{option.name}</span><span className={"text-xs font-bold " + (dark ? "text-cyan-200" : "text-slate-600")}>{Number(option.price || 0) > 0 ? "+ " + currency.format(option.price) : "Grátis"}</span>
            </button>;
          })}</div>
        </section>)}
        <label className={"block text-xs font-semibold " + (dark ? "text-slate-300" : "text-slate-600")}>Observações (opcional)<textarea maxLength={300} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Ex.: sem cebola" rows={2} className={"mt-2 w-full resize-none rounded-xl border p-3 text-sm outline-none " + (dark ? "border-white/15 bg-[#0b0f16] text-slate-100 placeholder:text-slate-600" : "border-slate-200 text-slate-700")}/></label>
      </div>
      <div className={"shrink-0 space-y-3 border-t p-4 " + (dark ? "border-white/10 bg-[#151922]" : "border-slate-100 bg-white")}>
        {!complete && <p className={"text-center text-xs " + (dark ? "text-amber-300" : "text-amber-700")}>Selecione as opções obrigatórias para continuar.</p>}
        <div className="flex items-center gap-3"><div className={"flex items-center rounded-xl border " + (dark ? "border-white/10" : "border-slate-200")}><button aria-label="Diminuir quantidade" onClick={() => setQuantity(q => Math.max(1, q - 1))} className="p-2.5"><Minus className="h-4 w-4"/></button><span className={"w-7 text-center text-sm font-bold " + (dark ? "text-white" : "text-slate-800")}>{quantity}</span><button aria-label="Aumentar quantidade" onClick={() => setQuantity(q => Math.min(30, q + 1))} className="p-2.5"><Plus className="h-4 w-4"/></button></div>
          <button disabled={!complete || product.available === false} onClick={submit} style={{ background: primaryColor }} className="flex min-w-0 flex-1 items-center justify-between rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-40"><span>Adicionar</span><span>{currency.format(unitPrice * quantity)}</span></button>
        </div>
      </div>
    </div>
  </div>;
}

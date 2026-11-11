import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Eye, EyeOff, Package, Search } from "lucide-react";

export default function CatalogOperationsPanel({ mode, products, categories, selectedOrganization, canEdit, onChanged }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(null);
  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  const rows = products.filter(p => (!search || p.name?.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))) && (filter === "all" || (filter === "available" ? p.available !== false : filter === "paused" ? p.available === false : filter === "low" ? p.stock_enabled && Number(p.stock_quantity || 0) <= Number(p.min_stock_alert || 0) : true)));
  const changeAvailability = async product => {
    if (!canEdit || busy) return;
    setBusy(product.id);
    try {
      await base44.entities.Product.update(product.id, { available: product.available === false });
      onChanged();
      toast.success(product.available === false ? "Produto reativado no cardápio." : "Produto pausado no cardápio.");
    } catch (error) { toast.error(error?.message || "Falha ao alterar disponibilidade."); }
    finally { setBusy(null); }
  };
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
    <div>
      <h2 className="font-semibold text-white">{mode === "availability" ? "Pausar e reativar produtos" : "Controle de estoque dos produtos"}</h2>
      <p className="mt-1 text-xs leading-relaxed text-slate-400">{mode === "availability" ? "Disponibilidade compartilhada pelo cardápio Next e pelo PDV que usam este catálogo." : "Saldos cadastrados e avisos de baixo estoque. A baixa automática por venda exige validação adicional."}</p>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="relative block"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" /><input aria-label="Buscar produto" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar produto" className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-3 text-sm text-white outline-none" /></label>
      <select aria-label="Filtrar catálogo" value={filter} onChange={e => setFilter(e.target.value)} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white"><option value="all">Todos os produtos</option><option value="available">Disponíveis</option><option value="paused">Pausados</option><option value="low">Estoque baixo</option></select>
    </div>
    <div className="flex flex-wrap gap-2 text-xs text-slate-400"><span>{products.length} itens</span><span>•</span><span>{products.filter(p => p.available === false).length} pausados</span><span>•</span><span>{products.filter(p => p.stock_enabled && Number(p.stock_quantity || 0) <= Number(p.min_stock_alert || 0)).length} com estoque baixo</span></div>
    {rows.length === 0 && <p className="rounded-xl bg-white/[0.03] p-5 text-center text-sm text-slate-500">Nenhum produto corresponde aos filtros.</p>}
    <div className="space-y-2">
      {rows.map(product => <div key={product.id} className="flex items-center gap-3 rounded-xl border border-white/10 p-3">
        {product.image_url ? <img src={product.image_url} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white/5"><Package className="h-5 w-5 text-slate-600" /></div>}
        <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-white">{product.name}</div><p className="truncate text-xs text-slate-500">{categoryNames.get(product.category_id) || "Sem categoria"}</p>{mode === "inventory" && <p className="text-xs text-slate-300">{product.stock_enabled ? `${Number(product.stock_quantity || 0)} unidade(s) · alerta: ${Number(product.min_stock_alert || 0)}` : "Controle de estoque desligado"}</p>}</div>
        {mode === "availability" && <button type="button" disabled={!canEdit || Boolean(busy)} onClick={() => changeAvailability(product)} className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-40 ${product.available === false ? "border-amber-400/20 text-amber-200" : "border-emerald-400/20 text-emerald-300"}`}>{product.available === false ? <><EyeOff className="h-4 w-4"/>Pausado</> : <><Eye className="h-4 w-4"/>Ativo</>}</button>}
      </div>)}
    </div>
    {!canEdit && <p className="text-xs text-amber-200">Modo consulta. Alterações de disponibilidade são restritas a administradores.</p>}
  </section>;
}

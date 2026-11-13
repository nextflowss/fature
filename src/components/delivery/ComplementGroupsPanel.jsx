import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Plus, Pencil, X, Trash2, Layers3, ArrowUp, ArrowDown } from "lucide-react";
import { asArray, isTimedPause } from "@/components/delivery/catalog/catalogModel.mjs";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const emptyDraft = (focusProductId=null) => ({ name: "", description: "", active: true, sort_order: 0, min_select: 0, max_select: 1, product_ids: focusProductId?[focusProductId]:[], options: [] });
const freshOption = () => ({ id: crypto.randomUUID(), name: "", price: 0, active: true, paused_until: "1970-01-01T00:00:00.000Z", sort_order: 0 });

export default function ComplementGroupsPanel({ organizationId, products, canEdit, focusProductId = null, onSaved }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [search, setSearch] = useState("");
  const { data: groups = [], isLoading, isError } = useQuery({
    queryKey: ["complement-groups", organizationId],
    enabled: Boolean(organizationId),
    queryFn: async () => {
      const response = await base44.entities.ComplementGroup.filter({ organization_id: organizationId }, { sort: "sort_order", limit: 200 });
      return asArray(response);
    },
  });
  const save = useMutation({
    mutationFn: async (/** @type {any} */ value) => {
      if (!canEdit) throw new Error("Somente administradores podem editar complementos.");
      const name = value.name.trim();
      const activeOptions = value.options.filter(o => o.active !== false && !isTimedPause(o));
      const min = Number(value.min_select);
      const max = Number(value.max_select);
      if (!name || name.length > 100) throw new Error("Informe um nome de até 100 caracteres.");
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 1 || max < min || max > 30) throw new Error("Confira o mínimo e o máximo de escolhas.");
      if(!Number.isSafeInteger(Number(value.sort_order))||Math.abs(Number(value.sort_order))>100000)throw new Error("A ordem da lista precisa ser um número inteiro.");
      if (value.active && activeOptions.length < min) throw new Error("O mínimo de escolhas supera as opções ativas.");
      if (value.options.length > 30 || value.options.some(o => !o.name.trim() || o.name.length > 100 || !Number.isFinite(Number(o.price)) || Number(o.price) < 0 || Number(o.price) > 100000)) throw new Error("Confira os nomes e preços das opções.");
      const seen = new Set();
      if (value.options.some(o => { if (seen.has(o.id)) return true; seen.add(o.id); return false; })) throw new Error("Há opções repetidas.");
      const payload = {
        name, description: String(value.description || "").slice(0, 300),
        active: value.active !== false, sort_order: Number(value.sort_order) || 0,
        min_select: min, max_select: max,
        product_ids: value.product_ids.filter(id => products.some(p => p.id === id)),
        options: value.options.map((o, index) => ({ id: o.id, name: o.name.trim(), price: Number(o.price), active: o.active !== false, paused_until: o.paused_until || "1970-01-01T00:00:00.000Z", sort_order: index })),
      };
      const response=await base44.functions.invoke("manageMerchantCatalog",{
        organization_id:organizationId,kind:"complement",action:"save",id:value.id||"",
        expected_updated_date:value.updated_date||"",data:payload
      });
      if(response.data?.ok!==true)throw new Error(response.data?.error||"Lista de complementos não salva.");
      return response.data;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["complement-groups", organizationId] });
      setDraft(null);
      if(onSaved)await onSaved();
      toast.success("Lista de complementos salva.");
    },
    onError: error => toast.error(error.message || "Não foi possível salvar a lista."),
  });
  const toggleActive = useMutation({
    mutationFn: async (/** @type {any} */ group) => {
      if (!canEdit) throw new Error("Sem permissão.");
      const response=await base44.functions.invoke("manageMerchantCatalog",{
        organization_id:organizationId,kind:"complement",action:"toggle",id:group.id,expected_updated_date:group.updated_date
      });
      if(response.data?.ok!==true)throw new Error(response.data?.error||"Lista não alterada.");
      return response.data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["complement-groups", organizationId] }),
    onError: e => toast.error(e.message || "Falha ao atualizar."),
  });
  const visible = groups.filter(g => !search || g.name?.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const change = patch => setDraft(prev => ({ ...prev, ...patch }));
  const changeOption = (id, patch) => setDraft(prev => ({ ...prev, options: prev.options.map(o => o.id === id ? { ...o, ...patch } : o) }));
  const moveOption=(id,delta)=>setDraft(prev=>{
    const options=[...prev.options];const index=options.findIndex(o=>o.id===id);const target=index+delta;
    if(index<0||target<0||target>=options.length)return prev;
    [options[index],options[target]]=[options[target],options[index]];
    return {...prev,options};
  });
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
      <div><h2 className="font-semibold text-white">Listas de complementos</h2><p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-400">Crie grupos reutilizáveis, vincule a vários produtos e escolha limites mínimos e máximos. As escolhas aparecem no cardápio online.</p></div>
      {canEdit && <button onClick={() => setDraft(emptyDraft(focusProductId))} className="flex items-center gap-2 rounded-xl bg-cyan-300 px-3 py-2.5 text-xs font-bold text-black"><Plus className="h-4 w-4"/>Nova lista</button>}
    </div>
    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar lista de complementos..." className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none" />
    {isLoading && <p className="text-sm text-slate-400">Carregando listas...</p>}
    {isError && <p className="rounded-xl border border-rose-400/25 p-3 text-sm text-rose-300">Não foi possível carregar os complementos.</p>}
    {!isLoading && visible.length === 0 && <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-500">Nenhuma lista cadastrada. Crie uma para oferecer opções aos clientes.</p>}
    {visible.map(group => <div key={group.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="rounded-xl bg-cyan-400/10 p-2"><Layers3 className="h-5 w-5 text-cyan-300"/></div>
      <div className="min-w-0 flex-1"><h3 className="font-medium text-white">{group.name}</h3><p className="text-xs text-slate-400">{group.options?.length || 0} opções · {group.product_ids?.length || 0} produtos · {group.min_select || 0} a {group.max_select || 1} escolhas · Ordem {group.sort_order??0}</p></div>
      <span className={"rounded-full px-2 py-1 text-xs " + (group.active === false ? "bg-slate-400/15 text-slate-400" : "bg-emerald-400/15 text-emerald-300")}>{group.active === false ? "Pausado" : "Ativo"}</span>
      {canEdit && <div className="flex gap-2"><button onClick={() => setDraft({ ...emptyDraft(focusProductId), ...group, options: (group.options || []).slice().sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)).map(o => ({ ...o })), product_ids: [...(group.product_ids || [])] })} className="rounded-lg border border-white/10 p-2 text-slate-300" aria-label={"Editar " + group.name}><Pencil className="h-4 w-4"/></button><button onClick={() => toggleActive.mutate(group)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300" disabled={toggleActive.isPending}>{group.active === false ? "Reativar" : "Pausar"}</button></div>}
    </div>)}
    {draft && <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setDraft(null); }}>
      <div role="dialog" aria-modal="true" aria-label="Editar lista de complementos" className="flex max-h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-[#111115] shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 p-4"><h3 className="font-semibold text-white">{draft.id ? "Editar complementos" : "Nova lista de complementos"}</h3><button onClick={() => setDraft(null)} aria-label="Fechar" className="p-2 text-slate-400"><X className="h-5 w-5"/></button></div>
        <form className="space-y-5 overflow-y-auto p-4 sm:p-5" onSubmit={e => { e.preventDefault(); save.mutate(draft); }}>
          <label className="block text-xs text-slate-400">Nome da lista<input required maxLength={100} value={draft.name} onChange={e => change({ name: e.target.value })} placeholder="Ex.: Escolha seu sabor" className="mt-1 w-full rounded-xl border border-white/10 bg-black p-3 text-sm text-white"/></label>
          <label className="block text-xs text-slate-400">Orientação ao cliente<input value={draft.description} onChange={e => change({ description: e.target.value })} placeholder="Ex.: Selecione sua cobertura preferida" className="mt-1 w-full rounded-xl border border-white/10 bg-black p-3 text-sm text-white"/></label>
          <label className="block text-xs text-slate-400">Ordem desta lista no preenchimento<input type="number" step="1" min="-100000" max="100000" value={draft.sort_order} onChange={e=>change({sort_order:Number(e.target.value)||0})} className="mt-1 w-full rounded-xl border border-white/10 bg-black p-3 text-sm text-white"/><span className="mt-1 block text-[11px] text-slate-500">Listas com número menor aparecem primeiro para o cliente.</span></label>
          <div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-400">Mínimo de escolhas<input type="number" min="0" max="30" value={draft.min_select} onChange={e => change({ min_select: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-white/10 bg-black p-3 text-sm text-white"/></label><label className="text-xs text-slate-400">Máximo de escolhas<input type="number" min="1" max="30" value={draft.max_select} onChange={e => change({ max_select: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-white/10 bg-black p-3 text-sm text-white"/></label></div>
          <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={draft.active !== false} onChange={e => change({ active: e.target.checked })}/>Lista ativa</label>
          <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-semibold text-white">Opções e valores</h4><button type="button" onClick={() => change({ options: [...draft.options, freshOption()] })} disabled={draft.options.length >= 30} className="text-xs font-semibold text-cyan-300">+ Adicionar opção</button></div>
            <p className="text-[11px] text-slate-500">Use as setas para definir a sequência das opções. O cliente verá exatamente esta ordem.</p>
            {draft.options.map((option,index) => <div key={option.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 p-3">
              <div className="flex shrink-0 flex-col items-center gap-0.5"><span className="text-[10px] text-slate-500">{index+1}</span><button type="button" disabled={index===0} onClick={()=>moveOption(option.id,-1)} aria-label={"Subir opção "+option.name} className="rounded p-1 text-slate-300 hover:bg-white/10 disabled:opacity-20"><ArrowUp className="h-3.5 w-3.5"/></button><button type="button" disabled={index===draft.options.length-1} onClick={()=>moveOption(option.id,1)} aria-label={"Descer opção "+option.name} className="rounded p-1 text-slate-300 hover:bg-white/10 disabled:opacity-20"><ArrowDown className="h-3.5 w-3.5"/></button></div>
              <input value={option.name} onChange={e => changeOption(option.id, { name: e.target.value })} placeholder="Nome do complemento" aria-label="Nome do complemento" className="min-w-[150px] flex-1 rounded-lg border border-white/10 bg-black p-2 text-sm text-white" />
              <label className="w-28 text-xs text-slate-400">Preço (R$)<input type="number" min="0" step="0.01" value={option.price} onChange={e => changeOption(option.id, { price: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-white/10 bg-black p-2 text-sm text-white"/></label>
              <label className="flex items-center gap-1 text-xs text-slate-400"><input type="checkbox" checked={option.active !== false && !isTimedPause(option)} onChange={e => changeOption(option.id, { active: e.target.checked, paused_until: "1970-01-01T00:00:00.000Z" })}/>Ativo</label>
              <select aria-label={"Pausa "+option.name} value={isTimedPause(option)?"timed":option.active===false?"paused":"active"}
                onChange={e=>{
                  const action=e.target.value;
                  changeOption(option.id, action==="paused"?{active:false,paused_until:"1970-01-01T00:00:00.000Z"}:action==="1h"?{active:true,paused_until:new Date(Date.now()+3600000).toISOString()}:action==="3h"?{active:true,paused_until:new Date(Date.now()+10800000).toISOString()}:{active:true,paused_until:"1970-01-01T00:00:00.000Z"});
                }}
                className="rounded-lg border border-white/10 bg-black px-2 py-2 text-xs text-slate-200">
                <option value="active">Disponível</option><option value="paused">Pausar</option><option value="1h">Pausa 1h</option><option value="3h">Pausa 3h</option>{isTimedPause(option)&&<option value="timed">Pausa temporária ativa</option>}
              </select>
              <button type="button" onClick={() => change({ options: draft.options.filter(o => o.id !== option.id) })} aria-label="Remover opção" className="p-2 text-rose-300"><Trash2 className="h-4 w-4"/></button>
            </div>)}
            {!draft.options.length && <p className="text-xs text-slate-500">Adicione as opções que poderão ser escolhidas no cardápio.</p>}
          </div>
          <div className="space-y-2"><h4 className="text-sm font-semibold text-white">Disponível nos produtos</h4><p className="text-xs text-slate-500">A mesma lista pode ser usada em vários produtos.</p><div className="max-h-40 space-y-2 overflow-y-auto rounded-xl border border-white/10 p-3">
            {products.map(product => <label key={product.id} className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={draft.product_ids.includes(product.id)} onChange={e => change({ product_ids: e.target.checked ? [...draft.product_ids, product.id] : draft.product_ids.filter(id => id !== product.id) })}/><span className="flex-1">{product.name}</span><span className="text-slate-500">{currency.format(product.price)}</span></label>)}
          </div></div>
          <div className="sticky bottom-0 flex gap-2 bg-[#111115] pb-2"><button type="submit" disabled={save.isPending} className="flex-1 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-bold text-black disabled:opacity-50">{save.isPending ? "Salvando..." : "Salvar lista"}</button><button type="button" onClick={() => setDraft(null)} className="rounded-xl border border-white/10 px-4 py-3 text-sm text-slate-300">Cancelar</button></div>
        </form>
      </div>
    </div>}
  </section>;
}

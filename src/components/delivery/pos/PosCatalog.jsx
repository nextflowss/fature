import { Search, LayoutGrid, PackageOpen, Plus, Sparkles } from "lucide-react";
import {startingPrice} from "@/components/delivery/catalog/catalogDisplayPrice.mjs";
import { inputClass, money } from "./posModel.mjs";

export default function PosCatalog({ products=[], groups=[], categories=[], search, onSearch, category, onCategory, onPick, loading, blocked }) {
  const categoryMap=new Map(categories.map(group=>[group.id,group.name]));
  const filtered=products.filter(item=>{
    if (item.active===false||item.available===false||item.stock_enabled===true&&Number(item.stock_quantity||0)<=0) return false;
    if (category!=="all"&&item.category_id!==category) return false;
    const query=search.trim().toLocaleLowerCase("pt-BR");
    return !query||String(item.name||"").toLocaleLowerCase("pt-BR").includes(query)||String(item.id||"").toLocaleLowerCase("pt-BR").includes(query);
  });
  const displayPrices=new Map(filtered.map(item=>[item.id,startingPrice(item,groups)]));
 const availableCount=filtered.filter(item=>displayPrices.get(item.id)!==null).length;
 const categoryGroups=category==="all"?categories:[...categories.filter(c=>c.id===category)];
  const grouped=categoryGroups.map(group=>({id:group.id,name:group.name,items:filtered.filter(item=>item.category_id===group.id)})).filter(g=>g.items.length);
  const other=filtered.filter(item=>!categoryMap.has(item.category_id));
  if (other.length) grouped.push({id:"uncategorized",name:"Outros produtos",items:other});
  return <section className="min-w-0 rounded-2xl border border-white/10 bg-[#151922] p-3 sm:p-4">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold text-white"><LayoutGrid className="h-4 w-4 text-cyan-300"/> Cardápio</h3><span className="text-xs text-slate-500">{availableCount} disponíveis</span></div>
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input autoComplete="off" value={search} onChange={e=>onSearch(e.target.value)} placeholder="Buscar produto por nome ou ID" className={inputClass+" pl-10"}/></label>
      <select aria-label="Selecionar grupo de produtos" value={category} onChange={e=>onCategory(e.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2.5 text-xs text-slate-200 outline-none"><option value="all">Todos os itens</option>{categories.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select>
    </div>
    <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-2" aria-label="Categorias rápidas">
      <button aria-pressed={category==="all"} onClick={()=>onCategory("all")} className={"min-h-9 shrink-0 rounded-xl px-3 text-xs font-semibold "+(category==="all"?"bg-fuchsia-400 text-[#211226]":"bg-[#292137] text-fuchsia-200 hover:bg-[#3b294d]")}>Topo</button>
      {categories.map((group,index)=><button key={group.id} onClick={()=>onCategory(group.id)} aria-pressed={category===group.id} className={"min-h-9 max-w-[220px] shrink-0 truncate rounded-xl px-3 text-xs font-semibold "+(category===group.id?"bg-cyan-400 text-[#04252d]":index%2===0?"bg-rose-400/20 text-rose-200 hover:bg-rose-400/30":"bg-amber-400/15 text-amber-100 hover:bg-amber-400/25")}>{group.name}</button>)}
    </div>
    {blocked&&<p role="alert" className="mt-3 rounded-xl border border-rose-400/25 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">Não foi possível validar o catálogo. Atualize antes de registrar uma venda.</p>}
    {loading&&<p className="py-12 text-center text-sm text-slate-400">Carregando cardápio...</p>}
    {!loading&&filtered.length===0&&<div className="flex flex-col items-center gap-2 py-12 text-slate-500"><PackageOpen className="h-7 w-7"/><p className="text-sm">Nenhum produto encontrado.</p></div>}
    {!loading&&<div className="mt-2 space-y-5">
      {grouped.map(group=><section key={group.id} id={"pos-category-"+group.id}>
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 pb-2"><h4 className="text-sm font-semibold text-slate-200">{group.name}</h4><span className="text-[11px] text-slate-500">{group.items.length} itens</span></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-4">
          {group.items.map(item=><button type="button" key={item.id} disabled={blocked||displayPrices.get(item.id)===null} onClick={()=>{if(!blocked&&displayPrices.get(item.id)!==null)onPick(item);}} className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0f131a] text-left transition hover:border-cyan-400/50 hover:bg-[#192430] focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-50">
            <div className="relative aspect-[5/4] w-full overflow-hidden bg-[#202633]">
              {item.image_url?<img src={item.image_url} loading="lazy" alt={item.name} className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"/>:<div className="flex h-full items-center justify-center"><PackageOpen className="h-7 w-7 text-slate-600"/></div>}
              {item.featured&&<span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-amber-400 px-2 py-1 text-[10px] font-bold text-amber-950"><Sparkles className="h-3 w-3"/>Destaque</span>}
              <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-cyan-400 text-[#052329] shadow-lg"><Plus className="h-4 w-4"/></span>
            </div>
            <div className="flex min-h-[68px] flex-1 flex-col gap-1 p-2.5"><p className="line-clamp-2 text-xs font-semibold leading-4 text-slate-100">{item.name}</p><p className="mt-auto text-[13px] font-bold text-cyan-300">{displayPrices.get(item.id)===null?"Indisponível":(Number(item.price)===0?"A partir de ":"")+money.format(displayPrices.get(item.id))}</p></div>
          </button>)}
        </div>
      </section>)}
    </div>}
  </section>;
}

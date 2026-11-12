import { useMemo, useState } from "react";
import { PauseCircle, Play, Clock3, Search, Layers, Package, ListPlus, RefreshCw } from "lucide-react";
import { field, isTimedPause } from "./catalogModel.mjs";

const isPaused = (kind,row)=>kind==="product"?row.available===false||isTimedPause(row):row.active===false||isTimedPause(row);
const desc = row=>isTimedPause(row)?"Pausado até "+new Date(row.paused_until).toLocaleString("pt-BR"):"Pausado até reativação";
export default function CatalogPauses({categories=[],products=[],groups=[],canEdit,onPause,onRefresh,busy}) {
  const [search,setSearch]=useState("");
  const [type,setType]=useState("all");
  const entries=useMemo(()=>{
    const all=[
      ...categories.map(row=>({key:"category:"+row.id,type:"category",name:row.name,label:"Grupo",row})),
      ...products.filter(p=>p.active!==false).map(row=>({key:"product:"+row.id,type:"product",name:row.name,label:"Item",row})),
      ...groups.map(row=>({key:"complement:"+row.id,type:"complement",name:row.name,label:"Lista de complementos",row})),
      ...groups.flatMap(group=>(group.options||[]).map(option=>({key:"option:"+group.id+":"+option.id,type:"option",name:option.name,label:group.name,row:option,group})))
    ];
    return all.filter(e=>(type==="all"||type==="paused"&&isPaused(e.type,e.row)||e.type===type)
      &&(!search||[e.name,e.label].join(" ").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))));
  },[categories,products,groups,type,search]);
  const paused=entries.filter(e=>isPaused(e.type,e.row)).length;
  const apply=(entry,action)=>onPause(entry.type,entry.group||entry.row,action,entry.type==="option"?entry.row.id:null);
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#151923] p-4">
      <div><h3 className="flex items-center gap-2 font-semibold text-white"><PauseCircle className="h-5 w-5 text-amber-300"/>Pausas e disponibilidade</h3><p className="mt-1 text-xs leading-5 text-slate-400">Pause grupos, itens, listas e adicionais por 1 hora, 3 horas ou até reativar. A pausa temporária termina automaticamente pelo horário.</p><p className="mt-2 text-xs text-amber-200">{paused} pausado(s) nos filtros atuais</p></div>
      <button onClick={onRefresh} className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs text-slate-300"><RefreshCw className="h-3.5 w-3.5"/>Atualizar</button>
    </div>
    <div className="grid gap-2 rounded-2xl border border-white/10 bg-[#151923] p-3 sm:grid-cols-[minmax(0,1fr)_200px]">
      <label className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input aria-label="Buscar pausa" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar grupo, item ou complemento" className={field+" pl-10"}/></label>
      <select aria-label="Filtrar tipo de pausa" value={type} onChange={e=>setType(e.target.value)} className={field}><option value="all">Todos</option><option value="paused">Somente pausados</option><option value="category">Grupos</option><option value="product">Itens</option><option value="complement">Listas</option><option value="option">Adicionais</option></select>
    </div>
    {entries.length===0?<p className="rounded-xl border border-white/10 bg-[#151923] p-7 text-center text-xs text-slate-400">Nenhum resultado para os filtros.</p>:<div className="space-y-2">
      {entries.map(entry=>{
        const disabled=isPaused(entry.type,entry.row);
        const Icon=entry.type==="category"?Layers:entry.type==="product"?Package:ListPlus;
        return <article key={entry.key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#151923] p-3">
          <div className={"rounded-xl p-2 "+(disabled?"bg-amber-400/10 text-amber-200":"bg-emerald-400/10 text-emerald-300")}><Icon className="h-4 w-4"/></div>
          <div className="min-w-[170px] flex-1"><p className="truncate text-sm font-semibold text-white">{entry.name}</p><p className="mt-0.5 text-[11px] text-slate-500">{entry.label}</p><p className={"mt-0.5 text-[11px] "+(disabled?"text-amber-200":"text-emerald-300")}>{disabled?desc(entry.row):"Disponível"}</p></div>
          <div className="flex flex-wrap gap-1.5">
            {disabled?<button type="button" disabled={!canEdit||busy} onClick={()=>apply(entry,"resume")} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 text-xs font-semibold text-emerald-200 disabled:opacity-40"><Play className="h-3.5 w-3.5"/>Reativar</button>:<>
              <button type="button" disabled={!canEdit||busy} onClick={()=>apply(entry,"1h")} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/10 px-3 text-xs text-slate-300 disabled:opacity-40"><Clock3 className="h-3.5 w-3.5"/>1h</button>
              <button type="button" disabled={!canEdit||busy} onClick={()=>apply(entry,"3h")} className="min-h-9 rounded-xl border border-white/10 px-3 text-xs text-slate-300 disabled:opacity-40">3h</button>
              <button type="button" disabled={!canEdit||busy} onClick={()=>apply(entry,"indefinite")} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 text-xs font-semibold text-amber-200 disabled:opacity-40"><PauseCircle className="h-3.5 w-3.5"/>Pausar</button>
            </>}
          </div>
        </article>;
      })}
    </div>}
    <p className="rounded-xl border border-white/10 bg-black/20 p-3 text-[11px] leading-5 text-slate-400">Pausas afetam novas vendas no cardápio online e no PDV. Elas não removem itens de pedidos já existentes. Grupos e listas pausadas deixam de oferecer novas escolhas; retome quando houver disponibilidade.</p>
  </section>;
}

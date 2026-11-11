import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Clock3, Star } from "lucide-react";

function readState(key) {
  try { const value = JSON.parse(window.localStorage.getItem(key) || "{}"); return { recent: Array.isArray(value.recent) ? value.recent : [], counts: value.counts || {}, favorites: Array.isArray(value.favorites) ? value.favorites : [] }; }
  catch { return { recent: [], counts: {}, favorites: [] }; }
}

export default function QuickNavSearch({ items, currentSection, onNavigate, userKey }) {
  const key = `next-delivery-nav:${userKey}`;
  const [state, setState] = useState(() => readState(key));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef(null);
  useEffect(() => { setState(readState(key)); }, [key]);
  useEffect(() => {
    if (!currentSection || !items.some(item => item.id === currentSection)) return;
    setState(prev => {
      const next = { ...prev, recent: [currentSection, ...prev.recent.filter(id => id !== currentSection)].slice(0, 7), counts: { ...prev.counts, [currentSection]: Math.min((prev.counts[currentSection] || 0) + 1, 99999) } };
      try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* unavailable storage */ }
      return next;
    });
  }, [currentSection, items, key]);
  useEffect(() => {
    if (!open) return;
    const outside = e => { if (!root.current?.contains(e.target)) setOpen(false); };
    const escape = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  const results = useMemo(() => {
    if (query.trim()) return items.filter(item => item.label.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
    const indexes = [...state.favorites, ...state.recent, ...[...items].sort((a,b) => (state.counts[b.id] || 0) - (state.counts[a.id] || 0)).map(item => item.id)];
    return [...new Set(indexes)].map(id => items.find(item => item.id === id)).filter(Boolean);
  }, [query, items, state]);
  const toggleFavorite = id => setState(prev => {
    const favorites = prev.favorites.includes(id) ? prev.favorites.filter(x => x !== id) : [...prev.favorites, id];
    const next = { ...prev, favorites };
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* unavailable storage */ }
    return next;
  });
  return <div className="relative" ref={root}>
    <div className={`flex items-center rounded-xl border border-white/10 bg-white/[0.035] ${open ? "w-[min(65vw,230px)]" : "w-[42px]"} sm:w-[185px] lg:w-[235px]`}>
      <Search className="ml-3 h-4 w-4 shrink-0 text-slate-400" />
      <input aria-label="Pesquisar páginas" value={query} onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setOpen(true); }} className={`w-full min-w-0 bg-transparent px-2 py-2.5 text-xs text-white outline-none placeholder:text-slate-500 ${open ? "" : "max-sm:sr-only"}`} placeholder="Pesquisar páginas" />
      {!open && <button type="button" className="absolute inset-0 sm:hidden" aria-label="Abrir busca rápida" onClick={() => setOpen(true)} />}
    </div>
    {open && <div className="absolute right-0 top-full z-50 mt-2 w-[min(88vw,320px)] rounded-2xl border border-white/15 bg-[#101015] p-2 shadow-2xl">
      <div className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{query ? "Resultados" : "Acessos rápidos e favoritos"}</div>
      <div className="max-h-72 overflow-y-auto">
        {results.length ? results.map(item => <div key={item.id} className="flex items-center gap-1 rounded-lg hover:bg-white/5">
          <button type="button" onClick={() => { onNavigate(item.id); setOpen(false); setQuery(""); }} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2.5 text-left text-sm text-slate-200"><item.icon className="h-4 w-4 shrink-0 text-cyan-300"/><span className="truncate">{item.label}</span>{state.recent.includes(item.id) && <Clock3 className="ml-auto h-3.5 w-3.5 text-slate-600" />}</button>
          <button type="button" aria-label={`${state.favorites.includes(item.id) ? "Remover favorito" : "Favoritar"} ${item.label}`} onClick={() => toggleFavorite(item.id)} className="rounded-lg p-2 text-slate-400 hover:text-amber-200"><Star className={`h-4 w-4 ${state.favorites.includes(item.id) ? "fill-amber-300 text-amber-300" : ""}`}/></button>
        </div>) : <p className="p-3 text-xs text-slate-500">Nenhuma página encontrada.</p>}
      </div>
      <p className="border-t border-white/10 px-2 pt-2 text-[10px] text-slate-500">Histórico desta conta neste dispositivo.</p>
    </div>}
  </div>;
}

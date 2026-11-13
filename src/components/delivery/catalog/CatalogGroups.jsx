import { useState } from "react";
import { Layers, Plus, Pencil, Package, ArrowRight, Clock3, GripVertical, X } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { field, isGroupVisible, isTimedPause } from "./catalogModel.mjs";

const initial=()=>({name:"",description:"",sort_order:0,active:true});
export default function CatalogGroups({organizationId,groups=[],products=[],canEdit,onPause,onOpenItems,onRefresh}) {
  const [draft,setDraft]=useState(null);
  const [saving,setSaving]=useState(false);
  const active=groups.filter(isGroupVisible).length;
  const save=async e=>{
    e.preventDefault();
    if(!canEdit||saving)return;
    const name=String(draft.name||"").trim();
    if(name.length<2||name.length>120){toast.error("O nome do grupo precisa ter de 2 a 120 caracteres.");return;}
    if(!Number.isFinite(Number(draft.sort_order))){toast.error("Ordem inválida.");return;}
    setSaving(true);
    try{
      const data={name,description:String(draft.description||"").trim().slice(0,400),sort_order:Math.round(Number(draft.sort_order||0)),active:draft.active!==false};
      const result=await base44.functions.invoke("manageMerchantCatalog",{
        organization_id:organizationId,kind:"category",action:"save",
        id:draft.id||"",expected_updated_date:draft.updated_date||"",data
      });
      if(result.data?.ok!==true)throw new Error(result.data?.error||"Não foi possível salvar o grupo.");
      toast.success(draft.id?"Grupo atualizado.":"Grupo criado.");
      setDraft(null);await onRefresh();
    }catch(e){toast.error(e?.message||"Não foi possível salvar o grupo.");}
    finally{setSaving(false);}
  };
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#151923] p-4">
      <div><h3 className="flex items-center gap-2 text-base font-bold text-white"><Layers className="h-5 w-5 text-cyan-300"/>Grupos do cardápio</h3><p className="mt-1 text-xs text-slate-400">Organize as seções do seu cardápio. Clique em um grupo para gerenciar seus itens.</p><p className="mt-2 text-xs text-emerald-300">{active} ativos de {groups.length} grupos</p></div>
      {canEdit&&<button onClick={()=>setDraft(initial())} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-[#08232b]"><Plus className="h-4 w-4"/>Novo grupo</button>}
    </div>
    {groups.length===0?<div className="rounded-2xl border border-dashed border-white/15 bg-[#151923] p-9 text-center"><Layers className="mx-auto h-8 w-8 text-slate-600"/><p className="mt-3 text-sm font-semibold text-slate-200">Comece criando seu primeiro grupo</p><p className="mt-1 text-xs text-slate-500">Exemplos: Hambúrgueres, Bebidas, Combos e Sobremesas.</p></div>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {groups.map((group,index)=>{
        const count=products.filter(p=>p.category_id===group.id&&p.active!==false).length;
        const available=isGroupVisible(group);
        return <div key={group.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#141820] shadow-sm">
          <div className="flex items-start justify-between gap-2 p-4">
            <div className="flex min-w-0 items-center gap-3"><div className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-xl "+(available?"bg-cyan-400/10 text-cyan-300":"bg-amber-400/10 text-amber-200")}><Layers className="h-5 w-5"/></div>
              <div className="min-w-0"><h4 className="truncate text-sm font-bold text-white">{group.name}</h4><p className="mt-0.5 text-xs text-slate-500">{count} item(ns) · ordem {group.sort_order||index+1}</p></div>
            </div>
            <span className={"rounded-lg px-2 py-1 text-[10px] font-bold "+(available?"bg-emerald-400/10 text-emerald-300":"bg-amber-400/10 text-amber-200")}>{available?"Ativo":isTimedPause(group)?"Pausa temporária":"Pausado"}</span>
          </div>
          {group.description&&<p className="px-4 pb-3 text-xs leading-5 text-slate-400">{group.description}</p>}
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-black/10 p-3">
            <button onClick={()=>onOpenItems(group.id)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 text-xs font-semibold text-cyan-200"><Package className="h-3.5 w-3.5"/>Itens <ArrowRight className="h-3.5 w-3.5"/></button>
            {canEdit&&<button onClick={()=>setDraft({...group})} className="flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-xs text-slate-300 hover:bg-white/5"><Pencil className="h-3.5 w-3.5"/>Editar</button>}
            {canEdit&&<button disabled={saving} onClick={()=>onPause("category",group,available?"indefinite":"resume")} className="min-h-9 rounded-xl border border-white/10 px-3 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40">{available?"Pausar":"Reativar"}</button>}
          </div>
        </div>;
      })}
    </div>}
    {draft&&<div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setDraft(null);}}>
      <div role="dialog" aria-modal="true" aria-label="Cadastrar grupo do cardápio" className="flex max-h-[95dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-white/15 bg-[#151923] shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 p-4"><h3 className="font-bold text-white">{draft.id?"Editar grupo":"Novo grupo"}</h3><button onClick={()=>setDraft(null)} aria-label="Fechar" className="p-1.5 text-slate-400"><X className="h-5 w-5"/></button></div>
        <form onSubmit={save} className="space-y-4 overflow-y-auto p-4">
          <label className="block text-xs text-slate-400">Nome do grupo *<input autoFocus required maxLength={120} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))} placeholder="Ex.: Lanches" className={field+" mt-1"}/></label>
          <label className="block text-xs text-slate-400">Descrição<textarea maxLength={400} rows={3} value={draft.description||""} onChange={e=>setDraft(d=>({...d,description:e.target.value}))} placeholder="Uma breve descrição para os clientes" className={field+" mt-1 resize-none"}/></label>
          <div className="grid grid-cols-2 gap-3"><label className="block text-xs text-slate-400"><GripVertical className="mr-1 inline h-3.5 w-3.5"/>Ordem<input type="number" value={draft.sort_order||0} onChange={e=>setDraft(d=>({...d,sort_order:e.target.value}))} className={field+" mt-1"}/></label>
          <label className="flex items-center gap-2 self-end rounded-xl border border-white/10 p-3 text-xs font-medium text-slate-200"><input type="checkbox" checked={draft.active!==false} onChange={e=>setDraft(d=>({...d,active:e.target.checked}))} className="accent-cyan-400"/>Grupo ativo</label></div>
          {draft.paused_until&&isTimedPause(draft)&&<p className="flex items-center gap-1 text-xs text-amber-300"><Clock3 className="h-3.5 w-3.5"/>O grupo possui pausa programada. Use a aba Pausas para reativar.</p>}
          <div className="flex gap-2 pt-2"><button disabled={saving||!canEdit} type="submit" className="min-h-11 flex-1 rounded-xl bg-cyan-300 px-4 text-sm font-bold text-slate-950 disabled:opacity-40">{saving?"Salvando...":"Salvar grupo"}</button><button type="button" onClick={()=>setDraft(null)} className="rounded-xl border border-white/10 px-4 text-sm text-slate-300">Cancelar</button></div>
        </form>
      </div>
    </div>}
  </section>;
}

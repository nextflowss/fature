import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Plus, Pencil, Package, Search, Star, X, Camera, Beaker, EyeOff, ArrowRight, ArchiveRestore } from "lucide-react";
import { currency, field, productState, recipeCapacity, normalizedRecipe } from "./catalogModel.mjs";

import {startingPrice} from "./catalogDisplayPrice.mjs";

const formFor = (product,selectedGroup="",isService=false)=>({
  item_kind:isService?"service":"product",service_duration_minutes:product?.service_duration_minutes||30,
  name:product?.name||"",description:product?.description||"",
  price:product?.price??"",cost:product?.cost??"",
  category_id:product?.category_id||selectedGroup,image_url:product?.image_url||"",
  active:product?.active!==false,available:product?.available!==false,
  featured:product?.featured===true,sort_order:product?.sort_order||0,
  stock_enabled:product?.stock_enabled===true,stock_quantity:Number(product?.stock_quantity||0),
  min_stock_alert:Number(product?.min_stock_alert||0),recipe_ingredients:product?.recipe_ingredients||[],
  id:product?.id||null,expected_updated_date:product?.updated_date||"",
});
export default function CatalogItems({organizationId,products=[],groups=[],ingredients=[],complements=[],selectedGroup,setSelectedGroup,canEdit,onChanged,onPause,onOpenComplements,onOpenStock,isService=false,standaloneCatalog=false}) {
  const [search,setSearch]=useState("");
  const [view,setView]=useState("all");
  const [draft,setDraft]=useState(null);
  const [saving,setSaving]=useState(false);
  const [uploading,setUploading]=useState(false);
  const categories=new Map(groups.map(g=>[g.id,g]));
  const shown=products.filter(p=>{
    if(isService?p.item_kind!=="service":p.item_kind==="service")return false;
    if(selectedGroup!=="all"&&p.category_id!==selectedGroup)return false;
    if(search&&!String(p.name||"").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))return false;
    const state=productState(p,categories.get(p.category_id));
    if(view==="active"&&state.label!=="Disponível")return false;
    if(view==="paused"&&!["Pausado","Grupo pausado","Sem estoque"].includes(state.label))return false;
    if(view==="archived"&&p.active!==false)return false;
    if(view!=="archived"&&p.active===false)return false;
    return true;
  });
  const submit=async e=>{
    e.preventDefault();
    if(!canEdit||saving)return;
    const name=String(draft.name||"").trim();
    const price=Number(draft.price),cost=Number(draft.cost||0);
    if(name.length<2||name.length>180||!Number.isFinite(price)||price<0||price>1e6){toast.error("Confira nome e preço do produto.");return;}
    if(!Number.isFinite(cost)||cost<0||cost>1e6){toast.error("Custo inválido.");return;}
    if(draft.category_id&&!categories.has(draft.category_id)){toast.error("Selecione um grupo válido.");return;}
    let recipe;
    try{
      recipe=normalizedRecipe(draft.recipe_ingredients);
      if(recipe.some(row=>!ingredients.some(x=>x.id===row.ingredient_id)))throw new Error("A ficha técnica contém uma matéria-prima não cadastrada.");
    }catch(err){toast.error(err.message);return;}
    const serviceMinutes=Number(draft.service_duration_minutes||30);
    if(isService&&(!Number.isInteger(serviceMinutes)||serviceMinutes<10||serviceMinutes>480)){toast.error("Informe uma duração de 10 a 480 minutos.");return;}
    const data={name,description:String(draft.description||"").trim().slice(0,2000),price,cost,
      item_kind:isService?"service":"product",service_duration_minutes:isService?serviceMinutes:30,
      category_id:draft.category_id||"",image_url:String(draft.image_url||""),
      active:draft.active!==false,available:draft.available!==false,featured:draft.featured===true,
      sort_order:Math.round(Number(draft.sort_order)||0),stock_enabled:!isService&&draft.stock_enabled===true,
      min_stock_alert:isService?0:Number(draft.min_stock_alert||0),recipe_ingredients:isService?[]:recipe};
    if(!Number.isFinite(data.min_stock_alert)||data.min_stock_alert<0){toast.error("Alerta de estoque inválido.");return;}
    if(!draft.id)data.stock_quantity=0; // Stock movements must go through auditable endpoint.
    setSaving(true);
    try{
      const result=await base44.functions.invoke("manageMerchantCatalog",{
        organization_id:organizationId,kind:"product",action:"save",
        id:draft.id||"",expected_updated_date:draft.expected_updated_date||"",data
      });
      if(result.data?.ok!==true)throw new Error(result.data?.error||"Não foi possível salvar o item.");
      toast.success("Item salvo no cardápio.");
      setDraft(null);await onChanged();
    }catch(err){toast.error(err?.message||"Não foi possível salvar o produto.");}
    finally{setSaving(false);}
  };
  const uploadImage=async file=>{
    if(!file)return;
    if(!file.type.startsWith("image/")||file.size>8*1024*1024){toast.error("Escolha uma imagem de até 8 MB.");return;}
    setUploading(true);
    try{
      const result=await base44.integrations.Core.UploadFile({file});
      const url=result?.file_url;
      if(!url)throw new Error("O arquivo não retornou um endereço de imagem.");
      setDraft(v=>({...v,image_url:url}));
      toast.success("Imagem enviada.");
    }catch(err){toast.error(err?.message||"Falha no upload.");}
    finally{setUploading(false);}
  };
  const toggleFeature=async product=>{
    if(!canEdit)return;
    try{const result=await base44.functions.invoke("manageMerchantCatalog",{
      organization_id:organizationId,kind:"product",action:"toggle",id:product.id,expected_updated_date:product.updated_date
    });if(result.data?.ok!==true)throw new Error(result.data?.error||"Não foi possível atualizar o destaque.");await onChanged();}
    catch(err){toast.error(err?.message||"Não foi possível atualizar o destaque.");}
  };
  const archive=async product=>{
    if(!canEdit)return;
    if(product.active!==false&&!window.confirm("Arquivar este item? Ele ficará indisponível em novos pedidos; pedidos antigos não serão alterados."))return;
    try{const result=await base44.functions.invoke("manageMerchantCatalog",{
      organization_id:organizationId,kind:"product",action:"archive",id:product.id,expected_updated_date:product.updated_date
    });if(result.data?.ok!==true)throw new Error(result.data?.error||"Falha ao alterar item.");await onChanged();toast.success(product.active===false?"Item reativado.":"Item arquivado.");}
    catch(err){toast.error(err?.message||"Não foi possível alterar o item.");}
  };
  const recipeRows=draft?recipeCapacity(draft.recipe_ingredients,ingredients):null;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#151923] p-4">
      <div><h3 className="flex items-center gap-2 font-bold text-white"><Package className="h-5 w-5 text-cyan-300"/>{isService?"Serviços disponíveis":"Itens do catálogo"}</h3><p className="mt-1 text-xs text-slate-400">{isService?"Cadastre duração, preço e descrição de cada serviço.":standaloneCatalog?"Cadastre grupos, preços e descrições. Imagens e estoque serão liberados em outra etapa.":"Cadastre preços, fotos, estoque e a ficha técnica de cada produto."}</p><p className="mt-2 text-xs text-slate-500">{shown.length} item(ns) nos filtros atuais</p></div>
      {canEdit&&<button onClick={()=>setDraft(formFor(null,selectedGroup==="all"?"":selectedGroup,isService))} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950"><Plus className="h-4 w-4"/>Novo item</button>}
    </div>
    <div className="grid gap-2 rounded-2xl border border-white/10 bg-[#151923] p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <label className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input aria-label="Buscar itens" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar item..." className={field+" pl-10"}/></label>
      <select aria-label="Filtrar grupo" value={selectedGroup} onChange={e=>setSelectedGroup(e.target.value)} className={field}><option value="all">Todos os grupos</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select>
      <select aria-label="Filtrar situação" value={view} onChange={e=>setView(e.target.value)} className={field}><option value="all">Em catálogo</option><option value="active">Disponíveis</option><option value="paused">Pausados</option><option value="archived">Arquivados</option></select>
    </div>
    {shown.length===0?<div className="rounded-2xl border border-dashed border-white/10 bg-[#151923] p-10 text-center"><Package className="mx-auto h-8 w-8 text-slate-600"/><p className="mt-2 text-sm text-slate-400">Nenhum item encontrado.</p></div>:<div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
      {shown.map(product=>{
        const state=productState(product,categories.get(product.category_id));
        const linked=complements.filter(g=>(g.product_ids||[]).includes(product.id));
        return <article key={product.id} className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#151923] p-3">
          <div className="flex gap-3">
            {product.image_url?<img loading="lazy" src={product.image_url} alt={product.name} className="h-24 w-24 shrink-0 rounded-xl object-cover"/>:<div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-[#232934]"><Package className="h-8 w-8 text-slate-600"/></div>}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2"><h4 className="line-clamp-2 text-sm font-bold text-white">{product.name}</h4><button aria-label={product.featured?"Remover destaque":"Destacar item"} title="Destaque" disabled={!canEdit} onClick={()=>toggleFeature(product)} className={"rounded-lg p-1 "+(product.featured?"text-amber-300":"text-slate-600 hover:text-amber-200")}><Star className={"h-4 w-4 "+(product.featured?"fill-current":"")}/></button></div>
              <p className="mt-1 truncate text-[11px] text-slate-500">{categories.get(product.category_id)?.name||"Sem grupo"}</p>
              <p className="mt-2 text-lg font-extrabold text-cyan-300">{startingPrice(product,complements)===null?"Indisponível":(Number(product.price)===0?"A partir de ":"")+currency.format(startingPrice(product,complements))}</p>
              <span className={"mt-1 inline-block rounded-md px-2 py-1 text-[10px] font-semibold "+(state.color==="emerald"?"bg-emerald-400/10 text-emerald-300":state.color==="rose"?"bg-rose-400/10 text-rose-300":"bg-amber-400/10 text-amber-200")}>{state.label}</span>
            </div>
          </div>
          {product.description&&<p className="mt-2 line-clamp-2 text-xs text-slate-400">{product.description}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span>{linked.length} lista(s) de complemento</span><span>{(product.recipe_ingredients||[]).length} ingrediente(s)</span>
            {product.stock_enabled&&<span>Estoque {Number(product.stock_quantity||0)} un.</span>}
          </div>
          <div className="mt-auto flex flex-wrap gap-2 border-t border-white/10 pt-3">
            {canEdit&&<button onClick={()=>setDraft(formFor(product,"",isService))} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs text-slate-200"><Pencil className="h-3.5 w-3.5"/>Editar</button>}
            {canEdit&&<button onClick={()=>onPause("product",product,state.label==="Pausado"?"resume":"indefinite")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-400/15 px-3 text-xs text-amber-200"><EyeOff className="h-3.5 w-3.5"/>{state.label==="Pausado"?"Reativar":"Pausar"}</button>}
            <button onClick={()=>onOpenComplements(product.id)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/10 px-2.5 text-xs text-slate-300">Complementos <ArrowRight className="h-3.5 w-3.5"/></button>
            {canEdit&&<button onClick={()=>archive(product)} className="ml-auto rounded-lg p-2 text-slate-500 hover:text-rose-300" title={product.active===false?"Reativar item arquivado":"Arquivar item"}><ArchiveRestore className="h-3.5 w-3.5"/></button>}
          </div>
        </article>;
      })}
    </div>}
    {draft&&<div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setDraft(null);}}>
      <div role="dialog" aria-modal="true" aria-label={draft.id?"Editar item":"Novo item"} className="flex max-h-[96dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-white/15 bg-[#151923] shadow-2xl sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 p-4"><h3 className="font-bold text-white">{draft.id?"Editar item":"Novo item"}</h3><button aria-label="Fechar" onClick={()=>setDraft(null)} className="p-2 text-slate-400"><X className="h-5 w-5"/></button></div>
        <form onSubmit={submit} className="space-y-4 overflow-y-auto p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-slate-400 sm:col-span-2">Nome *<input autoFocus required maxLength={180} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))} placeholder={isService?"Ex.: Corte masculino":"Ex.: Hambúrguer artesanal"} className={field+" mt-1"}/></label>
            <label className="block text-xs text-slate-400 sm:col-span-2">Descrição<textarea rows={2} maxLength={2000} value={draft.description} onChange={e=>setDraft(d=>({...d,description:e.target.value}))} placeholder="Ingredientes e descrição..." className={field+" mt-1 resize-none"}/></label>
            <label className="block text-xs text-slate-400">Preço-base (R$) *<input required type="number" step="0.01" min="0" value={draft.price} onChange={e=>setDraft(d=>({...d,price:e.target.value}))} className={field+" mt-1"}/></label>
            <label className="block text-xs text-slate-400">Custo por {isService?"atendimento":"unidade"} (R$)<input type="number" step="0.01" min="0" value={draft.cost} onChange={e=>setDraft(d=>({...d,cost:e.target.value}))} className={field+" mt-1"}/></label>
            {isService&&<label className="block text-xs text-slate-400">Duração estimada (minutos)<input required type="number" min="10" max="480" step="5" value={draft.service_duration_minutes} onChange={e=>setDraft(d=>({...d,service_duration_minutes:e.target.value}))} className={field+" mt-1"}/></label>}
            <label className="block text-xs text-slate-400">Grupo<select aria-label="Grupo" value={draft.category_id} onChange={e=>setDraft(d=>({...d,category_id:e.target.value}))} className={field+" mt-1"}><option value="">Sem grupo</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
            <label className="block text-xs text-slate-400">Ordem<input type="number" value={draft.sort_order} onChange={e=>setDraft(d=>({...d,sort_order:e.target.value}))} className={field+" mt-1"}/></label>
          </div>
          {!standaloneCatalog&&<section className="space-y-2 rounded-xl border border-white/10 bg-[#0d1119] p-3">
            <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Camera className="h-4 w-4 text-cyan-300"/>Imagem do item</h4>
            <div className="flex items-center gap-3">{draft.image_url?<img src={draft.image_url} alt="Prévia" className="h-16 w-16 rounded-lg object-cover"/>:<div className="flex h-16 w-16 items-center justify-center rounded-lg bg-white/5"><Package className="h-6 w-6 text-slate-600"/></div>}
              <label className="min-w-0 flex-1 text-xs text-slate-400">Escolher imagem (até 8 MB)<input type="file" accept="image/*" disabled={uploading} onChange={e=>uploadImage(e.target.files?.[0])} className="mt-1 block w-full text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:text-slate-200"/></label>
            </div>
            {uploading&&<p className="text-xs text-cyan-200">Enviando imagem...</p>}
            {draft.image_url&&<button type="button" onClick={()=>setDraft(d=>({...d,image_url:""}))} className="text-[11px] text-rose-200">Remover imagem</button>}
          </section>}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0d1119] p-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={draft.available} onChange={e=>setDraft(d=>({...d,available:e.target.checked}))} className="accent-cyan-400"/>Disponível</label>
            <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={draft.featured} onChange={e=>setDraft(d=>({...d,featured:e.target.checked}))} className="accent-cyan-400"/>Destaque</label>
            <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={draft.active} onChange={e=>setDraft(d=>({...d,active:e.target.checked}))} className="accent-cyan-400"/>Item ativo</label>
          </div>
          {!isService&&!standaloneCatalog&&<section className="space-y-3 rounded-xl border border-white/10 bg-[#0d1119] p-3">
            <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Package className="h-4 w-4 text-cyan-300"/>Estoque do produto</h4>
            <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={draft.stock_enabled} onChange={e=>setDraft(d=>({...d,stock_enabled:e.target.checked}))} className="accent-cyan-400"/>Controlar unidades prontas em estoque</label>
            {draft.stock_enabled&&<div className="grid grid-cols-2 gap-3"><label className="block text-xs text-slate-400">Saldo atual<input disabled value={draft.stock_quantity} className={field+" mt-1 opacity-65"}/></label><label className="block text-xs text-slate-400">Avisar com estoque igual ou abaixo de<input type="number" min="0" step="1" value={draft.min_stock_alert} onChange={e=>setDraft(d=>({...d,min_stock_alert:e.target.value}))} className={field+" mt-1"}/></label></div>}
            <p className="text-[11px] leading-5 text-slate-500">Entradas e saídas de estoque são feitas na aba Estoque, com registro no histórico. Não edite o saldo neste formulário.</p>
          </section>}
          {!isService&&!standaloneCatalog&&<section className="space-y-3 rounded-xl border border-white/10 bg-[#0d1119] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Beaker className="h-4 w-4 text-cyan-300"/>Ficha técnica — matéria-prima por 1 unidade</h4><button type="button" disabled={!ingredients.length} onClick={()=>setDraft(d=>({...d,recipe_ingredients:[...d.recipe_ingredients,{ingredient_id:"",quantity:1}]}))} className="text-xs font-semibold text-cyan-300 disabled:opacity-40">+ Ingrediente</button></div>
            {!ingredients.length&&<p className="text-xs text-amber-200">Cadastre matérias-primas na aba Matéria-prima para usar a ficha técnica.</p>}
            {(draft.recipe_ingredients||[]).map((row,index)=><div key={index} className="grid grid-cols-[minmax(0,1fr)_100px_28px] items-end gap-2">
              <label className="block min-w-0 text-[11px] text-slate-400">Ingrediente<select value={row.ingredient_id} onChange={e=>setDraft(d=>({...d,recipe_ingredients:d.recipe_ingredients.map((it,i)=>i===index?{...it,ingredient_id:e.target.value}:it)}))} className={field+" mt-1"}><option value="">Selecione...</option>{ingredients.filter(i=>i.active!==false||i.id===row.ingredient_id).map(ingredient=><option key={ingredient.id} value={ingredient.id}>{ingredient.name} ({ingredient.unit})</option>)}</select></label>
              <label className="block text-[11px] text-slate-400">Quantidade<input type="number" min="0.001" step="0.001" value={row.quantity} onChange={e=>setDraft(d=>({...d,recipe_ingredients:d.recipe_ingredients.map((it,i)=>i===index?{...it,quantity:e.target.value}:it)}))} className={field+" mt-1"}/></label>
              <button type="button" onClick={()=>setDraft(d=>({...d,recipe_ingredients:d.recipe_ingredients.filter((_,i)=>i!==index)}))} title="Remover ingrediente da ficha" className="mb-2 text-rose-300"><X className="h-4 w-4"/></button>
            </div>)}
            {recipeRows?.rows.length>0&&<div className="rounded-lg bg-cyan-400/5 p-3 text-[11px] text-slate-300"><p>Custo estimado de ingredientes por unidade: <strong className="text-cyan-200">{currency.format(recipeRows.cost)}</strong></p><p className="mt-1">Capacidade teórica pelo saldo atual: <strong className="text-white">{recipeRows.max_units??"—"} unidade(s)</strong></p><p className="mt-1 text-slate-500">A ficha técnica calcula consumo e custo; a baixa por venda ainda exige movimentação confirmada.</p></div>}
          </section>}
          <p className="text-[11px] text-slate-500">{isService?"O agendamento será solicitado pelo catálogo público e precisará de confirmação da empresa.":"Complementos são vinculados na aba Complementos e poderão ser reutilizados em vários itens."}</p>
          <div className="sticky bottom-0 flex gap-2 border-t border-white/10 bg-[#151923] pt-3"><button disabled={saving||uploading||!canEdit} type="submit" className="min-h-11 flex-1 rounded-xl bg-cyan-300 px-4 text-sm font-bold text-slate-950 disabled:opacity-40">{saving?"Salvando...":"Salvar item"}</button><button type="button" onClick={()=>setDraft(null)} className="rounded-xl border border-white/10 px-4 text-xs text-slate-300">Cancelar</button></div>
        </form>
      </div>
    </div>}
  </section>;
}

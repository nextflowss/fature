import { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardList, Package, Plus, Search, X, Pencil, RefreshCw, AlertTriangle } from "lucide-react";
import { asArray, currency, field, qty } from "./catalogModel.mjs";

const emptyIngredient=()=>({name:"",unit:"un",min_stock:0,cost_per_unit:0,active:true,notes:""});
export default function CatalogStock({organizationId,mode="products",products=[],ingredients=[],canEdit,onChanged,standaloneCatalog=false}) {
  const [search,setSearch]=useState("");
  const [editing,setEditing]=useState(null);
  const [adjusting,setAdjusting]=useState(null);
  const [busy,setBusy]=useState(false);
  const [direction,setDirection]=useState("entry");
  const [quantity,setQuantity]=useState("");
  const [reason,setReason]=useState("");
  const adjustmentId=useRef(null);
  const [movementView,setMovementView]=useState(false);
  const kind=mode==="ingredients"?"ingredient":"product";
  const raw=kind==="ingredient"?ingredients:products.filter(p=>p.stock_enabled===true&&p.active!==false);
  const shown=raw.filter(item=>!search||String(item.name||"").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const movements=useQuery({
    queryKey:["catalog-stock-movements",organizationId],enabled:!!organizationId&&movementView,
    queryFn:async()=>asArray(await base44.entities.StockMovement.filter({organization_id:organizationId},{sort:"-created_at",limit:100})),
    staleTime:10000,
  });
  const saveIngredient=async e=>{
    e.preventDefault();
    if(!canEdit||busy)return;
    const data={
      name:String(editing.name||"").trim(),unit:String(editing.unit||"un"),
      cost_per_unit:Number(editing.cost_per_unit||0),min_stock:Number(editing.min_stock||0),
      active:editing.active!==false,notes:String(editing.notes||"").trim().slice(0,500),
    };
    if(data.name.length<2||data.name.length>180||!["un","g","kg","ml","l"].includes(data.unit)||
      !Number.isFinite(data.cost_per_unit)||data.cost_per_unit<0||!Number.isFinite(data.min_stock)||data.min_stock<0){
      toast.error("Confira nome, unidade, custo e limite mínimo.");return;
    }
    setBusy(true);
    try{
      if(standaloneCatalog){
        const result=await base44.functions.invoke("manageIngredient",{organization_id:organizationId,id:editing.id||"",expected_updated_date:editing.updated_date||"",data});
        if(result.data?.ok!==true)throw new Error(result.data?.error||"Cadastro não confirmado.");
      }else if(editing.id){
        // Units cannot silently change when used in existing technical sheets.
        if(editing.unit!==ingredients.find(x=>x.id===editing.id)?.unit &&
          (Number(ingredients.find(x=>x.id===editing.id)?.stock_quantity||0)!==0||
           products.some(p=>(p.recipe_ingredients||[]).some(row=>row.ingredient_id===editing.id))))
          throw new Error("A unidade não pode mudar com saldo ou ficha técnica vinculada. Cadastre outro insumo para preservar as receitas.");
        await base44.entities.Ingredient.update(editing.id,data);
      }else await base44.entities.Ingredient.create({...data,organization_id:organizationId,stock_quantity:0});
      setEditing(null);await onChanged();toast.success("Matéria-prima salva.");
    }catch(err){toast.error(err?.message||"Falha ao salvar matéria-prima.");}
    finally{setBusy(false);}
  };
  const startAdjust=(item,op)=>{
    adjustmentId.current=crypto.randomUUID();
    setAdjusting(item);setDirection(op);setQuantity("");setReason("");
  };
  const apply=async e=>{
    e.preventDefault();
    if(!canEdit||!adjusting||busy)return;
    const parsed=Number(quantity);
    if(!Number.isFinite(parsed)||parsed<0||parsed>1e7||(direction!=="set"&&parsed===0)||
       Math.round(parsed*1000)!==parsed*1000){toast.error("Quantidade inválida. Use até três casas decimais.");return;}
    if(reason.trim().length<3){toast.error("Informe o motivo da movimentação.");return;}
    if(direction==="set"&&!window.confirm("Confirmar contagem física e ajustar o saldo?"))return;
    setBusy(true);
    try{
      const res=await base44.functions.invoke("manageCatalogStock",{
        organization_id:organizationId,item_kind:kind,item_id:adjusting.id,
        direction,quantity:parsed,reason:reason.trim(),expected_updated_date:adjusting.updated_date,
        request_id:adjustmentId.current,
      });
      if(!res.data?.ok)throw new Error(res.data?.error||"Ajuste não confirmado.");
      toast.success("Estoque atualizado: "+qty(res.data.balance)+" "+(adjusting.unit||"un"));
      setAdjusting(null);adjustmentId.current=null;
      await onChanged();await movements.refetch();
    }catch(err){toast.error(err?.response?.data?.error||err?.message||"Falha ao atualizar saldo. Confira antes de repetir.");}
    finally{setBusy(false);}
  };
  const lower=shown.filter(i=>Number(i.stock_quantity||0)<=Number(i.min_stock??i.min_stock_alert??0)).length;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/10 bg-[#151923] p-4">
      <div><h3 className="flex items-center gap-2 font-bold text-white"><Boxes className="h-5 w-5 text-cyan-300"/>{kind==="ingredient"?"Matéria-prima":"Estoque de produtos"}</h3><p className="mt-1 text-xs leading-5 text-slate-400">{kind==="ingredient"?"Cadastre insumos, acompanhe saldo, preço de custo e alertas. Vincule depois à ficha técnica de cada item.":"Controle de unidades prontas: entradas, saídas, contagem física e alertas de estoque baixo."}</p><p className="mt-2 text-xs text-slate-500">{shown.length} cadastro(s) · <span className={lower?"text-amber-300":"text-emerald-300"}>{lower} com estoque baixo/zerado</span></p></div>
      {canEdit&&kind==="ingredient"&&<button onClick={()=>setEditing(emptyIngredient())} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950"><Plus className="h-4 w-4"/>Nova matéria-prima</button>}
    </div>
    <div className="grid gap-2 rounded-2xl border border-white/10 bg-[#151923] p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input aria-label="Buscar estoque" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar pelo nome..." className={field+" pl-10"}/></label>
      <button onClick={()=>{setMovementView(v=>!v);}} className="flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-slate-300"><ClipboardList className="h-4 w-4"/>Histórico de movimentos</button>
    </div>
    {shown.length===0?<div className="rounded-2xl border border-dashed border-white/10 bg-[#151923] p-9 text-center"><Package className="mx-auto h-8 w-8 text-slate-600"/><p className="mt-3 text-sm font-semibold text-slate-300">{kind==="ingredient"?"Cadastre sua primeira matéria-prima":"Nenhum produto com controle de estoque ativo"}</p><p className="mt-1 text-xs text-slate-500">{kind==="ingredient"?"Ex.: pão, carne, queijo, embalagem, refrigerante":"Ative o controle no cadastro do item."}</p></div>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {shown.map(item=>{
        const stock=Number(item.stock_quantity||0),unit=item.unit||"un";
        const low=stock<=Number(item.min_stock??item.min_stock_alert??0);
        return <article key={item.id} className="rounded-2xl border border-white/10 bg-[#151923] p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h4 className="truncate text-sm font-bold text-white">{item.name}</h4><p className="mt-1 text-xs text-slate-500">{kind==="ingredient"?unit:"Produto final"}</p></div><span className={"rounded-lg px-2 py-1 text-[10px] font-bold "+(low?"bg-amber-400/10 text-amber-200":"bg-emerald-400/10 text-emerald-300")}>{low?"Estoque baixo":"Normal"}</span></div>
          <div className="mt-3 flex items-baseline gap-2"><strong className={low?"text-2xl font-extrabold text-amber-200":"text-2xl font-extrabold text-white"}>{qty(stock)}</strong><span className="text-xs text-slate-500">{unit}</span></div>
          <p className="mt-1 text-xs text-slate-500">Alerta mínimo: {Number(item.min_stock??item.min_stock_alert??0)} {unit}</p>
          {kind==="ingredient"&&<p className="mt-1 text-xs text-slate-500">Custo: {currency.format(Number(item.cost_per_unit||0))} por {unit}</p>}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
            {canEdit&&<button onClick={()=>startAdjust(item,"entry")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 text-xs font-semibold text-emerald-200"><ArrowDownToLine className="h-3.5 w-3.5"/>Entrada</button>}
            {canEdit&&<button onClick={()=>startAdjust(item,"exit")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-400/20 bg-amber-400/10 px-3 text-xs font-semibold text-amber-200"><ArrowUpFromLine className="h-3.5 w-3.5"/>Saída</button>}
            {canEdit&&<button onClick={()=>startAdjust(item,"set")} className="min-h-9 rounded-lg border border-white/10 px-3 text-xs text-slate-300">Contagem</button>}
            {canEdit&&kind==="ingredient"&&<button onClick={()=>setEditing({...item})} title="Editar cadastro" className="ml-auto rounded-lg p-2 text-slate-400 hover:text-cyan-300"><Pencil className="h-4 w-4"/></button>}
          </div>
        </article>;
      })}
    </div>}
    {movementView&&<div className="rounded-2xl border border-white/10 bg-[#151923] p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><h4 className="text-sm font-bold text-white">Últimas movimentações</h4><button onClick={()=>movements.refetch()} className="text-slate-400" title="Atualizar histórico"><RefreshCw className="h-4 w-4"/></button></div>
      {movements.isLoading&&<p className="text-xs text-slate-400">Carregando...</p>}
      {movements.isError&&<p role="alert" className="text-xs text-rose-300">Histórico indisponível. Atualize a página.</p>}
      {(movements.data||[]).filter(m=>m.item_kind===kind).length===0&&!movements.isLoading&&!movements.isError&&<p className="text-xs text-slate-500">Nenhuma movimentação registrada para esta área.</p>}
      <div className="max-h-80 divide-y divide-white/10 overflow-y-auto">{(movements.data||[]).filter(m=>m.item_kind===kind).map(row=><div key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-xs">
        <span className="min-w-[110px] font-semibold text-slate-200">{row.item_name}</span><span className={row.direction==="entry"?"text-emerald-300":row.direction==="exit"?"text-amber-300":"text-cyan-300"}>{row.direction==="entry"?"Entrada":row.direction==="exit"?"Saída":"Contagem"}: {qty(row.quantity)} </span><span className="text-slate-400">{qty(row.balance_before)} → {qty(row.balance_after)}</span><span className="text-slate-500">{row.reason}</span><span className="ml-auto text-[11px] text-slate-500">{row.status==="pending"?"Pendente de conferência":row.status==="rejected"?"Rejeitada":row.created_at?new Date(row.created_at).toLocaleString("pt-BR"):"—"}</span>
      </div>)}</div>
    </div>}
    <p className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/15 p-3 text-[11px] leading-5 text-slate-400"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"/>A baixa de matéria-prima é feita por movimentação registrada. O cálculo da ficha técnica ajuda no planejamento, mas não há baixa automática de insumos por pedido nesta etapa. O saldo de produtos também não é reservado automaticamente em vendas simultâneas.</p>
    {editing&&<div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setEditing(null);}}>
      <div role="dialog" aria-modal="true" aria-label="Cadastro de matéria-prima" className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/15 bg-[#151923] p-4 sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold text-white">{editing.id?"Editar matéria-prima":"Nova matéria-prima"}</h3><button onClick={()=>setEditing(null)} aria-label="Fechar" className="p-2 text-slate-400"><X className="h-4 w-4"/></button></div>
        <form onSubmit={saveIngredient} className="space-y-3">
          <label className="block text-xs text-slate-400">Nome *<input required maxLength={180} autoFocus value={editing.name} onChange={e=>setEditing(x=>({...x,name:e.target.value}))} placeholder="Ex.: Mussarela" className={field+" mt-1"}/></label>
          <div className="grid grid-cols-2 gap-2"><label className="block text-xs text-slate-400">Unidade<select aria-label="Unidade" value={editing.unit} onChange={e=>setEditing(x=>({...x,unit:e.target.value}))} className={field+" mt-1"}><option value="un">Unidade (un)</option><option value="g">Grama (g)</option><option value="kg">Quilo (kg)</option><option value="ml">Mililitro (ml)</option><option value="l">Litro (l)</option></select></label><label className="block text-xs text-slate-400">Custo por unidade (R$)<input type="number" min="0" step="0.001" value={editing.cost_per_unit} onChange={e=>setEditing(x=>({...x,cost_per_unit:e.target.value}))} className={field+" mt-1"}/></label></div>
          <label className="block text-xs text-slate-400">Estoque mínimo<input type="number" min="0" step="0.001" value={editing.min_stock} onChange={e=>setEditing(x=>({...x,min_stock:e.target.value}))} className={field+" mt-1"}/></label>
          <label className="block text-xs text-slate-400">Observações<textarea maxLength={500} rows={2} value={editing.notes||""} onChange={e=>setEditing(x=>({...x,notes:e.target.value}))} className={field+" mt-1"}/></label>
          <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={editing.active!==false} onChange={e=>setEditing(x=>({...x,active:e.target.checked}))} className="accent-cyan-400"/>Matéria-prima ativa</label>
          <button type="submit" disabled={!canEdit||busy} className="min-h-11 w-full rounded-xl bg-cyan-300 text-sm font-bold text-slate-950 disabled:opacity-40">{busy?"Salvando...":"Salvar matéria-prima"}</button>
        </form>
      </div>
    </div>}
    {adjusting&&<div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setAdjusting(null);}}>
      <div role="dialog" aria-modal="true" aria-label="Movimentação de estoque" className="w-full max-w-md rounded-t-2xl border border-white/15 bg-[#151923] p-4 sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold text-white">Movimentar estoque</h3><button onClick={()=>setAdjusting(null)} aria-label="Fechar" className="p-2 text-slate-400"><X className="h-4 w-4"/></button></div>
        <p className="mb-3 text-xs text-slate-400">{adjusting.name} · saldo atual: <strong className="text-white">{qty(adjusting.stock_quantity||0)} {adjusting.unit||"un"}</strong></p>
        <form onSubmit={apply} className="space-y-3">
          <label className="block text-xs text-slate-400">Tipo de movimentação<select value={direction} onChange={e=>setDirection(e.target.value)} className={field+" mt-1"}><option value="entry">Entrada / compra</option><option value="exit">Saída / consumo / perda</option><option value="set">Contagem física (saldo final)</option></select></label>
          <label className="block text-xs text-slate-400">{direction==="set"?"Novo saldo":"Quantidade"} *<input type="number" autoFocus required min={direction==="set"?"0":"0.001"} max="10000000" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="0" className={field+" mt-1"}/></label>
          <label className="block text-xs text-slate-400">Motivo *<input required maxLength={200} minLength={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder={direction==="entry"?"Ex.: Compra de fornecedor":direction==="exit"?"Ex.: Utilizado em produção":"Ex.: Contagem do depósito"} className={field+" mt-1"}/></label>
          <p className="text-[11px] text-slate-500">Movimentação registrada com conferência de saldo e histórico para auditoria.</p>
          <button disabled={!canEdit||busy} type="submit" className="min-h-11 w-full rounded-xl bg-cyan-300 text-sm font-bold text-slate-950 disabled:opacity-40">{busy?"Processando...":"Confirmar movimentação"}</button>
        </form>
      </div>
    </div>}
  </section>;
}

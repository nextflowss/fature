import {useMemo,useState} from "react";
import {ArrowRight,Check,Minus,Plus,X} from "lucide-react";
import {orderedComplementGroups,canCompleteGroup} from "@/components/delivery/catalog/complementSequence.mjs";
import {contrastText} from "@/components/delivery/store/storefrontDesignModel.mjs";

import {startingPrice,optionPriceLabel} from "@/components/delivery/catalog/catalogDisplayPrice.mjs";
const currency=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
export default function ProductCustomizer({product,groups,primaryColor,onClose,onAdd,initial=null,theme="light",allowNotes=true}){
  const dark=theme==="dark";
  const [selected,setSelected]=useState(()=>Object.fromEntries((initial?.selections||[]).map(g=>[g.group_id,[...(g.option_ids||[])]])));
  const [quantity,setQuantity]=useState(()=>Math.max(1,Math.min(30,Number(initial?.quantity||1))));
  const [notes,setNotes]=useState(()=>initial?.notes||"");
  const [step,setStep]=useState(0);
  const relevantGroups=useMemo(()=>orderedComplementGroups(groups,product.id),[groups,product.id]);
  const currentGroup=relevantGroups[step]||null;
  const atReview=step>=relevantGroups.length;
  const canAdvance=canCompleteGroup(currentGroup,currentGroup?selected[currentGroup.id]||[]:[]);
  const invalidIndex=relevantGroups.findIndex(g=>!canCompleteGroup(g,selected[g.id]||[]));
  const complete=invalidIndex<0;
  const optionsCost=relevantGroups.reduce((sum,group)=>
    sum+(group.options||[]).filter(o=>(selected[group.id]||[]).includes(o.id))
      .reduce((total,option)=>total+Number(option.price||0),0),0);
  const unitPrice=Math.round((Number(product.price||0)+optionsCost)*100)/100;
  const textColor=contrastText(primaryColor);
  const choose=(group,optionId)=>{
    const current=selected[group.id]||[];
    const max=Number(group.max_select??1);
    const next=current.includes(optionId)
      ?current.filter(id=>id!==optionId)
      :max===1?[optionId]:current.length<max?[...current,optionId]:current;
    setSelected(old=>({...old,[group.id]:next}));
  };
  const submit=()=>{
    if(!complete||product.available===false){
      if(invalidIndex>=0)setStep(invalidIndex);
      return;
    }
    const chosenGroups=relevantGroups.filter(g=>(selected[g.id]||[]).length>0);
    const selections=chosenGroups.map(g=>({group_id:g.id,option_ids:selected[g.id]}));
    const selectedComplements=chosenGroups.map(g=>({
      group_id:g.id,group_name:g.name,
      options:g.options.filter(o=>(selected[g.id]||[]).includes(o.id))
        .map(o=>({id:o.id,name:o.name,price:Number(o.price||0)})),
    }));
    const optionLabels=selectedComplements.flatMap(g=>g.options.map(o=>o.name));
    onAdd({
      id:crypto.randomUUID(),product_id:product.id,name:product.name,price:unitPrice,
      quantity,selections,selected_complements:selectedComplements,option_labels:optionLabels,
      notes:allowNotes?notes.trim().slice(0,300):"",
    });
    onClose();
  };
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div role="dialog" aria-modal="true" aria-label={"Personalizar "+product.name} className={"flex max-h-[93dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl "+(dark?"border-white/15 bg-[#151922] text-white":"border-transparent bg-white text-slate-900")}>
      <div className="relative shrink-0">
        {product.image_url?<img src={product.image_url} alt={product.name} className="h-32 w-full object-cover sm:h-40"/>:<div className={"h-8 "+(dark?"bg-[#202733]":"bg-slate-100")}/>}
        <button type="button" onClick={onClose} aria-label="Fechar" className={"absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full shadow "+(dark?"bg-[#202733] text-white":"bg-white text-slate-700")}><X className="h-4 w-4"/></button>
      </div>
      <div className="space-y-3 overflow-y-auto p-4 sm:p-5">
        <div>
          <h2 className={"text-lg font-extrabold "+(dark?"text-white":"text-slate-900")}>{product.name}</h2>
          {product.description&&<p className={"mt-1 text-sm leading-5 "+(dark?"text-slate-400":"text-slate-500")}>{product.description}</p>}
          <p className="mt-1.5 font-bold" style={{color:primaryColor}}>{Number(product.price)===0?"A partir de ":""}{startingPrice(product,groups)===null?"Indisponível":currency.format(startingPrice(product,groups))}</p>
        </div>
        {relevantGroups.length>0&&<div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className={"text-[11px] font-bold "+(dark?"text-slate-300":"text-slate-500")}>{atReview?"Resumo da escolha":"Complemento "+(step+1)+" de "+relevantGroups.length}</span>
            <span className={"text-[11px] "+(dark?"text-slate-400":"text-slate-500")}>Na ordem do cardápio</span>
          </div>
          <div className="flex gap-1" aria-label={"Etapa "+Math.min(step+1,relevantGroups.length+1)+" de "+(relevantGroups.length+1)}>
            {Array.from({length:relevantGroups.length+1},(_,i)=><div key={i} className={"h-1.5 flex-1 rounded-full "+(i<=step?"":"bg-slate-200 dark:bg-slate-700")} style={i<=step?{backgroundColor:primaryColor}:{}}/>)}
          </div>
        </div>}
        {!atReview&&currentGroup&&<section className={"overflow-hidden rounded-2xl border "+(dark?"border-white/10":"border-slate-200")} key={currentGroup.id}>
          <div className={"space-y-1 px-4 py-3 "+(dark?"bg-[#202633]":"bg-slate-50")}>
            <div className="flex items-start justify-between gap-3">
              <h3 className={"text-sm font-bold "+(dark?"text-white":"text-slate-900")}>{currentGroup.name}</h3>
              <span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-bold "+(Number(currentGroup.min_select||0)>0?"bg-amber-100 text-amber-800":"bg-slate-200 text-slate-700")}>{Number(currentGroup.min_select||0)>0?"Obrigatório":"Opcional"}</span>
            </div>
            {currentGroup.description&&<p className={"text-xs leading-5 "+(dark?"text-slate-400":"text-slate-500")}>{currentGroup.description}</p>}
            <p className={"text-[11px] "+(dark?"text-slate-400":"text-slate-500")}>Escolha de {currentGroup.min_select??0} a {currentGroup.max_select??1} · {(selected[currentGroup.id]||[]).length} selecionada(s)</p>
          </div>
          <div className={"max-h-64 divide-y overflow-y-auto "+(dark?"divide-white/10":"divide-slate-100")}>
            {currentGroup.options.length===0&&<p className="p-4 text-xs text-amber-600">Nenhuma opção disponível neste grupo. Informe o estabelecimento.</p>}
            {currentGroup.options.map(option=>{
              const checked=(selected[currentGroup.id]||[]).includes(option.id);
              const max=Number(currentGroup.max_select??1);
              const selectionFull=!checked&&(selected[currentGroup.id]||[]).length>=max&&max!==1;
              return <button type="button" key={option.id} aria-pressed={checked} disabled={selectionFull} onClick={()=>choose(currentGroup,option.id)} className={"flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-50 "+(dark?"hover:bg-white/5":"hover:bg-slate-50")}>
                <span className={"flex h-5 w-5 shrink-0 items-center justify-center border "+(max===1?"rounded-full ":"rounded-md ")+(checked?"border-emerald-500 bg-emerald-500 text-white":dark?"border-slate-500 bg-[#151922]":"border-slate-300 bg-white")}>{checked&&<Check className="h-3 w-3"/>}</span>
                <span className={"min-w-0 flex-1 text-sm font-medium "+(dark?"text-slate-200":"text-slate-700")}>{option.name}</span>
                <span className={"whitespace-nowrap text-xs font-bold "+(dark?"text-cyan-200":"text-slate-600")}>{optionPriceLabel(product,currentGroup,option,currency)}</span>
              </button>;
            })}
          </div>
        </section>}
        {atReview&&<div className="space-y-3">
          {relevantGroups.length>0&&<div className={"space-y-2 rounded-xl border p-3 "+(dark?"border-white/10 bg-[#1d2430]":"border-slate-200 bg-slate-50")}>
            <p className={"text-xs font-semibold "+(dark?"text-white":"text-slate-800")}>Suas escolhas</p>
            {relevantGroups.map(group=><div key={group.id} className="flex flex-wrap justify-between gap-1 text-xs">
              <span className={dark?"text-slate-300":"text-slate-600"}>{group.name}</span>
              <span className={dark?"font-semibold text-white":"font-semibold text-slate-800"}>{(group.options||[]).filter(o=>(selected[group.id]||[]).includes(o.id)).map(o=>o.name).join(", ")||"Sem adicionais"}</span>
            </div>)}
          </div>}
          {allowNotes&&<label className={"block text-xs font-semibold "+(dark?"text-slate-300":"text-slate-600")}>Observações (opcional)
            <textarea maxLength={300} value={notes} onChange={e=>setNotes(e.target.value)} rows={2} placeholder="Ex.: sem cebola" className={"mt-2 w-full resize-none rounded-xl border p-3 text-sm outline-none "+(dark?"border-white/15 bg-[#0b0f16] text-white placeholder:text-slate-600":"border-slate-200 text-slate-700")}/>
          </label>}
        </div>}
      </div>
      <div className={"shrink-0 space-y-3 border-t p-4 "+(dark?"border-white/10 bg-[#151922]":"border-slate-100 bg-white")}>
        {!atReview&&!canAdvance&&<p role="status" className={"text-center text-xs "+(dark?"text-amber-300":"text-amber-700")}>Selecione as opções obrigatórias para continuar.</p>}
        <div className="flex items-center gap-2">
          {step>0&&<button aria-label="Voltar para o complemento anterior" type="button" onClick={()=>setStep(s=>Math.max(0,s-1))} className={"min-h-11 rounded-xl border px-3 text-xs font-semibold "+(dark?"border-white/15 text-slate-200":"border-slate-200 text-slate-700")}>Voltar</button>}
          {atReview&&<div className={"flex shrink-0 items-center rounded-xl border "+(dark?"border-white/10":"border-slate-200")}>
            <button aria-label="Diminuir quantidade" type="button" onClick={()=>setQuantity(q=>Math.max(1,q-1))} className="p-2.5"><Minus className="h-4 w-4"/></button>
            <span className={"w-5 text-center text-sm font-bold "+(dark?"text-white":"text-slate-800")}>{quantity}</span>
            <button aria-label="Aumentar quantidade" type="button" onClick={()=>setQuantity(q=>Math.min(30,q+1))} className="p-2.5"><Plus className="h-4 w-4"/></button>
          </div>}
          {atReview?<button type="button" disabled={!complete||product.available===false} onClick={submit} style={{backgroundColor:primaryColor,color:textColor}} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-3 text-xs font-bold disabled:opacity-40"><span>Adicionar ao pedido</span><span>{currency.format(unitPrice*quantity)}</span></button>
            :<button type="button" disabled={!canAdvance} onClick={()=>setStep(s=>Math.min(relevantGroups.length,s+1))} style={{backgroundColor:primaryColor,color:textColor}} className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold disabled:opacity-40">{Number(currentGroup?.min_select||0)===0&&(selected[currentGroup?.id]||[]).length===0?"Continuar sem escolher":"Próximo"}<ArrowRight className="h-4 w-4"/></button>}
        </div>
      </div>
    </div>
  </div>;
}

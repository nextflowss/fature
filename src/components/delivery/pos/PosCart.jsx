import { useEffect, useState } from "react";
import { BadgeCheck, CheckCircle2, CreditCard, Minus, Plus, Receipt, ShoppingCart, Trash2, Pencil, Send, Wallet, Tag, AlertTriangle } from "lucide-react";
import { PAYMENT_METHODS, inputClass, money, cents } from "./posModel.mjs";

const smallBtn="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40";
export default function PosCart({
  draft, onChange, onQuantity, onRemove, onEdit, totals, onSave, onSend, onFinalize,
  onClear, saving, canOperate, permissions=/** @type {Record<string,boolean>} */ ({}), tableDirty, stockAlert, onReview, onValidateCoupon, couponBusy,
}) {
  const canAdjust=permissions.can_adjust_items===true;
  const canPay=permissions.can_change_payment===true;
  const canKitchen=permissions.can_operate_kitchen===true;
  const canCloseTable=permissions.can_close_table===true;
  const [showCoupon,setShowCoupon]=useState(false);
  const [couponInput,setCouponInput]=useState("");
  const [couponFeedback,setCouponFeedback]=useState("");
  const [confirmReceived,setConfirmReceived]=useState(false);
  useEffect(()=>{setCouponInput(draft.coupon_code||"");setCouponFeedback("");setConfirmReceived(false);},[draft.id]);
  useEffect(()=>{if(!draft.coupon_code)setCouponFeedback("");},[draft.coupon_code]);
  const isTable=draft.mode==="table";
  const isDelivery=draft.mode==="delivery";
  const items=draft.items;
  const count=items.reduce((sum,item)=>sum+Number(item.quantity||0),0);
  const total=totals.error?0:totals.total;
  const cash=Number.isFinite(cents(draft.cash_received)) ? cents(draft.cash_received)/100 : 0;
  const change=(patch)=>{onChange(patch);setConfirmReceived(false);};
  const setPay=method=>change({payment_method:method,payment_parts:method==="Múltiplas formas"?[{method:"PIX",amount:""},{method:"Dinheiro",amount:""}]:[]});
  const updatePart=(index,patch)=>change({payment_parts:draft.payment_parts.map((item,i)=>i===index?{...item,...patch}:item)});
  const splitTotal=draft.payment_parts.reduce((sum,p)=>sum+(Number.isFinite(cents(p.amount))?cents(p.amount):0),0)/100;
  useEffect(()=>setConfirmReceived(false),[draft.id,draft.items,totals.total,draft.payment_method,draft.coupon_code]);
  return <aside id="pos-cart" className="min-w-0 space-y-3 lg:sticky lg:top-20 lg:self-start">
    <div className="rounded-2xl border border-white/10 bg-[#151922] p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold text-white"><ShoppingCart className="h-4 w-4 text-cyan-300"/>Carrinho <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-slate-200">{count}</span></h3>
        {items.length>0&&!draft.savedTable&&<button onClick={onClear} className="text-xs font-medium text-slate-500 hover:text-rose-300">Limpar</button>}
      </div>
      {items.length===0?<p className="py-9 text-center text-xs text-slate-500">Nenhum item no carrinho. Selecione produtos do cardápio.</p>:<div className="mt-3 max-h-[320px] space-y-2 overflow-y-auto pr-1">
        {items.map((item,index)=> {
          const key=item.line_key||item.product_id+"_"+index;
          const sent=!isTable || !draft.savedTable ? false : !(draft.sentEditable?.[key] ?? true);
          return <div key={key} className="rounded-xl border border-white/10 bg-[#0d1119] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold leading-5 text-slate-100">{item.name}</p>
                {(item.selected_complements||[]).map((group,i)=><p key={i} className="mt-0.5 text-[11px] text-slate-400">{group.group_name}: {(group.options||[]).map(option=>option.name).join(", ")}</p>)}
                {item.notes&&<p className="text-[11px] italic text-slate-500">Obs.: {item.notes}</p>}
                {sent&&<p className="mt-1 text-[10px] text-amber-200">Já enviado à produção</p>}
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-emerald-300">{money.format(Number(item.unit_price||0)*Number(item.quantity||1))}</p>
                <button onClick={()=>onEdit(index)} aria-label={"Editar "+item.name} className="mt-1 inline-flex rounded-lg p-1.5 text-slate-400 hover:text-cyan-300"><Pencil className="h-3.5 w-3.5"/></button>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center rounded-lg border border-white/10">
                <button onClick={()=>onQuantity(index,-1)} disabled={sent} aria-label={"Diminuir "+item.name} className="p-1.5 text-slate-300 disabled:opacity-30"><Minus className="h-3.5 w-3.5"/></button>
                <span className="min-w-6 text-center text-xs font-bold text-white">{item.quantity}</span>
                <button onClick={()=>onQuantity(index,1)} aria-label={"Aumentar "+item.name} className="p-1.5 text-cyan-300"><Plus className="h-3.5 w-3.5"/></button>
              </div>
              <div className="flex items-center gap-2"><span className="text-[11px] text-slate-500">{money.format(item.unit_price||0)}/un.</span><button onClick={()=>onRemove(index)} disabled={sent} aria-label={"Remover "+item.name} className="rounded-lg p-1.5 text-slate-500 hover:text-rose-300 disabled:opacity-25"><Trash2 className="h-3.5 w-3.5"/></button></div>
            </div>
          </div>;
        })}
      </div>}
      {stockAlert&&<p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/10 p-2 text-xs text-amber-200"><AlertTriangle className="mr-1 inline h-3.5 w-3.5"/>Os produtos serão novamente validados ao salvar.</p>}
    </div>
    <div className="rounded-2xl border border-white/10 bg-[#151922] p-3 sm:p-4">
      <h3 className="mb-3 flex items-center gap-2 font-semibold text-white"><Wallet className="h-4 w-4 text-cyan-300"/>Pagamento</h3>
      <div className="grid grid-cols-2 gap-2">
        {PAYMENT_METHODS.map(option=><button key={option.id} type="button" onClick={()=>setPay(option.id)} aria-pressed={draft.payment_method===option.id} className={"min-h-10 rounded-xl border px-2 py-2 text-xs font-semibold "+(draft.payment_method===option.id?"border-cyan-400/40 bg-cyan-400/15 text-cyan-200":"border-white/10 bg-black/20 text-slate-400 hover:text-white")}>{option.label}</button>)}
      </div>
      <button type="button" aria-pressed={draft.payment_method==="Múltiplas formas"} onClick={()=>setPay("Múltiplas formas")} className={"mt-2 flex min-h-9 w-full items-center justify-center gap-1 rounded-xl border text-xs font-semibold "+(draft.payment_method==="Múltiplas formas"?"border-cyan-400/40 bg-cyan-400/15 text-cyan-200":"border-white/10 text-slate-400 hover:bg-white/5")}><CreditCard className="h-4 w-4"/>2+ formas de pagamento</button>
      {draft.payment_method==="Dinheiro"&&<div className="mt-3"><label className="block text-xs text-slate-400">Troco para quanto? (opcional)<input inputMode="decimal" placeholder="Ex.: 50,00" value={draft.cash_received} onChange={e=>change({cash_received:e.target.value})} className={inputClass+" mt-1"}/></label>{Number.isFinite(cents(draft.cash_received))&&draft.cash_received!==""&&cash>=total&&<p className="mt-1 text-xs font-semibold text-emerald-300">Troco: {money.format(cash-total)}</p>}</div>}
      {draft.payment_method==="Múltiplas formas"&&<div className="mt-3 space-y-2">
        {draft.payment_parts.map((part,index)=><div key={index} className="grid grid-cols-[1fr_110px] gap-2"><select aria-label={"Forma "+(index+1)} value={part.method} onChange={e=>updatePart(index,{method:e.target.value})} className={inputClass}>{PAYMENT_METHODS.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select><input inputMode="decimal" aria-label={"Valor da forma "+(index+1)} placeholder="R$ 0,00" value={part.amount} onChange={e=>updatePart(index,{amount:e.target.value})} className={inputClass}/></div>)}
        {draft.payment_parts.length<4&&<button type="button" onClick={()=>change({payment_parts:[...draft.payment_parts,{method:"PIX",amount:""}]})} className="text-xs font-medium text-cyan-300">+ Adicionar forma</button>}
        <p className="text-[11px] text-slate-400">Distribuído: {money.format(splitTotal)} de {money.format(total)}</p>
      </div>}
      <p className="mt-3 rounded-lg bg-black/25 px-3 py-2 text-[11px] leading-4 text-slate-500">Registro manual: o Next Delivery não confirma automaticamente pagamentos Pix ou de maquininha.</p>
    </div>
    <div className="rounded-2xl border border-white/10 bg-[#151922] p-3 sm:p-4">
      <button onClick={()=>setShowCoupon(v=>!v)} className="flex w-full items-center justify-between text-left text-sm font-semibold text-white"><span className="flex items-center gap-2"><Tag className="h-4 w-4 text-cyan-300"/>Cupom</span><span className="text-xs font-normal text-slate-500">{showCoupon?"Ocultar":"Expandir"}</span></button>
      {showCoupon&&<div className="mt-3 flex gap-2"><input placeholder="Código promocional" value={couponInput} onChange={e=>{setCouponInput(e.target.value.toUpperCase());setCouponFeedback("");onChange({coupon_code:"",coupon_discount:0});}} className={inputClass}/><button type="button" onClick={async()=>{try{const result=await onValidateCoupon(couponInput);if(result){setCouponFeedback("Cupom aplicado: - "+money.format(result.discount));}}catch(e){setCouponFeedback(e?.message||"Falha na validação.");}}} disabled={couponBusy||!couponInput.trim()||!items.length} className={smallBtn+" border-white/15 bg-white/5 text-slate-200"}>Validar</button></div>}
      {couponFeedback&&<p className="mt-2 text-xs text-amber-200">{couponFeedback}</p>}
      {draft.coupon_code&&<p className="mt-2 text-xs font-semibold text-emerald-300">Cupom {draft.coupon_code} válido: - {money.format(draft.coupon_discount||0)}</p>}
      <div className="mt-4 border-t border-white/10 pt-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[11px] font-semibold text-slate-400">Desconto (R$)<input disabled={!canAdjust} inputMode="decimal" value={draft.discount} onChange={e=>change({discount:e.target.value})} placeholder="0,00" className={inputClass+" mt-1"}/></label>
          <label className="block text-[11px] font-semibold text-slate-400">Acréscimo (R$)<input disabled={!canAdjust} inputMode="decimal" value={draft.extra_fee} onChange={e=>change({extra_fee:e.target.value})} placeholder="0,00" className={inputClass+" mt-1"}/></label>
        </div>
        <label className="mt-3 block text-[11px] font-semibold text-slate-400">Observações da venda<textarea maxLength={2000} rows={2} value={draft.notes} onChange={e=>change({notes:e.target.value})} placeholder="Recado para a produção ou atendimento..." className={inputClass+" mt-1 resize-none"}/></label>
        <div className="mt-3 space-y-1.5 text-xs text-slate-400">
          <div className="flex justify-between"><span>Subtotal</span><span>{money.format(totals.subtotal||0)}</span></div>
          {isDelivery&&<div className="flex justify-between"><span>Entrega</span><span>{money.format(totals.deliveryFee||0)}</span></div>}
          <div className="flex justify-between"><span>Desconto total</span><span>- {money.format(totals.discount||0)}</span></div>
          <div className="flex justify-between"><span>Acréscimo</span><span>{money.format(totals.extraFee||0)}</span></div>
          <div className="flex items-baseline justify-between border-t border-white/10 pt-3"><strong className="text-sm text-white">Total</strong><strong className="text-xl text-emerald-300">{totals.error?"Verificar valores":money.format(total)}</strong></div>
          {totals.error&&<p className="text-rose-300">{totals.error}</p>}
        </div>
      </div>
    </div>
    {items.length>0 && <div className="space-y-2 rounded-2xl border border-cyan-400/20 bg-[#131e27] p-3 sm:p-4">
      {isTable&&!draft.savedTable&&<p className="text-xs text-amber-200">Salve a comanda antes de fechar a conta.</p>}\n      {isTable&&tableDirty&&draft.savedTable&&<p className="text-xs text-amber-200">Há itens ou valores não salvos. Salve a comanda antes do fechamento.</p>}
      <label className="flex items-start gap-2 text-xs leading-5 text-slate-300"><input type="checkbox" checked={confirmReceived} onChange={e=>setConfirmReceived(e.target.checked)} className="mt-1 accent-emerald-400"/>Confirmo que recebi o pagamento nas formas selecionadas.</label>
      <button onClick={()=>onFinalize(confirmReceived)} disabled={saving||!canOperate||!canPay||(isTable&&!canCloseTable)||!items.length||Boolean(totals.error)||isTable&&(!draft.savedTable||tableDirty)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-3 text-sm font-extrabold text-emerald-950 shadow-lg shadow-emerald-950/10 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"><BadgeCheck className="h-4 w-4"/>{saving?"Processando...":isTable?"Fechar mesa e receber":"Finalizar venda"}</button>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onSave} disabled={saving||!canOperate} className={smallBtn+" border-cyan-400/25 bg-cyan-400/10 text-cyan-200"}><Receipt className="h-3.5 w-3.5"/>{isTable?"Salvar comanda":"Salvar pedido"}</button>
        <button onClick={onSend} disabled={saving||!canOperate||!canKitchen} className={smallBtn+" border-amber-400/25 bg-amber-400/10 text-amber-200"}><Send className="h-3.5 w-3.5"/>Enviar preparo</button>
      </div>
      <button onClick={onReview} className="flex w-full items-center justify-center gap-1 text-xs text-slate-500 hover:text-slate-300"><CheckCircle2 className="h-3 w-3"/>Conferir modalidade e cliente</button>
    </div>}
    {!canOperate&&<p className="rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs text-amber-200">Seu perfil não tem permissão para operar o PDV.</p>}
  </aside>;
}

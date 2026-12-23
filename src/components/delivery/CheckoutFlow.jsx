import { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, Check, Loader2, Phone, User, Truck, Store, MessageCircle, UtensilsCrossed, MapPin, CreditCard, Clock3 } from "lucide-react";

const money = new Intl.NumberFormat("pt-BR", { style:"currency",currency:"BRL" });
const input="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-cyan-400";
const digits=x=>String(x||"").replace(/\D/g,"");
const tableName=x=>String(x||"").trim().slice(0,60);
const allowedMethods=new Set(["PIX","Dinheiro","Cartão","Cartão de crédito","Cartão de débito"]);
const configuredPayments=store=>Array.isArray(store?.payment_methods)?store.payment_methods.filter(m=>allowedMethods.has(m)):[];

export function CheckoutFlow({store,cart,cartTotal,primaryColor,onBack,onSuccess,mode="online",defaultTable=""}) {
  const isTable=mode==="table";
  const [step,setStep]=useState(1);
  const [submitting,setSubmitting]=useState(false);
  const [error,setError]=useState("");
  const [confirmation,setConfirmation]=useState(null);
  const requestIdRef=useRef(crypto.randomUUID());
  const submitLock=useRef(false);
  const [form,setForm]=useState({
    customer_name:"",customer_phone:"",
    fulfillment_type:isTable?"table":store?.accept_delivery?"delivery":"pickup",
    table_label:tableName(defaultTable),
    address_street:"",address_number:"",address_district:"",delivery_zone_id:"",
    address_city:store?.address_city||"",address_postal_code:"",address_reference:"",
    payment_method:isTable?"Pagar na mesa / no caixa":configuredPayments(store)[0]||"",cash_change_for:"",
    notes:"",
  });
  const update=(field,value)=>{setForm(old=>({...old,[field]:value}));setError("");};
  const onlineAvailable=Boolean(isTable?store?.accept_dine_in:(store?.accept_delivery||store?.accept_pickup));
  const chosenAvailable=Boolean(form.fulfillment_type==="table"?store?.accept_dine_in:form.fulfillment_type==="delivery"?store?.accept_delivery:store?.accept_pickup);
  const methods=configuredPayments(store);
  const hasPayment=isTable||methods.includes(form.payment_method);
  const zones=Array.isArray(store?.delivery_zones)?store.delivery_zones:[];
  const zonesRequired=store?.delivery_zones_configured===true;
  const selectedZone=zones.find(zone=>zone.id===form.delivery_zone_id)||null;
  const hasPhone=digits(form.customer_phone).length;
  const validTable=/^[a-zA-ZÀ-ÿ0-9 -]{1,60}$/.test(tableName(form.table_label))&&/\d/.test(tableName(form.table_label));
  const canProceedStep1=isTable
    ?validTable&&(store?.require_table_phone===true?hasPhone>=10:(!hasPhone||hasPhone>=10))&&(!form.customer_name||form.customer_name.trim().length>=2)
    :form.customer_name.trim().length>=2&&hasPhone>=10&&chosenAvailable;
  const canProceedStep2=isTable||form.fulfillment_type==="pickup"||
    (Boolean(form.address_street.trim())&&Boolean(form.address_number.trim())&&Boolean(form.address_district.trim())&&(!zonesRequired||Boolean(selectedZone)));
  const fixedFeeKnown=store?.delivery_fee_default!==null&&store?.delivery_fee_default!==undefined&&store?.delivery_fee_default!=="";
  const deliveryFee=form.fulfillment_type==="delivery"
    ?zonesRequired?(selectedZone?Number(selectedZone.fee):null):(fixedFeeKnown?Number(store.delivery_fee_default):null):0;
  const grandTotal=deliveryFee===null?null:Math.round((Number(cartTotal)+deliveryFee)*100)/100;
  const cash=Number(String(form.cash_change_for||"").replace(",","."));
  const cashValid=form.payment_method!=="Dinheiro"||!form.cash_change_for||(Number.isFinite(cash)&&grandTotal!==null&&cash>=grandTotal);
  const submit=async()=>{
    if(submitLock.current||submitting)return;
    if(!onlineAvailable||!chosenAvailable){setError("Atendimento encerrado para este canal. Volte ao cardápio e atualize.");return;}
    if(!canProceedStep1||!canProceedStep2||!cashValid||!hasPayment||grandTotal===null||!Number.isFinite(grandTotal)){setError("Confirme os dados, o pagamento aceito e a taxa de entrega antes de concluir.");return;}
    submitLock.current=true;setSubmitting(true);setError("");
    try{
      const payload={
        slug:store.slug,
        customer_name:form.customer_name.trim(),
        customer_phone:form.customer_phone,
        fulfillment_type:form.fulfillment_type,
        table_label:isTable?tableName(form.table_label):"",
        address_street:isTable?"":form.address_street,
        address_number:isTable?"":form.address_number,
        address_district:isTable?"":form.address_district,
        delivery_zone_id:form.fulfillment_type==="delivery"?form.delivery_zone_id:"",
        address_city:isTable?"":form.address_city,
        address_postal_code:isTable?"":form.address_postal_code,
        address_reference:isTable?"":form.address_reference,
        items:cart.map(item=>({product_id:item.product_id||item.id,quantity:item.quantity,selections:item.selections||[],notes:item.notes||""})),
        client_request_id:requestIdRef.current,
        expected_total:grandTotal,
        payment_method:isTable?"Pagar na mesa / no caixa":form.payment_method,
        cash_change_for:!isTable&&form.payment_method==="Dinheiro"&&form.cash_change_for?cash:undefined,
        notes:store?.show_order_notes===false?"":form.notes,
      };
      const res=await base44.functions.invoke("createNativeOrder",payload);
      const data=res.data||res;
      if(data.ok!==true)throw new Error(data.error||"Pedido não confirmado.");
      setConfirmation(data);
      onSuccess?.();
    }catch(e){setError(e?.response?.data?.error||e?.message||"Não foi possível enviar. Confira os dados e tente novamente.");}
    finally{submitLock.current=false;setSubmitting(false);}
  };
  if(confirmation)return <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500"><Check className="h-8 w-8 text-white"/></div>
    <h2 className="text-xl font-bold text-slate-800">Pedido recebido!</h2>
    <p className="mt-2 text-sm text-slate-500">Pedido <strong className="text-slate-700">#{confirmation.order_number}</strong> registrado com sucesso.</p>
    {isTable?<p className="mt-2 text-sm font-semibold text-slate-700">Mesa {form.table_label} · solicitação enviada ao estabelecimento</p>:confirmation.estimated_delivery_time&&<p className="mt-2 text-sm text-slate-500">Tempo estimado: {confirmation.estimated_delivery_time}</p>}
    <div className="mt-5 w-full max-w-xs rounded-xl border border-slate-200 bg-slate-50 p-4 text-left">
      <div className="flex justify-between text-sm"><span className="text-slate-500">Total</span><strong className="text-slate-800">{money.format(confirmation.total)}</strong></div>
      {isTable&&<p className="mt-2 text-xs text-slate-500">Pagamento no fechamento da conta. Guarde o número do pedido.</p>}
    </div>
    {store?.show_whatsapp_after_order!==false&&store?.whatsapp_number&&<a href={"https://wa.me/55"+String(store.whatsapp_number).replace(/\D/g,"")+"?text="+encodeURIComponent("Olá! Fiz o pedido #"+confirmation.order_number+(isTable?" na mesa "+form.table_label:"")+".")} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white"><MessageCircle className="h-4 w-4"/>Contatar estabelecimento</a>}
    <button onClick={onBack} className="mt-5 text-sm font-bold text-cyan-700">Voltar ao cardápio</button>
  </div>;

  return <div>
    <div className="mb-5 flex items-center gap-2" aria-label={"Etapa "+step+" de 3"}>{[1,2,3].map(s=><div key={s} className={"h-1.5 flex-1 rounded-full "+(step>=s?"":"bg-slate-200")} style={step>=s?{backgroundColor:primaryColor}:{}} />)}</div>
    {error&&<div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {!onlineAvailable&&<div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Este canal está fechado. Você pode conferir o cardápio, mas não enviar novos pedidos por aqui.</div>}
    {step===1&&<div className="space-y-4">
      <h3 className="text-base font-bold text-slate-800">{isTable?"Identifique sua mesa":"Seus dados"}</h3>
      {isTable&&<div>
        <label className="text-xs font-semibold text-slate-500">Número da mesa / comanda *</label>
        <div className="relative"><UtensilsCrossed className="absolute left-3 top-4 h-4 w-4 text-slate-400"/><input autoFocus maxLength={60} value={form.table_label} onChange={e=>update("table_label",e.target.value)} placeholder="Ex.: 03 ou Mesa 03" className={input+" pl-10"}/></div>
        <p className="mt-1 text-xs text-slate-500">Confira o número indicado na sua mesa para o pedido chegar ao lugar certo.</p>
      </div>}
      <div><label className="text-xs font-semibold text-slate-500">Nome {isTable?"(opcional)":"completo *"}</label><div className="relative"><User className="absolute left-3 top-4 h-4 w-4 text-slate-400"/><input autoComplete="name" maxLength={180} value={form.customer_name} onChange={e=>update("customer_name",e.target.value)} placeholder="Digite seu nome" className={input+" pl-10"}/></div></div>
      <div><label className="text-xs font-semibold text-slate-500">Telefone / WhatsApp {isTable&&store?.require_table_phone!==true?"(opcional)":"*"}</label><div className="relative"><Phone className="absolute left-3 top-4 h-4 w-4 text-slate-400"/><input inputMode="tel" autoComplete="tel" maxLength={18} value={form.customer_phone} onChange={e=>update("customer_phone",e.target.value)} placeholder="(98) 99999-9999" className={input+" pl-10"}/></div></div>
      {!isTable&&<div><p className="mb-2 text-xs font-semibold text-slate-500">Como prefere receber?</p><div className="grid grid-cols-2 gap-2">
        {store?.accept_delivery&&<button onClick={()=>update("fulfillment_type","delivery")} className={"flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold "+(form.fulfillment_type==="delivery"?"border-transparent text-white":"border-slate-200 text-slate-600")} style={form.fulfillment_type==="delivery"?{backgroundColor:primaryColor}:{}}><Truck className="h-4 w-4"/>Entrega</button>}
        {store?.accept_pickup&&<button onClick={()=>update("fulfillment_type","pickup")} className={"flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold "+(form.fulfillment_type==="pickup"?"border-transparent text-white":"border-slate-200 text-slate-600")} style={form.fulfillment_type==="pickup"?{backgroundColor:primaryColor}:{}}><Store className="h-4 w-4"/>Retirada</button>}
      </div></div>}
      <button disabled={!canProceedStep1||!onlineAvailable} onClick={()=>setStep(2)} style={{backgroundColor:primaryColor}} className="min-h-11 w-full rounded-xl text-sm font-bold text-white disabled:opacity-40">Continuar</button>
    </div>}

    {step===2&&<div className="space-y-4">
      <h3 className="font-bold text-slate-800">{isTable?"Confira sua mesa":form.fulfillment_type==="delivery"?"Endereço e pagamento":"Retirada e pagamento"}</h3>
      {isTable?<div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900">
        <div className="flex items-center gap-2 font-bold"><UtensilsCrossed className="h-4 w-4"/>Mesa {form.table_label}</div><p className="mt-2 text-xs leading-5">Seu pedido será recebido no painel da loja. Você paga sua conta ao finalizar o atendimento. Nenhum pagamento é feito neste cardápio.</p>
      </div>:form.fulfillment_type==="delivery"?<div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600"><MapPin className="h-4 w-4"/>Informe o endereço completo</div>
        <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-2">
          <label className="text-xs text-slate-500">Rua / avenida *<input maxLength={250} value={form.address_street} onChange={e=>update("address_street",e.target.value)} placeholder="Sua rua" className={input}/></label>
          <label className="text-xs text-slate-500">Número *<input maxLength={50} value={form.address_number} onChange={e=>update("address_number",e.target.value)} placeholder="Nº ou S/N" className={input}/></label>
        </div>
        {zonesRequired?<label className="block text-xs text-slate-500">Bairro / condomínio atendido *<select value={form.delivery_zone_id} onChange={e=>{const zone=zones.find(z=>z.id===e.target.value);setForm(old=>({...old,delivery_zone_id:e.target.value,address_district:zone?.name||"",address_city:zone?.city||old.address_city}));setError("");}} className={input}><option value="">Selecione sua região</option>{zones.map(zone=><option key={zone.id} value={zone.id}>{zone.name} · {money.format(zone.fee)}</option>)}</select>{zones.length===0&&<span className="mt-1 block text-rose-600">Nenhuma região aceita entregas neste momento.</span>}</label>
          :<label className="block text-xs text-slate-500">Bairro / condomínio *<input maxLength={150} value={form.address_district} onChange={e=>update("address_district",e.target.value)} placeholder="Seu bairro" className={input}/></label>}
        {selectedZone&&<p className="rounded-lg bg-cyan-50 p-2 text-xs text-cyan-800">Taxa: {money.format(selectedZone.fee)} · previsão de até {selectedZone.estimated_minutes} minutos</p>}
        <div className="grid grid-cols-2 gap-2"><label className="block text-xs text-slate-500">Cidade<input maxLength={150} value={form.address_city} onChange={e=>update("address_city",e.target.value)} className={input}/></label><label className="block text-xs text-slate-500">CEP (opcional)<input maxLength={20} inputMode="numeric" value={form.address_postal_code} onChange={e=>update("address_postal_code",e.target.value)} placeholder="00000-000" className={input}/></label></div>
        <label className="block text-xs text-slate-500">Complemento / referência<input maxLength={250} value={form.address_reference} onChange={e=>update("address_reference",e.target.value)} placeholder="Apto, bloco ou ponto de referência" className={input}/></label>
      </div>:<div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <p className="font-bold text-slate-800">{store?.display_name}</p>
        <p className="mt-1">{[store?.address_street,store?.address_number,store?.address_district,store?.address_city].filter(Boolean).join(", ")}</p>
      </div>}
      {!isTable&&<div className="space-y-3">
        <label className="block text-xs font-semibold text-slate-500"><CreditCard className="mr-1 inline h-4 w-4"/>Forma de pagamento
          <select value={form.payment_method} onChange={e=>update("payment_method",e.target.value)} className={input}>
            {!methods.length&&<option value="">Formas de pagamento não configuradas</option>}
            {methods.map(method=><option key={method} value={method}>{method}</option>)}
          </select>
        </label>
        {form.payment_method==="Dinheiro"&&<label className="block text-xs text-slate-500">Precisa de troco para quanto? (opcional)<input inputMode="decimal" value={form.cash_change_for} onChange={e=>update("cash_change_for",e.target.value)} placeholder="Ex.: 50,00" className={input}/>{!cashValid&&<span className="mt-1 block text-rose-600">O valor para troco deve cobrir o total.</span>}</label>}
        {!methods.length&&<p role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">A empresa ainda precisa cadastrar as formas de pagamento para receber pedidos online.</p>}
        <p className="rounded-lg bg-slate-100 p-2 text-xs text-slate-500">A forma de pagamento será informada à loja. Este catálogo não cobra Pix nem cartão automaticamente.</p>
      </div>}
      {store?.show_order_notes!==false&&<label className="block text-xs text-slate-500">Observações para o pedido (opcional)<textarea rows={2} maxLength={2000} value={form.notes} onChange={e=>update("notes",e.target.value)} placeholder={isTable?"Ex.: servir sem talheres":"Ex.: portaria do edifício"} className={input+" resize-none"}/></label>}
      {grandTotal===null&&<p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">A taxa de entrega ainda não foi configurada. Escolha retirada ou aguarde a confirmação da empresa.</p>}
      <div className="flex gap-2"><button aria-label="Voltar" onClick={()=>setStep(1)} className="rounded-xl border border-slate-200 px-4 text-slate-700"><ArrowLeft className="h-4 w-4"/></button><button disabled={!canProceedStep2||!cashValid||!hasPayment||grandTotal===null} onClick={()=>setStep(3)} style={{backgroundColor:primaryColor}} className="min-h-11 flex-1 rounded-xl text-sm font-bold text-white disabled:opacity-40">Revisar pedido</button></div>
    </div>}

    {step===3&&<div className="space-y-4">
      <h3 className="font-bold text-slate-800">Revise antes de enviar</h3>
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">{cart.map(item=><div key={item.id} className="flex items-start justify-between gap-2 text-sm"><div className="min-w-0"><p className="font-medium text-slate-700">{item.quantity}× {item.name}</p>{(item.option_labels||[]).length>0&&<p className="text-xs text-slate-400">{item.option_labels.join(", ")}</p>}</div><strong className="whitespace-nowrap text-slate-800">{money.format(Number(item.price)*Number(item.quantity))}</strong></div>)}
        <div className="space-y-1 border-t border-slate-100 pt-3 text-sm"><div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span className="text-slate-700">{money.format(cartTotal)}</span></div>{deliveryFee>0&&<div className="flex justify-between"><span className="text-slate-500">Entrega</span><span className="text-slate-700">{money.format(deliveryFee)}</span></div>}<div className="flex justify-between pt-2"><strong className="text-slate-800">Total</strong><strong className="text-lg text-slate-800">{money.format(grandTotal)}</strong></div></div>
      </div>
      <div className="space-y-1 rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
        <p><strong>{isTable?"Mesa":"Cliente"}: </strong>{isTable?form.table_label:form.customer_name}</p>
        {isTable?<p>Pagamento na mesa ou no caixa, ao final do atendimento.</p>:<><p>Modalidade: {form.fulfillment_type==="delivery"?"Entrega":"Retirada"}</p>{form.fulfillment_type==="delivery"&&<p>Endereço: {[form.address_street,form.address_number,form.address_district].filter(Boolean).join(", ")}</p>}<p>Pagamento informado: {form.payment_method}</p></>}
      </div>
      <p className="flex items-center gap-1 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5"/>Após confirmar, o estabelecimento receberá o pedido no painel Pedidos.</p>
      <div className="flex gap-2"><button aria-label="Voltar" onClick={()=>setStep(2)} className="rounded-xl border border-slate-200 px-4 text-slate-700"><ArrowLeft className="h-4 w-4"/></button><button disabled={submitting||!onlineAvailable||!chosenAvailable} onClick={submit} style={{backgroundColor:primaryColor}} className="min-h-11 flex-1 rounded-xl text-sm font-bold text-white disabled:opacity-40">{submitting?<><Loader2 className="mr-2 inline h-4 w-4 animate-spin"/>Enviando...</>:isTable?"Enviar pedido da mesa":"Confirmar pedido — "+money.format(grandTotal)}</button></div>
    </div>}
  </div>;
}

import { OrderValidationError, toCents } from "../createNativeOrder/pricing.mjs";

const own = (value,max=200) => String(value ?? "").trim().slice(0,max);
const money = v => Math.round(v)/100;
export function readCustomer(customer, mode) {
  if (!customer || typeof customer !== "object" || Array.isArray(customer)) throw new OrderValidationError("Dados do cliente inválidos.");
  if (!["counter","delivery","pickup","table"].includes(mode)) throw new OrderValidationError("Modalidade inválida.");
  const phone=own(customer.phone,40).replace(/\D/g,"");
  const data={
    name:own(customer.name,180),phone, district:own(customer.district,150),street:own(customer.street,250),
    number:own(customer.number,50),reference:own(customer.reference,250),city:own(customer.city,140),
    postal_code:own(customer.postal_code,20),birthday:own(customer.birthday,12),
    email:own(customer.email,180),cpf:own(customer.cpf,20).replace(/\D/g,""),table_label:own(customer.table_label,60),
    scheduled_at:own(customer.scheduled_at,45),
  };
  if (mode==="delivery" || mode==="pickup") {
    if (phone.length<10||phone.length>13) throw new OrderValidationError("Informe telefone com DDD.");
    if (data.name.length<2) throw new OrderValidationError("Informe nome do cliente.");
  }
  if (mode==="delivery" && (!data.district||!data.street||!data.number)) throw new OrderValidationError("Informe bairro, rua e número.");
  if (mode==="table" && !data.table_label) throw new OrderValidationError("Informe a mesa/comanda.");
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw new OrderValidationError("E-mail inválido.");
  if (data.cpf && data.cpf.length!==11) throw new OrderValidationError("CPF inválido.");
  if (data.scheduled_at) {
    const scheduled=new Date(data.scheduled_at);
    if (!Number.isFinite(scheduled.getTime()) || scheduled.getTime()<Date.now()-30_000) throw new OrderValidationError("Agendamento deve ser futuro.");
    data.scheduled_at=scheduled.toISOString();
  }
  return data;
}

export function normalizePayments(method, parts, total, cashReceived, confirmed) {
  if (confirmed!==true) throw new OrderValidationError("Confirme o recebimento do pagamento antes de finalizar.");
  const totalCents=toCents(total,"Total");
  const valid=["Dinheiro","PIX","Cartão de crédito","Cartão de débito"];
  if (method==="Múltiplas formas") {
    if (!Array.isArray(parts) || parts.length<2 || parts.length>4) throw new OrderValidationError("Informe entre duas e quatro formas de pagamento.");
    let paidCents=0;
    const values=parts.map(row=>{
      if (!valid.includes(row.method)) throw new OrderValidationError("Forma de pagamento inválida.");
      const cents=toCents(row.amount,"Parcela");
      if (cents<=0) throw new OrderValidationError("O valor da parcela precisa ser positivo.");
      paidCents+=cents;
      return { method:row.method,amount:money(cents) };
    });
    if (paidCents!==totalCents) throw new OrderValidationError("A soma das formas de pagamento deve corresponder ao total.");
    return { payment_method:method,payment_parts:values,cash_received:0 };
  }
  if (!valid.includes(method)) throw new OrderValidationError("Forma de pagamento inválida.");
  const cash=method==="Dinheiro" && cashReceived!=="" && cashReceived!=null ? toCents(cashReceived,"Dinheiro recebido") : totalCents;
  if (cash<totalCents) throw new OrderValidationError("Dinheiro insuficiente.");
  return { payment_method:method,payment_parts:[{method,amount:money(totalCents)}],cash_received:method==="Dinheiro"?money(cash):0 };
}

export function readDiscount(subtotal, rawDiscount, deliveryFee = 0, extraFee = 0) {
  const sub=toCents(subtotal,"Subtotal");
  const disc=toCents(rawDiscount || 0,"Desconto");
  const fee=toCents(deliveryFee || 0,"Taxa de entrega");
  const extra=toCents(extraFee || 0,"Acréscimo");
  if (disc>sub) throw new OrderValidationError("Desconto não pode superar o subtotal.");
  return { subtotal:money(sub),discount:money(disc),delivery_fee:money(fee),extra_fee:money(extra),total:money(sub-disc+fee+extra) };
}

export function decorateLines(priced, requestedItems) {
  // line_key is derived by server; never trust browser-provided price/name/signature.
  return priced.map((item,index)=>{
    const source=requestedItems[index];
    const selections=(Array.isArray(source.selections)?source.selections:[]).map(g=>({group_id:String(g.group_id),option_ids:(g.option_ids||[]).map(String).sort()})).sort((a,b)=>a.group_id.localeCompare(b.group_id));
    const line_key=JSON.stringify([item.product_id,selections,item.notes||""]);
    return {...item,line_key};
  });
}

export function assertSentItemsPreserved(previousBatches, nextItems) {
  const sent=new Map();
  for (const batch of previousBatches||[]) for (const item of batch.items||[]) {
    const key=String(item.line_key||item.product_id);
    sent.set(key,(sent.get(key)||0)+Number(item.quantity||0));
  }
  const current=new Map();
  for (const item of nextItems) {
    const key=String(item.line_key||item.product_id);
    current.set(key,(current.get(key)||0)+Number(item.quantity||0));
  }
  for (const [key,count] of sent.entries()) {
    if ((current.get(key)||0)<count) throw new OrderValidationError("Existem itens já enviados à produção. Não reduza sua quantidade; ajuste a comanda com o gerente.");
  }
  return [...current.entries()].some(([key,count])=>count>(sent.get(key)||0));
}

// Correlate orders created through the public menu with the WhatsApp sender.
// Never use a customer name, loose substring, or a different organization's data.
const digits=value=>String(value||"").replace(/\D/g,"");
const validDate=value=>{const time=Date.parse(String(value||""));return Number.isFinite(time)?time:null;};
const tidy=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

export function canonicalBrazilianPhone(raw){
 let phone=digits(raw);
 if(phone.length===10||phone.length===11)phone="55"+phone;
 if(!phone.startsWith("55")||![12,13].includes(phone.length))return "";
 if(!/^55[1-9][0-9][0-9]{8,9}$/.test(phone))return "";
 if(phone.length===12)phone=phone.slice(0,4)+"9"+phone.slice(4);
 if(phone[4]!=="9")return "";
 return phone;
}
export function orderPhoneVariants(raw){
 const canonical=canonicalBrazilianPhone(raw);
 if(!canonical)return [];
 const noNinth=canonical.slice(0,4)+canonical.slice(5);
 return [...new Set([canonical,noNinth,canonical.slice(2),noNinth.slice(2)])];
}
export function matchesOrderPhone(raw,customerPhone){
 const phone=canonicalBrazilianPhone(raw);
 return Boolean(phone&&phone===canonicalBrazilianPhone(customerPhone));
}
export function orderTimestamp(order){
 return validDate(order?.confirmed_at)||validDate(order?.created_date);
}
export function storeDayStamp(timestamp,timezone="America/Fortaleza"){
 try{
  const fields=Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"})
   .formatToParts(new Date(timestamp));
  const obj=Object.fromEntries(fields.map(p=>[p.type,p.value]));
  return obj.year+"-"+obj.month+"-"+obj.day;
 }catch{return "";}
}
export function customerOrdersSince(records,phone,since,now=Date.now()){
 const min=validDate(since);
 if(min===null||!canonicalBrazilianPhone(phone))return [];
 return records.filter(order=>{
  const when=orderTimestamp(order);
  return matchesOrderPhone(phone,order.customer_phone)&&when!==null&&when>=min&&when<=now+30000;
 }).sort((a,b)=>orderTimestamp(b)-orderTimestamp(a));
}
export function customerOrdersToday(records,phone,now=Date.now(),timezone="America/Fortaleza"){
 const today=storeDayStamp(now,timezone);
 if(!today||!canonicalBrazilianPhone(phone))return [];
 return records.filter(order=>{
  const when=orderTimestamp(order);
  return matchesOrderPhone(phone,order.customer_phone)&&when!==null&&when<=now+30000&&storeDayStamp(when,timezone)===today;
 }).sort((a,b)=>orderTimestamp(b)-orderTimestamp(a));
}
export function isOrderStatusQuestion(message){
 const msg=tidy(message).replace(/[!?.,;:]+/g," ").replace(/\s+/g," ");
 if(isNewOrderRequest(msg)||/\b(quero|me manda|me envia|me mostra|pode enviar|abre|quero ver)\b.*\b(pedido|cardapio|link)\b/.test(msg))return false;
 if(/\b(quero|gostaria|preciso|pode|vamos)\b.*\b(adicionar|acrescentar|colocar|comprar|trocar|mudar)\b/.test(msg))return false;
 const statusWords=/\b(fiz|finalizei|conclui|recebido|registrado|confirmado|enviado|deu certo|status|onde|chegou|esta|ja tenho|ja existe)\b/;
 if(/\b(pedido pelo link|pedido no site)\b/.test(msg))return statusWords.test(msg);
 return /\b(meu pedido|pedido que fiz|pedido foi registrado|pedido foi feito|pedido deu certo|pedido chegou|pedido confirmado|ja fiz o pedido|fiz o pedido|fiz pedido|cade meu pedido|onde esta o pedido)\b/.test(msg)||
  /^((ja) )?(tem|consta) (algum )?pedido (meu|no meu numero|nesse numero)\b/.test(msg);
}
export function isNewOrderRequest(message){
 const msg=tidy(message);
 return /\b(quero|gostaria|vou|posso|preciso)\s+(fazer|montar|realizar|iniciar|pedir)\s+(um\s+)?(novo|outro|mais um)\s+pedido\b/.test(msg)||
  /^(novo pedido|outro pedido|mais um pedido|quero (um |mais um )?(novo|outro) pedido|quero pedir de novo|quero fazer outro pedido|fazer outro pedido|pedir novamente)\b/.test(msg);
}

export const STATUS_LABELS={
 received:"recebido pela loja, aguardando aceite",
 preparing:"aceito e em preparação",
 ready:"pronto",
 out_for_delivery:"saiu para entrega",
 completed:"concluído",
 cancelled:"cancelado"
};
export function safeOrderStatus(order){
 const status=String(order?.status||"");
 return Object.hasOwn(STATUS_LABELS,status)?STATUS_LABELS[status]:"registrado; situação a confirmar";
}
export async function lookupCustomerOrders(entity,{organizationId,phone,limit=100}={}){
 const keys=orderPhoneVariants(phone);
 if(!organizationId||keys.length===0)return {verified:false,reason:"PHONE_UNAVAILABLE",orders:[]};
 // Backend service role only, always constrained by organization and exact phone variants.
 const result=await entity.filter(
  {organization_id:organizationId,customer_phone:{$in:keys}},
  {sort:"-created_date",limit}
 );
 const orders=Array.isArray(result)?result:Array.isArray(result?.items)?result.items:null;
 if(!orders)throw Error("ORDERS_QUERY_INVALID");
 return {verified:orders.length<limit,reason:orders.length>=limit?"RESULT_LIMIT":"OK",orders};
}

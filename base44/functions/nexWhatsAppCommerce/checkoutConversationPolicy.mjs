// Verify checkout details already supplied in natural Portuguese speech.
// Only use a payment method actually configured for the current store.
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().trim().replace(/[!?.,;:]+/g," ").replace(/\s+/g," ").trim();
const maxName=85;
const rejectedNames=new Set(["oi","olá","ola","sim","nao","não","pix","dinheiro","cartao","cartão","quero","gostaria","ok","certo","isso","confirma","confirmar"]);
const tidyName=s=>{
 const t=String(s||"").trim().replace(/\s+/g," ").replace(/[,;:]+$/,"").slice(0,maxName);
 if(!/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' -]{1,84}$/.test(t))return "";
 const parts=t.split(/\s+/);
 if(parts.length>5||parts.some(w=>/\d/.test(w)))return "";
 return rejectedNames.has(norm(t))?"":t;
};
export function checkoutApproval(message){
 const t=norm(message);
 return /^(confirmar|confirma|confirmo|confirmado|pode confirmar|sim|sim confirma|sim pode confirmar|pode registrar|pode enviar|pode fazer o pedido|tudo certo|ta certo|esta certo|correto|isso|isso mesmo|pode seguir|fechado|fechou|ok|pode fechar|esta tudo certo)$/.test(t);
}
export function paymentFromText(message,allowed=[]){
 const t=norm(message),options=(Array.isArray(allowed)?allowed:[]).map(x=>String(x));
 if(/\b(nao (vou|quero|posso) pagar|sem pix|nao pelo pix|nao no pix)\b/.test(t))return "";
 let method="";
 if(/\bpix\b/.test(t))method="PIX";
 else if(/\b(dinheiro|especie)\b/.test(t))method="Dinheiro";
 else if(/\b(cartao de credito|credito)\b/.test(t))method=options.includes("Cartão de crédito")?"Cartão de crédito":"Cartão";
 else if(/\b(cartao de debito|debito)\b/.test(t))method=options.includes("Cartão de débito")?"Cartão de débito":"Cartão";
 else if(/\bcartao\b/.test(t)){
  const cards=options.filter(x=>x.startsWith("Cartão"));
  method=cards.length===1?cards[0]:"";
 }
 return options.includes(method)?method:"";
}
export function nameFromText(message){
 const text=String(message||"").trim().replace(/\s+/g," ").slice(0,240);
 const explicit=text.match(/\b(?:meu nome (?:é|e)|me chamo|me chama de|pode colocar|anota (?:o nome )?|sou o|sou a|sou)\s+([A-Za-zÀ-ÿ' -]{2,90}?)(?=\s*(?:[,;.]|(?:vou |irei |pra |para )?pagar\b|no pix\b|via pix\b|com pix\b|dinheiro\b|cart[aã]o\b|$))/i);
 if(explicit){const n=tidyName(explicit[1]);if(n)return n;}
 const prefix=text.match(/^([A-Za-zÀ-ÿ' -]{2,90}?)(?=\s*(?:;|,|vou pagar\b|pago\b|pagamento\b|no pix\b|via pix\b|com pix\b|pix\b|no cart[aã]o\b|em dinheiro\b|dinheiro\b|$))/i);
 return prefix?tidyName(prefix[1]):"";
}
export function hasPaymentIntent(text,stage){
 const t=norm(text);
 if(stage==="name"||stage==="payment")return Boolean(/\b(pix|dinheiro|cartao|credito|debito|especie)\b/.test(t));
 return /\b(vou pagar|pago no|pagar com|pagar no|pagamento vai ser|pagamento sera|pagamento e|via pix|no pix|no cartao|em dinheiro)\b/.test(t);
}
export function cleanSavedName(raw,allowed=[]){
 const name=String(raw||"").trim();
 if(!name)return {name:"",payment:""};
 const payment=paymentFromText(name,allowed);
 const cleaned=nameFromText(name);
 return cleaned?{name:cleaned,payment}:payment?{name:"",payment}:{name, payment:""};
}
// A street-and-number may arrive before the neighborhood in quick WhatsApp
// messages. Record it for later, but never guess a missing street or house no.
export function streetNumberFromText(message){
 const raw=String(message||"").trim().slice(0,240);
 const match=raw.match(/^((?:(?:rua|r\.?|avenida|av\.?|travessa|alameda|estrada|rodovia|quadra)\s+)[^,;]{1,130}),\s*(\d{1,7}[a-z]?)\s*$/i);
 if(!match)return null;
 const street=match[1].trim(),number=match[2].trim();
 return street.length>=4?{street,number}:null;
}

export function nextMissingDetail(draft,ctx,mode="test"){
 const cart=Array.isArray(draft?.cart)?draft.cart:[];
 if(!cart.length||draft?.pending||draft?.queued_products?.length)return "item";
 if(!draft.channel)return "channel";
 if(draft.channel==="delivery"){
  if(ctx?.store?.delivery_fee_mode==="zone"&&!draft.zone_id)return "zone";
  if(!draft.district)return "district";
  if(!draft.street||!draft.number)return "address";
 }
 if(!draft.name||draft.name.trim().length<2)return "name";
 if(!draft.payment)return "payment";
 if(draft.payment==="Dinheiro"&&draft.cash_change_answered!==true)return "change";
 return "ready";
}

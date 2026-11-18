// Verify checkout details already supplied in natural Portuguese speech.
// Only use a payment method actually configured for the current store.
import {extractVerifiedStreet} from "./checkoutFacts.mjs";
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().trim().replace(/[!?.,;:]+/g," ").replace(/\s+/g," ").trim();
const maxName=85;
const rejectedNames=new Set(["oi","olá","ola","sim","nao","não","pix","dinheiro","cartao","cartão","quero","gostaria","ok","certo","isso","confirma","confirmar","ja mandei","ja enviei","ja passei","ja falei","eu mandei","eu enviei","eu ja mandei","nao entendi","nao sei","meu pedido","qual valor","boa noite","bom dia","boa tarde","coxinha","coca zero","coca","rua","entrega","delivery","retirada"]);
export const isPlausibleName=value=>{
 const t=String(value||"").trim().replace(/\s+/g," ");
 const n=norm(t);
 if(!t||t.length>85||rejectedNames.has(n))return false;
 if(/^(?:ja |eu |nao |me |voce |quer|quero |qual |porque |pode |tem |tenho |foi |falei |mandei |obrigad|entendi |rua |av |avenida |travessa |bairro |centro |pedido |dinheiro |pix |cartao |confirm|troco |um |uma )/.test(n))return false;
 if(/\b(?:pagar|pagamento|receber|enviar|mandar|inclui|pedido|finalizar|entrega|retirada|dinheiro|pix|cartao|troco|rua|avenida|bairro)\b/.test(n))return false;
 const words=t.split(/\s+/);
 return words.length<=5&&/^[\p{L}][\p{L}'-]*(?: [\p{L}][\p{L}'-]*){0,4}$/u.test(t)&&t.length>=2;
};
const tidyName=s=>{
 const t=String(s||"").trim().replace(/\s+/g," ").replace(/[,;:]+$/,"").slice(0,maxName);
 if(!isPlausibleName(t))return "";
 const parts=t.split(/\s+/);
 if(parts.length>5||parts.some(w=>/\d/.test(w)))return "";
 return t;
};
export function checkoutApproval(message){
 const t=norm(message);
 return /^(confirmar|confirma|confirmo|confirmado|pode confirmar|sim|sim confirma|sim pode confirmar|pode registrar|pode enviar|pode fazer o pedido|tudo certo|ta certo|esta certo|correto|isso|isso mesmo|pode seguir|fechado|fechou|ok|pode fechar|esta tudo certo)$/.test(t);
}
// Fulfillment choice must be made by the customer in THIS order, never inferred
// from their previous delivery address, earlier purchases or the LLM intent.
export function explicitFulfillmentChoice(message){
 const raw=String(message||"");
 if(raw.length>130||/[?¿]/.test(raw))return "";
 const t=norm(raw);
 if(/\bnao\s+(?:quero|vou|prefiro|mude|mudar|troque|trocar|pode|preciso)\b/.test(t))return "";
 const destination=t.match(/\b(?:para|pra|pro)\s+(?:a\s+|o\s+)?(entrega|delivery|retirada|retirar|buscar|balcao)\s*$/);
 const standalone=t.match(/^(?:(?:eu\s+)?(?:quero|prefiro|escolho|vou|vai ser|sera|e|pode ser|opcao|fazer)\s+)*(entrega|delivery|retirada|retirar|buscar|balcao)(?:\s+(?:na loja|em casa|no balcao))?$/);
 const intent=destination?.[1]||standalone?.[1]||"";
 return /^(retirada|retirar|buscar|balcao)$/.test(intent)?"pickup":
  /^(entrega|delivery)$/.test(intent)?"delivery":"";
}
// Parse one explicit cash tender amount in a cash-change step. Never treat a
// random address/phone number or a sentence with multiple numbers as a tender.
export function cashTenderAmount(message){
 let t=String(message||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
 if(!t||t.length>90||/[?]/.test(t))return null;
 t=t.replace(/^(?:quero\s+)?(?:troco\s*)?(?:(?:pra|para|de|em|p\/)\s*)?/,"")
  .replace(/^r\$\s*/,"").replace(/\s*(?:reais|real)$/,"").trim();
 if(!/^\d{1,6}(?:\.\d{3})*(?:,\d{1,2})?$/.test(t)&&
  !/^\d{1,6}(?:\.\d{1,2})?$/.test(t))return null;
 const number=t.includes(",")?Number(t.replace(/\./g,"").replace(",",".")):
  /^\d+\.\d{3}$/.test(t)?Number(t.replace(/\./g,"")):Number(t);
 return Number.isFinite(number)&&number>0&&number<=100000?Math.round(number*100)/100:null;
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
 // Explicit self-identification takes precedence over a bare name.
 const explicit=text.match(/(?:^|\b)(?:meu nome (?:é|e)|me chamo|pode colocar (?:no nome de )?|anota (?:o nome )?|sou o|sou a|sou)\s+([\p{L}' -]{2,85}?)(?=\s*(?:[,;.]|(?:e\s+)?(?:vou|irei|quero)\s+pagar\b|no pix\b|via pix\b|em dinheiro\b|cart[aã]o\b|$))/iu);
 if(explicit){const n=tidyName(explicit[1]);if(n)return n;}
 const prefix=text.match(/^([\p{L}' -]{2,85}?)(?=\s*(?:;|,|(?:e\s+)?(?:vou|irei|quero)\s+pagar\b|pago\b|pagamento\b|no pix\b|via pix\b|com pix\b|pix\b|no cart[aã]o\b|em dinheiro\b|dinheiro\b|$))/iu);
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
 const address=extractVerifiedStreet(message);
 return address?{street:address.street,number:address.number,...(address.reference?{reference:address.reference}:{})}:null;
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
 if(!isPlausibleName(draft.name))return "name";
 if(!draft.payment)return "payment";
 if(draft.payment==="Dinheiro"&&draft.cash_change_answered!==true)return "change";
 return "ready";
}

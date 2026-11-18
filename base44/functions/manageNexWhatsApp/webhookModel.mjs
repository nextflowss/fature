// Per-instance UAZAPI webhook registration. Never use /globalwebhook.
export const CALLBACK_ORIGIN = "https://next-delivery.base44.app";
// Only for migrating this app\'s existing per-instance webhook; never register this origin as new.
export const LEGACY_CALLBACK_ORIGIN = "https://nextdeliverycontrol.base44.app";
export const CALLBACK_PATH = "/functions/nexWhatsAppCommerce";
export async function webhookKey(secret,conn,organization){
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=await crypto.subtle.sign("HMAC",key,encoder.encode("nextdelivery:nex:wa:v1:"+organization+":"+conn.id));
 return Array.from(new Uint8Array(signature)).map(n=>n.toString(16).padStart(2,"0")).join("");
}
export async function callbackFor(secret,conn,organization){
 if(!secret||secret.length<32||!conn?.id||!/^[a-zA-Z0-9_-]{2,120}$/.test(organization))throw new Error("CALLBACK_KEY_INVALID");
 const url=new URL(CALLBACK_PATH,CALLBACK_ORIGIN);
 url.searchParams.set("org",organization);
 url.searchParams.set("key",await webhookKey(secret,conn,organization));
 return url.toString();
}
// Match an old callback only by its exact HMAC-signed URL. A migration may
// UPDATE that same provider webhook ID, but may never touch other tenants
// or global webhook settings.
export async function legacyCallbackFor(secret,conn,organization){
 const current=await callbackFor(secret,conn,organization);
 const legacy=new URL(current);
 legacy.host=new URL(LEGACY_CALLBACK_ORIGIN).host;
 return legacy.toString();
}
export function webhookRows(input){
 if(Array.isArray(input))return input;
 if(Array.isArray(input?.webhooks))return input.webhooks;
 if(Array.isArray(input?.data))return input.data;
 if(input?.url&&typeof input.url==="string")return [input];
 if(input?.data?.url&&typeof input.data.url==="string")return [input.data];
 return [];
}
export function matchedWebhook(input,url){
 return webhookRows(input).find(item=>item?.url===url)||null;
}
export function verifiedWebhook(row){
 return Boolean(row&&row.enabled===true&&Array.isArray(row.events)&&row.events.includes("messages")&&
  row.addUrlEvents!==true&&row.addUrlTypesMessages!==true);
}
export function webhookConfiguration(url,existing=null){
 const subscribed=Array.isArray(existing?.events)?existing.events.filter(x=>typeof x==="string"):[];
 const excluded=Array.isArray(existing?.excludeMessages)?existing.excludeMessages.filter(x=>typeof x==="string"):[];
 return { ...(existing?.id?{action:"update",id:existing.id}:{action:"add"}),enabled:true,url,
  events:[...new Set([...subscribed,"messages","presence"])],
  excludeMessages:[...new Set([...excluded,"wasSentByApi","fromMeYes","isGroupYes"])],
  addUrlEvents:false,addUrlTypesMessages:false};
}
export function checkoutReady(store){
 if(!store)return {payments:false,delivery:false,ready:false};
 if(store.business_vertical==="services"){
  const serviceReady=store.service_booking_enabled===true;
  // Service requests never collect a payment or calculate delivery fees.
  return {payments:true,delivery:true,ready:serviceReady};
 }
 const normalized=(Array.isArray(store.payment_methods)?store.payment_methods:[]).map(x=>String(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase());
 const payments=normalized.some(v=>/pix|dinheiro|cartao|credito|debito/.test(v));
 const noDelivery=store.accept_delivery===false;
 const zoneConfigured=store.delivery_fee_mode==="zone"&&store.has_active_zones===true;
 const fixedConfigured=store.delivery_fee_mode!=="zone"&&Number.isFinite(Number(store.delivery_fee_default))&&
  store.delivery_fee_default!==null&&store.delivery_fee_default!==undefined&&store.delivery_fee_default!==""&&Number(store.delivery_fee_default)>=0;
 const delivery=noDelivery||zoneConfigured||fixedConfigured;
 return {payments,delivery,ready:payments&&delivery};
}

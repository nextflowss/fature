// Stable, tenant-scoped inbox rules. No WhatsApp calls or checkout in this file.
export const WHATSAPP_QUIET_MS=3200;
export const WHATSAPP_TYPING_HOLD_MS=2700;
export const WHATSAPP_MAX_HOLD_MS=9500;
export const WHATSAPP_MAX_BURST=15;
const millis=value=>Number.isFinite(Date.parse(String(value||"")))?Date.parse(String(value)) : 0;
export const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function orderInboundMessages(rows=[]){
 const unique=new Map();
 for(const row of Array.isArray(rows)?rows:[]){
  if(!row||!row.incoming_id||typeof row.body!=="string"||!row.body.trim())continue;
  const key=String(row.incoming_id);
  // Duplicated provider deliveries may create duplicate records under races.
  const existing=unique.get(key);
  if(!existing||millis(row.received_at)<millis(existing.received_at))unique.set(key,row);
 }
 return [...unique.values()].sort((a,b)=>
  Number(a.source_timestamp||0)-Number(b.source_timestamp||0)||
  millis(a.received_at)-millis(b.received_at)||
  String(a.incoming_id).localeCompare(String(b.incoming_id)));
}
export function recentTyping(typingRows=[],now=Date.now()){
 const active=(Array.isArray(typingRows)?typingRows:[]).filter(t=>t&&
  ["composing","paused"].includes(t.state)).sort((a,b)=>millis(b.last_event_at)-millis(a.last_event_at))[0];
 return Boolean(active?.state==="composing"&&now-millis(active.last_event_at)>=0&&
  now-millis(active.last_event_at)<WHATSAPP_TYPING_HOLD_MS);
}
export function requiredQuietWait(rows=[],typingRows=[],now=Date.now(),startedAt=now){
 const input=orderInboundMessages(rows);
 if(!input.length)return 0;
 const last=Math.max(...input.map(x=>millis(x.received_at)||now));
 const quiet=Math.max(0,WHATSAPP_QUIET_MS-(now-last));
 const active=recentTyping(typingRows,now);
 const typingWait=active?WHATSAPP_TYPING_HOLD_MS:0;
 const remaining=Math.max(0,WHATSAPP_MAX_HOLD_MS-(now-startedAt));
 return Math.ceil(Math.min(Math.max(quiet,typingWait),remaining));
}
export function shouldSuppressStaleReply(rows=[],processedIds=[]){
 const old=new Set(processedIds.map(String));
 return (Array.isArray(rows)?rows:[]).some(r=>r?.status==="pending"&&!old.has(String(r.incoming_id)));
}

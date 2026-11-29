// Operational inbox safety model. No database writes and no customer data in summaries.
// A stale processing lease must be flagged for human reconciliation, never replayed.
export const WHATSAPP_STALE_PROCESSING_MS=15*60*1000;
export const STALE_PROCESSING_CODE="STALE_PROCESSING_RECONCILIATION_REQUIRED";
export const INBOX_RECONCILIATION_REQUIRED="INBOX_RECONCILIATION_REQUIRED";
const dateMs=value=>{
 const parsed=Date.parse(String(value||""));
 return Number.isFinite(parsed)?parsed:0;
};
export function staleProcessingLease(row,now=Date.now()){
 const started=dateMs(row?.processing_started_at)||dateMs(row?.updated_date)||dateMs(row?.received_at);
 return row?.status==="processing"&&started>0&&now-started>=WHATSAPP_STALE_PROCESSING_MS;
}
export function classifyInboxError(value){
 const code=String(value||"").slice(0,150);
 if(/rate limit|entity_list|too many requests/i.test(code))return "RATE_LIMIT";
 if(/timeout|timed out/i.test(code))return "TIMEOUT";
 if(/session_version_conflict|concurrent|lease_lost/i.test(code))return "CONCURRENCY";
 if(/send|provider|network/i.test(code))return "DELIVERY_OR_NETWORK";
 return "OTHER";
}
const codeGroup=value=>{
 const text=String(value||"").slice(0,120);
 if(/rate limit|entity_list/i.test(text))return "RATE_LIMIT";
 if(/reconcil|lease_lost/i.test(text))return "RECONCILIATION_REQUIRED";
 if(/timeout|timed out/i.test(text))return "TIMEOUT";
 if(/send|provider|network/i.test(text))return "DELIVERY_OR_NETWORK";
 return "OTHER";
};
export function summarizeInboxHealth(entries=[],now=Date.now()){
 const counts={pending:0,processing:0,failed:0,stale_processing:0};
 const error_groups={};
 let oldestPending=null;
 for(const row of Array.isArray(entries)?entries:[]){
  if(!["pending","processing","failed"].includes(row?.status))continue;
  counts[row.status]++;
  if(staleProcessingLease(row,now))counts.stale_processing++;
  if(row.status==="failed"){
   const key=String(row.failure_class||"").slice(0,35)||codeGroup(row.last_error);
   error_groups[key]=(error_groups[key]||0)+1;
  }
  if(row.status==="pending"){
   const at=dateMs(row.received_at);
   if(at>0&&(oldestPending===null||at<oldestPending))oldestPending=at;
  }
 }
 return {counts,error_groups,
  oldest_pending_seconds:oldestPending===null?null:Math.floor(Math.max(0,now-oldestPending)/1000),
  sample_size:Array.isArray(entries)?entries.length:0};
}

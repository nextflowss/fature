// External inbox processor contract. This module is NOT connected to the
// HTTP gateway until an independently tested order engine and outbox exist.
export const INBOX_QUIET_MS=3200;
export const INBOX_MAX_BATCH=15;

export type QueueMessage={
 id:string;
 incomingId:string;
 text:string;
 sourceTimestamp:number;
 receivedAt:string;
};
export type BatchClaim={
 claimToken:string;
 organizationId:string;
 instanceId:string;
 contactKey:string;
 messages:QueueMessage[];
};
export type ClaimResult=
 |{kind:"none"}
 |{kind:"quarantined";reason:"BATCH_TOO_LARGE"}
 |{kind:"claimed";batch:BatchClaim};

export type CommittedResult={kind:"committed";receiptId:string};
export type ReviewResult={kind:"needs_review";reason:"ORDER_UNCONFIRMED"|"PROVIDER_UNCONFIRMED"|"MISSING_ENGINE"};
export type EngineResult=CommittedResult|ReviewResult;

export interface ExternalOrderEngine{
 process(batch:Readonly<BatchClaim>):Promise<EngineResult>;
}
export type Finalization="processed"|"uncertain";
export interface DurableInboxQueue{
 claimReady(quietMs:number,maxBatch:number):Promise<ClaimResult>;
 finalize(batch:BatchClaim,status:Finalization,reason:string):Promise<void>;
}
export type ProcessorResult=
 |{kind:"idle"}
 |{kind:"quarantined";reason:"BATCH_TOO_LARGE"}
 |{kind:"processed";count:number}
 |{kind:"review_required";reason:string;count:number};

// No retry on an ambiguous outcome. The queue's processing lease is never
// automatically reclaimed after a crash. Both behaviors protect checkout and
// WhatsApp from a double side effect.
export async function processNextBatch(queue:DurableInboxQueue,engine:ExternalOrderEngine):Promise<ProcessorResult>{
 const claimed=await queue.claimReady(INBOX_QUIET_MS,INBOX_MAX_BATCH);
 if(claimed.kind==="none")return {kind:"idle"};
 if(claimed.kind==="quarantined")return claimed;
 const batch=claimed.batch;
 if(!batch.claimToken||batch.messages.length===0||batch.messages.length>INBOX_MAX_BATCH)
  throw Error("INVALID_INBOX_CLAIM");
 let outcome:EngineResult;
 try{
  outcome=await engine.process(batch);
 }catch{
  await queue.finalize(batch,"uncertain","ENGINE_EXCEPTION");
  return {kind:"review_required",reason:"ENGINE_EXCEPTION",count:batch.messages.length};
 }
 if(outcome.kind==="committed"&&typeof outcome.receiptId==="string"&&
  /^[A-Za-z0-9_.:-]{8,120}$/.test(outcome.receiptId)){
  await queue.finalize(batch,"processed",outcome.receiptId);
  return {kind:"processed",count:batch.messages.length};
 }
 const reason=outcome.kind==="needs_review"?outcome.reason:"COMMIT_EVIDENCE_MISSING";
 await queue.finalize(batch,"uncertain",reason);
 return {kind:"review_required",reason,count:batch.messages.length};
}

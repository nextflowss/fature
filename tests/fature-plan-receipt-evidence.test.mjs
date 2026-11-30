import test from "node:test";
import assert from "node:assert/strict";
import {competence,confirmedAgent,agentAllowed,billingQuote,noticeEnabled} from "../base44/functions/manageFaturePlan/faturePlanPolicy.mjs";
const month=competence();
const paid={organization_id:"A",competence:month,state:"paid",amount_cents:18990,eligible_base_fee_cents:6990,payment_reference:"receipt-001",confirmed_at:"2026-11-29T10:00:00.000Z"};
const svcFor=row=>({Tenant:{filter:async()=>[{organization_id:"A",active:true}]},FatureAgentMonth:{filter:async()=>[row]}});
test("receipt reference must be a string matching the existing admin confirmation limits",()=>{
 for(const value of ["    ","\t\n  ","abc","x".repeat(121),12345,true,{},["receipt-001"],null,undefined])assert.equal(confirmedAgent({...paid,payment_reference:value},month),false,String(value));
 for(const value of ["ABCD","  receipt-001  ","x".repeat(120)])assert.equal(confirmedAgent({...paid,payment_reference:value},month),true);
});
test("confirmation date must be a real timezone-qualified timestamp",()=>{
 for(const value of ["not-a-date","2026-02-30T10:00:00Z","2026-13-01T10:00:00Z","2026-11-29T24:00:00Z","2026-11-29","2026-11-29T10:00:00","1",1,true,{},null,undefined])assert.equal(confirmedAgent({...paid,confirmed_at:value},month),false,String(value));
 for(const value of ["2026-11-29T10:00:00Z","2026-11-29T10:00:00.000Z","2026-11-29T07:00:00-03:00","2024-02-29T10:00:00.123456Z"])assert.equal(confirmedAgent({...paid,confirmed_at:value},month),true,value);
});
test("every consumer of agentAllowed fails closed on invalid receipt evidence",async()=>{
 assert.equal(await agentAllowed(svcFor(paid),"A"),true);
 assert.equal(await agentAllowed(svcFor({...paid,payment_reference:"    "}),"A"),false);
 assert.equal(await agentAllowed(svcFor({...paid,confirmed_at:"invalid"}),"A"),false);
 assert.equal(await agentAllowed(svcFor({...paid,organization_id:"B"}),"A"),false);
 assert.equal(await agentAllowed(svcFor({...paid,state:"revoked"}),"A"),false);
});
test("valid receipts preserve pricing, eligibility, revocation and free transactional notices",()=>{
 assert.equal(confirmedAgent(paid,month),true);
 assert.equal(confirmedAgent({...paid,state:"revoked"},month),false);
 assert.equal(confirmedAgent({...paid,eligible_base_fee_cents:0},month),false);
 assert.equal(confirmedAgent(paid,"1900-01"),false);
 assert.equal(billingQuote(200000,true).total_cents,0);
 assert.equal(billingQuote(200001,true).total_cents,25980);
 assert.equal(billingQuote(500000,true).total_cents,31980);
 assert.equal(noticeEnabled({status:"connected",status_notifications_enabled:true},"ready"),true);
});

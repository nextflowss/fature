import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {competence,baseFeeCents,billingQuote,confirmedAgent,agentAllowed,noticeEnabled} from "../base44/functions/nexWhatsAppCommerce/faturePlanPolicy.mjs";
const read=p=>fs.readFileSync(p,"utf8");
test("faixas em centavos sem lacunas ou teto",()=>{
 for(const [value,fee] of [[0,0],[200000,0],[200001,6990],[499999,6990],[500000,12990],[500001,12990],[100000000,12990]])assert.equal(baseFeeCents(value),fee);
 assert.equal(billingQuote(200000,true).total_cents,0);
 assert.equal(billingQuote(200001,true).total_cents,25980);
 assert.equal(billingQuote(500000,true).total_cents,31980);
 assert.throws(()=>baseFeeCents(-1));assert.throws(()=>baseFeeCents(NaN));
});
test("competência vira à meia-noite de Fortaleza",()=>{
 assert.equal(competence(new Date("2026-12-01T02:59:59Z")),"2026-11");
 assert.equal(competence(new Date("2026-12-01T03:00:00Z")),"2026-12");
});
test("solicitação, mês vencido e revogação nunca liberam agente",()=>{
 const month="2026-11",paid={competence:month,state:"paid",amount_cents:18990,eligible_base_fee_cents:6990,payment_reference:"payment-test",confirmed_at:"2026-11-29T10:00:00Z"};
 assert.equal(confirmedAgent(paid,month),true);
 for(const change of [{state:"requested"},{state:"revoked"},{amount_cents:0},{eligible_base_fee_cents:0},{payment_reference:""}])assert.equal(confirmedAgent({...paid,...change},month),false);
 assert.equal(confirmedAgent(paid,"2026-12"),false);
});
test("autorização por empresa, falha de leitura e registros duplicados falham fechados",async()=>{
 const month=competence(),paid={organization_id:"A",competence:month,state:"paid",amount_cents:18990,eligible_base_fee_cents:6990,payment_reference:"test",confirmed_at:new Date().toISOString()};
 const svc={Tenant:{filter:async()=>[{organization_id:"A",active:true}]},FatureAgentMonth:{filter:async()=>[paid]}};
 assert.equal(await agentAllowed(svc,"A"),true);
 assert.equal(await agentAllowed(svc,"B"),false);
 assert.equal(await agentAllowed({...svc,FatureAgentMonth:{filter:async()=>[paid,paid]}},"A"),false);
 assert.equal(await agentAllowed({...svc,FatureAgentMonth:{filter:async()=>{throw Error("offline");}}},"A"),false);
});
test("avisos gratuitos são independentes de agente e limitados a status transacionais",()=>{
 const conn={status:"connected",automation_mode:"off",status_notifications_enabled:true};
 for(const status of ["preparing","ready","out_for_delivery","cancelled"])assert.equal(noticeEnabled(conn,status),true);
 for(const status of ["received","registered","completed","follow_up","marketing"])assert.equal(noticeEnabled(conn,status),false);
 assert.equal(noticeEnabled({...conn,status_notifications_enabled:false},"ready"),false);
 assert.equal(noticeEnabled({...conn,status:"disconnected"},"ready"),false);
});
test("bloqueios no backend e cópias do contrato são consistentes",()=>{
 const root="base44/functions/",source=read(root+"nexWhatsAppCommerce/faturePlanPolicy.mjs");
 for(const dir of ["manageNexWhatsApp","manageNex","previewNex","manageFaturePlan"])assert.equal(read(root+dir+"/faturePlanPolicy.mjs"),source);
 for(const dir of ["manageNexWhatsApp","manageNex","previewNex","nexWhatsAppCommerce"])assert.match(read(root+dir+"/entry.ts"),/await agentAllowed\(/);
 const webhook=read(root+"nexWhatsAppCommerce/entry.ts");
 assert.match(webhook,/if\(!store\|\|!noticeEnabled\(conn,expected\)\)/);
 assert.match(webhook,/reason:"AGENT_PLAN_REQUIRED"/);
 assert.match(read(root+"manageFaturePlan/entry.ts"),/if\(!admin\)return fail/);
 assert.match(read(root+"manageFaturePlan/entry.ts"),/payment_confirmed!==true/);
 const schema=JSON.parse(read("base44/entities/FatureAgentMonth.jsonc"));
 for(const op of ["create","read","update","delete"])assert.equal(schema.rls[op].user_condition.role,"admin");
});

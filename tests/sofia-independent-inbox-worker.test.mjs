import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {webcrypto} from "node:crypto";
import {issueAsyncDispatch,verifyAsyncDispatch,ASYNC_DISPATCH_MODE,
 ASYNC_DISPATCH_MAX_AGE_MS} from "../base44/functions/nexWhatsAppCommerce/asyncInboxDispatch.mjs";
import {enqueueWhatsApp} from "../base44/functions/nexWhatsAppCommerce/whatsappInboxWorker.mjs";

const SECRET="test-only-workspace-secret-not-for-any-production-system";
const NOW=Date.parse("2026-11-19T12:30:00.000Z");
const DATA={organization_id:"store-A",contact_key:"5598999999999@s.whatsapp.net",
 incoming_id:"uaz-0001",dispatch_connection_id:"connection-A"};
const issue=(data=DATA,now=NOW)=>issueAsyncDispatch(SECRET,data,{cryptoApi:webcrypto,now});
const verify=(row,proof=row.dispatch_proof,conn="connection-A",now=NOW)=>
 verifyAsyncDispatch(SECRET,row,proof,conn,{cryptoApi:webcrypto,now});

test("capacidade HMAC temporaria autoriza apenas o evento exato e vinculacao de conexao",async()=>{
 const signed=await issue();
 assert.equal(signed.dispatch_mode,ASYNC_DISPATCH_MODE);
 assert.match(signed.dispatch_proof,/^[a-f0-9]{64}$/);
 assert.ok(signed.dispatch_nonce.length>=30);
 assert.equal(await verify(signed),true);
 assert.equal(await verify({...signed,organization_id:"store-B"}),false);
 assert.equal(await verify({...signed,contact_key:"5598111111111@s.whatsapp.net"}),false);
 assert.equal(await verify({...signed,incoming_id:"other-message"}),false);
 assert.equal(await verify({...signed,dispatch_connection_id:"connection-B"}),false);
 assert.equal(await verify(signed,signed.dispatch_proof,"connection-B"),false);
 assert.equal(await verify(signed,"0".repeat(64)),false);
 assert.equal(await verify(signed,signed.dispatch_proof.slice(0,40)),false);
 assert.equal(await verify(signed,signed.dispatch_proof,"connection-A",NOW+ASYNC_DISPATCH_MAX_AGE_MS+1),false);
});
test("recusa capacidade emitida no futuro distante ou sem campos obrigatorios",async()=>{
 const signed=await issue();
 assert.equal(await verify(signed,signed.dispatch_proof,"connection-A",NOW-31000),false);
 assert.equal(await verify({...signed,dispatch_nonce:""}),false);
 assert.equal(await verify({...signed,dispatch_mode:"direct"}),false);
 await assert.rejects(issue({...DATA,incoming_id:""}),/INBOX_DISPATCH_INVALID/);
 await assert.rejects(issueAsyncDispatch("short",DATA,{now:NOW,cryptoApi:webcrypto}),/INBOX_DISPATCH_CONFIG_INVALID/);
});
test("prova de mensagens com mesmo ID e escopo nunca e reutilizada",async()=>{
 const first=await issue();
 const second=await issue();
 assert.notEqual(first.dispatch_nonce,second.dispatch_nonce);
 assert.notEqual(first.dispatch_proof,second.dispatch_proof);
 assert.equal(await verify({...first,dispatch_proof:second.dispatch_proof},second.dispatch_proof),false);
});
test("enqueue guarda prova apenas para mensagens assincronas e retorna duplicata sem recriar",async()=>{
 let count=0;const records=[];
 const svc={NexWhatsAppInbox:{
  filter:async query=>records.filter(row=>row.organization_id===query.organization_id&&
   row.contact_key===query.contact_key&&row.incoming_id===query.incoming_id),
  create:async data=>{count++;const row={id:"inbox-"+count,...data};
   records.push(row);return row;}
 }};
 const signed=await issue();
 const args={...DATA,body:"retirada",contact_phone:"5598999999999",
  source_timestamp:NOW,...signed};
 const one=await enqueueWhatsApp(svc,args);
 assert.equal(one.duplicate,false);
 assert.equal(one.record.dispatch_mode,ASYNC_DISPATCH_MODE);
 assert.equal(one.record.dispatch_proof,signed.dispatch_proof);
 assert.equal(one.record.dispatch_connection_id,"connection-A");
 const two=await enqueueWhatsApp(svc,args);
 assert.equal(two.duplicate,true);assert.equal(two.record.id,one.record.id);
 assert.equal(count,1);
 const direct=await enqueueWhatsApp(svc,{...DATA,incoming_id:"uaz-0002",body:"pix"});
 assert.equal(direct.duplicate,false);
 assert.equal(direct.record.dispatch_mode,undefined);
 assert.equal(direct.record.dispatch_proof,undefined);
 assert.equal(count,2);
});
test("nova habilitacao esta desligada por padrao em toda conexao e continua restrita a teste",()=>{
 const schema=JSON.parse(fs.readFileSync("base44/entities/NexWhatsAppConnection.jsonc","utf8"));
 assert.equal(schema.properties.async_dispatch_enabled.default,false);
 const inbox=JSON.parse(fs.readFileSync("base44/entities/NexWhatsAppInbox.jsonc","utf8"));
 for(const key of ["dispatch_mode","dispatch_proof","dispatch_nonce","dispatch_connection_id","dispatch_issued_at"])
  assert.ok(inbox.properties[key],key);
 const source=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 assert.match(source,/conn\.async_dispatch_enabled===true&&conn\.automation_mode==="test"/);
 assert.match(source,/if\(asyncTest\)\{/);
 assert.match(source,/processing:validQueued\?/);
 assert.match(source,/"awaiting_workflow"/);
 assert.match(source,/const outcome=await processWhatsAppInbox\(svc,b44,org,contact,conn,cfg,queued.record\)/);
});
test("worker somente executa apos verificacao de organizacao, status, conexao, teste e HMAC",()=>{
 const source=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const func=source.split("async function handleAsyncInboxDrain(body,b44){")[1]?.split("async function handleInboxDrain")[0];
 assert.ok(func);
 for(const fragment of [
  "svc.NexWhatsAppInbox.get(inboxId)","source.organization_id!==org",
  'source.dispatch_mode!==ASYNC_DISPATCH_MODE','source.status!=="pending"',
  'conn.automation_mode!=="test"','conn.async_dispatch_enabled!==true',
  'conn.debounce_enabled===false','matchesTestPhone(source.contact_phone,conn.test_phone)',
  'verifyAsyncDispatch(cfg.encryptionKey,source,proof,conn.id)'
 ])assert.ok(func.includes(fragment),fragment);
 assert.match(func,/processWhatsAppInbox/);
 assert.doesNotMatch(func,/createNativeOrder|providerJson|runTurn\(/);
 assert.match(source,/body.action==="process_inbox_async"/);
});
test("workflow aguarda 4 segundos e usa evento CREATE com modo teste assinado",()=>{
 const workflow=JSON.parse(fs.readFileSync(
  "base44/workflows/Sofia - Processar inbox WhatsApp (teste assincrono).jsonc","utf8"
 ));
 assert.equal(workflow.trigger.config.entity_name,"NexWhatsAppInbox");
 assert.deepEqual(workflow.trigger.config.events,["create"]);
 assert.match(workflow.trigger.condition,/dispatch_mode == \\"workflow_test\\"|dispatch_mode == "workflow_test"/);
 assert.equal(workflow.definition.do[0].wait_for_quiet.wait,"PT4S");
 const invoke=workflow.definition.do[1].drain_signed_inbox;
 assert.equal(invoke.with.function_name,"nexWhatsAppCommerce");
 assert.equal(invoke.with.args.action,"process_inbox_async");
 assert.equal(invoke.with.args.inbox_id,"${ .trigger.entity_id }");
 assert.equal(invoke.with.args.dispatch_proof,"${ .trigger.data.dispatch_proof }");
 assert.equal(invoke.with.args.organization_id,"${ .trigger.data.organization_id }");
});
test("webhook nao chama worker antes do retorno se teste assincrono for habilitado",()=>{
 const entry=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const start=entry.indexOf("async function handleWebhook(");
 const end=entry.indexOf("async function processWhatsAppInbox(",start);
 const code=entry.slice(start,end);
 const enqueue=code.indexOf("const queued=await enqueueWhatsApp(");
 const early=code.indexOf("if(asyncTest){",enqueue);
 const fallback=code.indexOf("const outcome=await processWhatsAppInbox(",enqueue);
 assert.ok(start>=0&&enqueue>0&&early>enqueue&&fallback>early);
 assert.ok(code.slice(early,fallback).includes('processing:validQueued?'));
 assert.ok(code.slice(early,fallback).includes('"awaiting_workflow"'));
 assert.doesNotMatch(code.slice(early,fallback),/providerJson|\/send\/text|runTurn/);
});

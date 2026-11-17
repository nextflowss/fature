import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
 CALLBACK_ORIGIN,LEGACY_CALLBACK_ORIGIN,callbackFor,legacyCallbackFor,
 matchedWebhook,verifiedWebhook,webhookConfiguration
} from "../base44/functions/manageNexWhatsApp/webhookModel.mjs";
import {nexBusinessContext} from "../base44/functions/previewNex/openaiPrompt.mjs";

const newOrigin="https://next-delivery.base44.app";
const oldOrigin="https://nextdeliverycontrol.base44.app";
const read=p=>fs.readFileSync(p,"utf8");

test("o novo dominio publicado e a origem de todos os callbacks",async()=>{
 assert.equal(CALLBACK_ORIGIN,newOrigin);
 assert.equal(LEGACY_CALLBACK_ORIGIN,oldOrigin);
 const callback=await callbackFor("s".repeat(32),{id:"connection-test"},"tenant-test");
 const url=new URL(callback);
 assert.equal(url.origin,newOrigin);
 assert.equal(url.pathname,"/functions/nexWhatsAppCommerce");
 assert.equal(url.searchParams.get("org"),"tenant-test");
 assert.match(url.searchParams.get("key"),/^[a-f0-9]{64}$/);
});

test("callback legado tem a mesma chave HMAC e so pode ser identificado por URL exata",async()=>{
 const secret="a".repeat(32),conn={id:"connection-1"},org="tenant-a";
 const current=await callbackFor(secret,conn,org);
 const legacy=await legacyCallbackFor(secret,conn,org);
 assert.equal(new URL(current).origin,newOrigin);
 assert.equal(new URL(legacy).origin,oldOrigin);
 assert.equal(new URL(current).search,new URL(legacy).search);
 const other=await legacyCallbackFor(secret,{id:"connection-2"},org);
 const rows=[
  {id:"unrelated",url:other,enabled:true,events:["messages"]},
  {id:"owned-legacy",url:legacy,enabled:true,events:["messages"]}
 ];
 assert.equal(matchedWebhook(rows,current),null);
 const own=matchedWebhook(rows,legacy);
 assert.equal(own.id,"owned-legacy");
 const migration=webhookConfiguration(current,own);
 assert.equal(migration.action,"update");
 assert.equal(migration.id,"owned-legacy");
 assert.equal(migration.url,current);
 assert.equal(rows[0].url,other);
 assert.equal(verifiedWebhook(matchedWebhook(rows,current)),false);
});

test("a migracao preserva a verificacao remota antes de ativar o atendimento",()=>{
 const manager=read("base44/functions/manageNexWhatsApp/entry.ts");
 assert.match(manager,/previousMatched=matchedWebhook\(existingList,previousCallback\)/);
 assert.match(manager,/const payload=webhookConfiguration\(callback,matched\|\|previousMatched\)/);
 const posPost=manager.indexOf('await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"POST"');
 const posRead=manager.indexOf('const after=await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"GET"');
 const posGate=manager.indexOf("if(!verifiedWebhook(matched))return fail");
 const posSave=manager.indexOf('await update({automation_mode:"test"');
 assert.ok(posPost>=0&&posRead>posPost&&posGate>posRead&&posSave>posGate);
 assert.doesNotMatch(manager,/\/globalwebhook/);
});

test("link de cardapio da Lia aponta para o dominio oficial",()=>{
 const store={display_name:"Loja Teste",slug:"loja-teste",public_slug:"loja-teste",
  payment_methods:["PIX"],accept_delivery:false,accept_pickup:true};
 const ctx=nexBusinessContext({store,products:[],categories:[],groups:[],zones:[]});
 assert.equal(ctx.publicMenuUrl,newOrigin+"/loja-teste");
 for(const file of [
  "base44/functions/nexWhatsAppCommerce/commerceModel.mjs",
  "base44/functions/nexWhatsAppCommerce/openaiPrompt.mjs",
  "base44/functions/previewNex/openaiPrompt.mjs"
 ]){
  assert.ok(read(file).includes(newOrigin));
  assert.ok(!read(file).includes(oldOrigin));
 }
});

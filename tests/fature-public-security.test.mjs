import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {hasActivePublicTenant} from "../base44/functions/getPublicMenu/publicTenantGuard.mjs";
import {publicCategory} from "../base44/functions/getPublicMenu/publicCategory.mjs";
const tenant={organization_id:"shop-A",active:true};
const client=rows=>({Tenant:{filter:async q=>{assert.equal(q.organization_id,"shop-A");assert.equal(q.active,true);return rows;}}});
test("public storefronts permit only one active matching tenant, without requiring a customer account",async()=>{
 assert.equal(await hasActivePublicTenant(client([tenant]),"shop-A"),true);
 assert.equal(await hasActivePublicTenant(client({items:[tenant]}),"shop-A"),true);
 for(const result of [[],[tenant,tenant],[{...tenant,active:false}],[{...tenant,organization_id:"shop-B"}],{items:[tenant],has_more:true},{error:"offline"}]){
  assert.equal(await hasActivePublicTenant(client(result),"shop-A"),false);
 }
 assert.equal(await hasActivePublicTenant({Tenant:{filter:async()=>{throw Error("offline");}}},"shop-A"),false);
 assert.equal(await hasActivePublicTenant({},""),false);
});
test("public categories use allowlisted fields, even if database ignores field projection",()=>{
 const row={id:"c",name:"Teste",sort_order:1,description:"Fictício",active:true,paused_until:"",organization_id:"shop-A",created_by:"private@example.test",internal_cost:123};
 assert.deepEqual(publicCategory(row),{id:"c",name:"Teste",sort_order:1,description:"Fictício",active:true,paused_until:""});
});
test("public catalog, checkout and booking check active tenant before data reads or writes",()=>{
 const root="base44/functions/",canonical=fs.readFileSync(root+"getPublicMenu/publicTenantGuard.mjs","utf8");
 for(const [dir,guardBefore] of [["getPublicMenu","ProductCategory.filter"],["createNativeOrder","NativeOrder.filter"],["createServiceRequest","ServiceRequest.filter"]]){
  const file=fs.readFileSync(root+dir+"/entry.ts","utf8");
  assert.equal(fs.readFileSync(root+dir+"/publicTenantGuard.mjs","utf8"),canonical);
  assert.match(file,/if\(!await hasActivePublicTenant\(/);
  assert.ok(file.indexOf("if(!await hasActivePublicTenant(")<file.indexOf(guardBefore));
  assert.match(file,/req.method!=="POST"/);
 }
 assert.match(fs.readFileSync(root+"getPublicMenu/entry.ts","utf8"),/\.map\(publicCategory\)/);
 assert.doesNotMatch(fs.readFileSync(root+"getPublicMenu/entry.ts","utf8"),/error: error\.message/);
});

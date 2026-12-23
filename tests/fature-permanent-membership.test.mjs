import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {readTenantBinding,resolveTenantAccess} from "../base44/functions/ensureDeliveryAccess/tenantAccess.mjs";
const email="staff@example.test",ownerEmail="owner@example.test";
const member={id:"staff-1",organization_id:"A",user_email:email,access_role:"staff",staff_role:"cashier",display_name:"Pessoa Teste",active:true,updated_date:"revision-1"};
const owner={id:"owner-1",organization_id:"A",user_email:ownerEmail,access_role:"owner",active:true};
const user={id:"account-1",email,role:"user"};
function fixture(records=[owner,member],actor={id:"owner-account",email:ownerEmail,role:"user"}){
 const data=structuredClone(records),calls=[];
 const entity={
  filter:async(query,{limit}={})=>{calls.push(["filter",query]);const selected=data.filter(m=>Object.entries(query).every(([k,v])=>m[k]===v));return {items:selected.slice(0,limit??selected.length),has_more:limit!==undefined&&selected.length>limit};},
  create:async fields=>{calls.push(["create",fields]);const record={...fields,id:"new-record",updated_date:"new-revision"};data.push(record);return record;},
  updateMany:async(query,patch)=>{calls.push(["updateMany",query,patch]);const rows=data.filter(m=>Object.entries(query).every(([k,v])=>m[k]===v));for(const row of rows)Object.assign(row,patch.$set,{updated_date:"revision-next"});return {updated:rows.length};}
 };
 const svc={TenantMembership:entity,Tenant:{filter:async query=>[{organization_id:query.organization_id,active:true,store_id:0}]}};
 return {data,calls,svc,client:{auth:{me:async()=>actor},asServiceRole:{entities:svc},users:{inviteUser:async(...args)=>{calls.push(["invite",...args]);}}}};
}
test("permanent binding includes inactive records, normalizes login and denies inactive access",async()=>{
 const f=fixture([owner,{...member,active:false}]);
 const b=await readTenantBinding(f.svc," STAFF@example.test ");
 assert.equal(b.state,"bound");assert.equal(b.membership.organization_id,"A");
 assert.equal(await resolveTenantAccess(f.svc,user,"A"),null);
 assert.equal(await resolveTenantAccess(f.svc,user,"B"),null);
 assert.ok(f.calls.filter(x=>x[0]==="filter").every(x=>!Object.hasOwn(x[1],"active")));
});
test("ambiguous histories fail closed even with only one active record",async()=>{
 for(const rows of [[member,{...member,id:"other",organization_id:"B",active:false}],[{...member,active:false},{...member,id:"other"}],[member,{...member,id:"other",active:false}]]){
  const f=fixture(rows);
  assert.equal((await readTenantBinding(f.svc,email)).state,"conflict");
  assert.equal(await resolveTenantAccess(f.svc,user),null);
 }
 const f=fixture();f.svc.TenantMembership.filter=async()=>({items:[member],has_more:true});
 assert.equal((await readTenantBinding(f.svc,email)).state,"conflict");
 assert.equal(await resolveTenantAccess(f.svc,user),null);
 f.svc.TenantMembership.filter=async()=>({error:"offline"});
 await assert.rejects(readTenantBinding(f.svc,email),/TENANT_LOOKUP_INVALID/);
});
test("unique same-company active record remains authorized; other companies are denied",async()=>{
 const f=fixture();assert.equal((await resolveTenantAccess(f.svc,user,"A")).membership.id,member.id);
 assert.equal(await resolveTenantAccess(f.svc,user,"B"),null);
 assert.equal((await readTenantBinding(f.svc,"new@example.test")).state,"unbound");
});
const handlerUrl=new URL("../base44/functions/manageTenantUsers/entry.ts",import.meta.url);
const raw=readFileSync(handlerUrl,"utf8");
const symbol=Symbol.for("fature.test.permanent-binding.sdk");
const handlerSource=raw.replace('import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";','const createClientFromRequest=()=>globalThis[Symbol.for("fature.test.permanent-binding.sdk")];').replace(/from "(\.\/[^"]+)"/g,(_,path)=>'from "'+new URL(path,handlerUrl).href+'"');
assert.ok(!handlerSource.includes("npm:@base44/sdk"));
const handler=(await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(handlerSource)).toString("base64"))).default;
async function request(f,b){
 globalThis[symbol]=f.client;
 try{const response=await handler(new Request("https://example.test/handler",{method:"POST",body:JSON.stringify(b)}));return {status:response.status,body:await response.json()};}
 finally{delete globalThis[symbol];}
}
const invite={action:"invite",organization_id:"A",email,staff_role:"cashier",name:"Pessoa Teste"};
const changes={action:"update",organization_id:"A",id:member.id,expected_updated_date:member.updated_date,staff_role:"cashier",name:member.display_name,permissions:{can_operate_pos:true}};
const effects=f=>f.calls.filter(c=>["invite","create","updateMany"].includes(c[0]));
test("actual team handler denies cross-company historical invitation before any send or write",async()=>{
 const f=fixture([owner,{...member,organization_id:"B",active:false}]);
 assert.equal((await request(f,invite)).status,409);assert.deepEqual(effects(f),[]);
 assert.equal(f.data[1].organization_id,"B");assert.equal(f.data[1].active,false);
});
test("actual handler reuses existing inactive membership instead of inviting or deleting it",async()=>{
 const f=fixture([owner,{...member,active:false}]);
 assert.equal((await request(f,invite)).status,409);assert.deepEqual(effects(f),[]);
 assert.equal((await request(f,{...changes,active:true})).status,200);
 assert.equal(f.data.length,2);assert.equal(f.data[1].id,member.id);assert.equal(f.data[1].active,true);
 assert.deepEqual(effects(f).map(x=>x[0]),["updateMany"]);
 assert.equal((await request(f,{...changes,expected_updated_date:"revision-next",active:false})).status,200);
 assert.equal(f.data[1].active,false);assert.equal(f.data[1].organization_id,"A");
 assert.equal(await resolveTenantAccess(f.svc,user),null);
});
test("conflicting legacy records cannot be reactivated or resent; deactivation remains possible",async()=>{
 const f=fixture([owner,member,{...member,id:"other",organization_id:"B",active:false}]);
 assert.equal((await request(f,{...changes,active:true})).status,409);
 assert.equal((await request(f,{action:"resend",organization_id:"A",id:member.id})).status,409);
 assert.deepEqual(effects(f),[]);
 assert.equal((await request(f,{...changes,active:false})).status,200);
 assert.equal(f.data[1].active,false);assert.equal(f.data[2].active,false);
 assert.equal(await resolveTenantAccess(f.svc,user),null);
});
test("new unbound login may receive an ordinary staff invitation; later invite is denied",async()=>{
 const f=fixture([owner]);
 assert.equal((await request(f,invite)).status,200);
 assert.deepEqual(effects(f).map(x=>x[0]),["invite","create"]);assert.deepEqual(effects(f)[0],["invite",email,"user"]);
 assert.equal(f.data[1].organization_id,"A");assert.equal(f.data[1].active,true);
 assert.equal((await request(f,invite)).status,409);assert.equal(effects(f).length,2);
});
test("unsupported transfer and deletion actions are refused; owners stay protected",async()=>{
 const f=fixture();
 for(const action of ["transfer","delete","remove","purge"])assert.equal((await request(f,{...changes,action})).status,400);
 assert.equal((await request(f,{...changes,id:owner.id,active:false})).status,403);
 assert.deepEqual(effects(f),[]);
});
test("non-owner cannot administer staff even with valid same-company login",async()=>{
 const f=fixture([owner,member],user);
 assert.equal((await request(f,{...changes,active:false})).status,403);
 assert.deepEqual(effects(f),[]);
});
test("archive view retains inactivated records without adding a deletion operation",()=>{
 const panel=readFileSync("src/components/delivery/users/TenantUsersPanel.jsx","utf8");
 assert.match(panel,/useState\(false\)/);assert.match(panel,/showInactive\|\|row\.active/);
 assert.match(panel,/Exibir inativos \(arquivados\)/);
 assert.doesNotMatch(raw,/entity\.delete\(/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import pg from "pg";
import {assertLab,hashPassword,tokenHash} from "../src/security.mjs";
import {provisionTenant,validateProvisionInput,provisionStaff,resetAccountPassword} from "../src/provision.mjs";
assertLab(process.env,"fature_lab_admin");
assert.equal(process.env.FATURE_LAB_API,"http://api:8080");
assert.match(process.env.FATURE_LAB_APP_PASSWORD||"",/^[a-f0-9]{64}$/);
const db=new pg.Pool({max:4,connectionTimeoutMillis:4000});
const apiDb=new pg.Pool({user:"fature_lab_app",password:process.env.FATURE_LAB_APP_PASSWORD,max:1});
const base=process.env.FATURE_LAB_API;
const password=randomBytes(24).toString("hex"),passwordHash=await hashPassword(password);
const organizationA=randomUUID(),organizationB=randomUUID();
const account=(org,role,canRead)=>({id:randomUUID(),organization_id:org,email:randomUUID()+"@example.test",role,canRead});
const ownerA=account(organizationA,"owner",true),staffA=account(organizationA,"staff",true),restricted=account(organizationA,"staff",false),ownerB=account(organizationB,"owner",true),staffB=account(organizationB,"staff",true);
const orderA=randomUUID(),orderB=randomUUID();
async function insert(a,active=true){
 return db.query("INSERT INTO accounts(id,organization_id,email,password_hash,access_role,active,can_read_orders) VALUES($1,$2,$3,$4,$5,$6,$7)",[a.id,a.organization_id,a.email,passwordHash,a.role,active,a.canRead]);
}
async function call(path,{token,method="GET",body}={}){
 const headers={};if(token)headers.authorization="Bearer "+token;if(body!==undefined)headers["content-type"]="application/json";
 const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 return {status:r.status,body:await r.json()};
}
async function login(a){
 const r=await call("/api/session/login",{method:"POST",body:{email:a.email,password}});
 assert.equal(r.status,200);assert.equal(r.body.account.id,a.id);assert.match(r.body.token,/^[A-Za-z0-9_-]{43}$/);
 return r.body.token;
}
const setActive=(token,id,active)=>call("/api/team/"+id+"/active",{token,method:"POST",body:{active}});
test("real PostgreSQL and HTTP: synthetic tenant access, revocation and persistence",async t=>{
 try{
  await db.query("INSERT INTO organizations(id,name) VALUES($1,'Loja A ficticia'),($2,'Loja B ficticia')",[organizationA,organizationB]);
  for(const a of [ownerA,staffA,restricted,ownerB,staffB])await insert(a);
  await db.query("INSERT INTO lab_orders(id,organization_id,created_by,total_cents,status) VALUES($1,$2,$3,2300,'ready'),($4,$5,$6,4000,'received')",[orderA,organizationA,staffA.id,orderB,organizationB,staffB.id]);
  const a=await login(ownerA),b=await login(ownerB),s1=await login(staffA),s2=await login(staffA),r=await login(restricted);
  await t.test("health, no credentials, incorrect password",async()=>{
   assert.equal((await call("/health")).status,200);
   assert.equal((await call("/api/orders")).status,401);
   assert.equal((await call("/api/session/login",{method:"POST",body:{email:staffA.email,password:"incorrect-password"}})).status,401);
  });
  await t.test("two tenants see only their own persisted order and cents",async()=>{
   const x=await call("/api/orders",{token:a}),y=await call("/api/orders",{token:b});
   assert.equal(x.status,200);assert.equal(y.status,200);
   assert.deepEqual(x.body.items.map(o=>[o.id,o.total_cents]),[[orderA,2300]]);
   assert.deepEqual(y.body.items.map(o=>[o.id,o.total_cents]),[[orderB,4000]]);
   assert.equal((await call("/api/orders?organization_id="+organizationB,{token:s1})).status,403);
   assert.equal((await call("/api/orders",{token:r})).status,403);
   assert.equal((await call("/api/commerce/order-events",{token:r})).status,403);
   assert.equal((await call("/api/commerce/order-alerts",{token:r})).status,403);
  });
  await t.test("database RLS with least privilege and transaction-local scope",async()=>{
   const c=await apiDb.connect();
   try{
    assert.equal((await c.query("SELECT id FROM lab_orders")).rowCount,0);
    await c.query("BEGIN");
    await c.query("SELECT set_config('fature.organization_id',$1,true)",[organizationA]);
    assert.deepEqual((await c.query("SELECT id FROM lab_orders")).rows,[{id:orderA}]);
    await c.query("COMMIT");
    assert.equal((await c.query("SELECT id FROM lab_orders")).rowCount,0);
    await assert.rejects(c.query("UPDATE accounts SET organization_id=$1 WHERE id=$2",[organizationB,staffA.id]),{code:"42501"});
    await assert.rejects(c.query("DELETE FROM accounts WHERE id=$1",[staffA.id]),{code:"42501"});
   }finally{await c.query("ROLLBACK").catch(()=>{});c.release();}
  });
  await t.test("staff cannot administer team; owner cannot change other company or another owner",async()=>{
   assert.equal((await setActive(s1,staffA.id,false)).status,403);
   assert.equal((await setActive(a,staffB.id,false)).status,404);
   assert.equal((await setActive(a,ownerA.id,false)).status,404);
   assert.equal((await setActive(a,staffA.id,"false")).status,400);
  });
  await t.test("inactivation serializes with protected reads and invalidates both existing sessions",async()=>{
   const [change,read]=await Promise.all([setActive(a,staffA.id,false),call("/api/orders",{token:s1})]);
   assert.equal(change.status,200);assert.ok([200,401].includes(read.status));
   for(const token of [s1,s2]){
    assert.equal((await call("/api/session/me",{token})).status,401);
    assert.equal((await call("/api/orders",{token})).status,401);
   }
   const loginInactive=await call("/api/session/login",{method:"POST",body:{email:staffA.email,password}});
   assert.equal(loginInactive.status,401);
   const persisted=await db.query("SELECT active,organization_id FROM accounts WHERE id=$1",[staffA.id]);
   assert.deepEqual(persisted.rows,[{active:false,organization_id:organizationA}]);
   assert.equal((await db.query("SELECT 1 FROM sessions WHERE account_id=$1 AND revoked_at IS NOT NULL",[staffA.id])).rowCount,2);
   assert.equal((await db.query("SELECT 1 FROM lab_orders WHERE id=$1 AND created_by=$2",[orderA,staffA.id])).rowCount,1);
  });
  await t.test("reactivation keeps history and never restores revoked tokens",async()=>{
   assert.equal((await setActive(a,staffA.id,true)).status,200);
   assert.equal((await call("/api/session/me",{token:s1})).status,401);
   assert.equal((await call("/api/session/me",{token:s2})).status,401);
   const fresh=await login(staffA);
   assert.equal((await call("/api/orders",{token:fresh})).status,200);
   assert.equal((await db.query("SELECT 1 FROM sessions WHERE token_hash=$1",[tokenHash(fresh)])).rowCount,1);
   assert.equal((await db.query("SELECT 1 FROM sessions WHERE token_hash=$1",[fresh])).rowCount,0);
   assert.equal((await call("/api/session/logout",{token:fresh,method:"POST"})).status,200);
   assert.equal((await call("/api/session/me",{token:fresh})).status,401);
   const exp=await login(staffA);
   await db.query("UPDATE sessions SET created_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' WHERE token_hash=$1",[tokenHash(exp)]);
   assert.equal((await call("/api/session/me",{token:exp})).status,401);
  });
  await t.test("database prevents concurrent duplicate login bindings and reserves inactive email",async()=>{
   const x=account(organizationA,"staff",false),y={...account(organizationB,"staff",false),email:x.email};
   const result=await Promise.allSettled([insert(x,false),insert(y,false)]);
   assert.equal(result.filter(v=>v.status==="fulfilled").length,1);
   assert.equal(result.find(v=>v.status==="rejected").reason.code,"23505");
   assert.equal((await db.query("SELECT id FROM accounts WHERE email=$1",[x.email])).rowCount,1);
   await assert.rejects(insert({...y,id:randomUUID()},true),{code:"23505"});
  });
  await t.test("login racing deactivation cannot leave a usable old session",async()=>{
   const [signed,changed]=await Promise.all([call("/api/session/login",{method:"POST",body:{email:staffA.email,password}}),setActive(a,staffA.id,false)]);
   assert.equal(changed.status,200);assert.ok([200,401].includes(signed.status));
   if(signed.status===200)assert.equal((await call("/api/session/me",{token:signed.body.token})).status,401);
   assert.equal((await db.query("SELECT 1 FROM sessions WHERE account_id=$1 AND revoked_at IS NULL",[staffA.id])).rowCount,0);
   assert.equal((await call("/api/orders",{token:b})).status,200);
  });
 }finally{await apiDb.end();await db.end();}
});

test("native fresh-store provisioning: atomic, empty, no WhatsApp and tenant-scoped settings",async t=>{
 const provisionDb=new pg.Pool({max:3,connectionTimeoutMillis:4000});
 const suffix=randomUUID().slice(0,8),email=randomUUID()+"@example.test",worker=randomUUID()+"@example.test";
 const input={name:"Loja nova "+suffix,slug:"lab-new-"+suffix,owner:{email,password},staff:[{email:worker,password,can_read_orders:false,permissions:{can_operate_pos:true}}]};
 try{
  await t.test("reject invalid fields, reserved slugs, invalid roles and duplicate emails",()=>{
   assert.throws(()=>validateProvisionInput({...input,slug:"operacao"}));
   assert.throws(()=>validateProvisionInput({...input,staff:[{...input.staff[0],email}]}));
   assert.throws(()=>validateProvisionInput({...input,staff:[{...input.staff[0],permissions:{admin:true}}]}));
   assert.throws(()=>validateProvisionInput({...input,owner:{email,password:"short"}}));
   assert.throws(()=>validateProvisionInput({...input,organization_id:organizationA}));
  });
  const result=await provisionTenant(provisionDb,input);
  const owner=await login({id:result.owner_id,email}),staff=await login({id:result.staff_ids[0],email:worker});
  await t.test("new organization is empty, staff cannot edit settings, passwords not stored raw",async()=>{
   assert.deepEqual((await provisionDb.query("SELECT kind FROM lab_records WHERE organization_id=$1",[result.organization_id])).rows,[{kind:"StoreProfile"}]);
   assert.equal((await provisionDb.query("SELECT count(*)::int AS n FROM lab_orders WHERE organization_id=$1",[result.organization_id])).rows[0].n,0);
   const accounts=await provisionDb.query("SELECT password_hash FROM accounts WHERE organization_id=$1",[result.organization_id]);
   assert.equal(accounts.rowCount,2);assert.ok(accounts.rows.every(a=>a.password_hash!==password));
   assert.equal((await call("/api/commerce/store-settings",{token:staff})).status,403);
   const menu=await call("/api/public/getPublicMenu",{method:"POST",body:{slug:input.slug}});
   assert.equal(menu.status,200);assert.equal(menu.body.store.show_whatsapp_button,false);assert.equal(menu.body.store.show_whatsapp_after_order,false);assert.equal(menu.body.store.is_open,false);assert.equal(menu.body.products.length,0);
   assert.deepEqual((await call("/api/commerce/finance",{token:owner})).body,{scope:"native_and_pos",total:0,count:0,average:0});
  });
  await t.test("owner settings save with optimistic revision and WhatsApp remains disabled",async()=>{
   const first=await call("/api/commerce/store-settings",{token:owner});assert.equal(first.status,200);
   const path="/api/commerce/manageStoreDetails",body={organization_id:result.organization_id,expected_updated_date:first.body.updated_date,data:{...first.body.data,display_name:"Loja atualizada",is_open:true}};
   assert.equal((await call(path,{token:staff,method:"POST",body})).status,403);
   assert.equal((await call(path,{token:owner,method:"POST",body:{...body,data:{...body.data,whatsapp_number:"98999999999"}}})).status,400);
   assert.equal((await call("/api/commerce/manageGeneralSettings",{token:owner,method:"POST",body:{organization_id:result.organization_id,flags:{show_whatsapp_button:true}}})).status,400);
   assert.equal((await call(path,{token:owner,method:"POST",body})).status,200);
   assert.equal((await call(path,{token:owner,method:"POST",body})).status,409);
   const fresh=await call("/api/commerce/store-settings",{token:owner});assert.equal(fresh.body.data.display_name,"Loja atualizada");assert.equal(fresh.body.data.is_open,true);
  });
  await t.test("manual staff provisioning and password recovery are tenant scoped, revoke old sessions and do not reactivate",async()=>{
   const org=result.organization_id;
   const newEmail=randomUUID()+"@example.test";
   const created=await provisionStaff(provisionDb,{organization_id:org,email:newEmail,password,can_read_orders:true,permissions:{can_operate_pos:true}});
   const initial=await login({id:created.id,email:newEmail});
   const team=await call("/api/team",{token:owner});
   assert.equal(team.status,200);assert.equal(team.body.items.length,2);
   assert.equal(team.body.items.find(x=>x.id===created.id).email,newEmail);
   assert.ok(team.body.items.every(x=>!Object.hasOwn(x,"password_hash")));
   assert.equal((await call("/api/team",{token:initial})).status,403);
   await assert.rejects(resetAccountPassword(provisionDb,{organization_id:organizationA,account_id:created.id,password:"new-safe-password-123"}),/localizada/);
   const newPassword="new-safe-password-"+randomUUID();
   assert.equal((await resetAccountPassword(provisionDb,{organization_id:org,account_id:created.id,password:newPassword})).ok,true);
   assert.equal((await call("/api/session/me",{token:initial})).status,401);
   assert.equal((await call("/api/session/login",{method:"POST",body:{email:newEmail,password}})).status,401);
   const signed=await call("/api/session/login",{method:"POST",body:{email:newEmail,password:newPassword}});
   assert.equal(signed.status,200);
   assert.equal((await setActive(owner,created.id,false)).status,200);
   await resetAccountPassword(provisionDb,{organization_id:org,account_id:created.id,password});
   assert.equal((await call("/api/session/login",{method:"POST",body:{email:newEmail,password}})).status,401);
  });
  await t.test("duplicate slug or email rolls back all new rows",async()=>{
   const dupName="Duplicada "+suffix;
   await assert.rejects(provisionTenant(provisionDb,{name:dupName,slug:input.slug,owner:{email:randomUUID()+"@example.test",password}}),/reservado/);
   await assert.rejects(provisionTenant(provisionDb,{name:dupName,slug:input.slug+"-x",owner:{email,password}}),/reservado/);
   assert.equal((await provisionDb.query("SELECT 1 FROM organizations WHERE name=$1",[dupName])).rowCount,0);
   assert.equal((await provisionDb.query("SELECT 1 FROM lab_store_directory WHERE slug=$1",[input.slug+"-x"])).rowCount,0);
  });
 }finally{await provisionDb.end();}
});

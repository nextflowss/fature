import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import pg from "pg";
import {assertLab,hashPassword} from "../src/security.mjs";
assertLab(process.env,"fature_lab_admin");
assert.equal(process.env.FATURE_LAB_API,"http://api:8080");
const db=new pg.Pool({max:4,connectionTimeoutMillis:4000});
const base=process.env.FATURE_LAB_API,password=randomBytes(24).toString("hex"),passwordHash=await hashPassword(password);
const org=randomUUID(),otherOrg=randomUUID(),product=randomUUID(),foreignProduct=randomUUID(),customerId=randomUUID();
const accounts=[
 {id:randomUUID(),org,role:"owner",perms:{}},
 {id:randomUUID(),org,role:"staff",perms:{can_operate_pos:true,can_adjust_items:true}},
 {id:randomUUID(),org,role:"staff",perms:{can_operate_kitchen:true}},
 {id:randomUUID(),org:otherOrg,role:"owner",perms:{}}
].map(a=>({...a,email:randomUUID()+"@example.test"}));
async function call(path,body,token){
 const headers={};if(body!==undefined)headers["content-type"]="application/json";if(token)headers.authorization="Bearer "+token;
 const r=await fetch(base+path,{method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 return {status:r.status,body:await r.json()};
}
async function login(account){const r=await call("/api/session/login",{email:account.email,password});assert.equal(r.status,200);return r.body.token;}
async function insert(tenant,kind,id,payload){await db.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb)",[id,tenant,kind,JSON.stringify(payload)]);}
const items=[{product_id:product,quantity:1,selections:[]}];
const baseSale=()=>({action:"save_order",organization_id:org,client_request_id:randomUUID(),mode:"counter",customer:{},items,discount:0,extra_fee:0});
test("original POS/table/kitchen handlers with PostgreSQL and tenant authorization",async t=>{
 try{
  await db.query("INSERT INTO organizations(id,name) VALUES($1,'POS ficticio A'),($2,'POS ficticio B')",[org,otherOrg]);
  for(const a of accounts)await db.query("INSERT INTO accounts(id,organization_id,email,password_hash,access_role,active,can_read_orders,permissions) VALUES($1,$2,$3,$4,$5,true,true,$6::jsonb)",[a.id,a.org,a.email,passwordHash,a.role,JSON.stringify(a.perms)]);
  await insert(org,"StoreProfile",randomUUID(),{display_name:"POS lab",delivery_fee_default:5});
  await insert(org,"Product",product,{name:"Lanche POS",price:20,active:true,available:true});
  await insert(otherOrg,"Product",foreignProduct,{name:"Produto estrangeiro",price:30,active:true,available:true});
  await insert(org,"PosCoupon",randomUUID(),{code:"LAB10",discount_type:"percent",value:10,min_order:0,active:true});
  await insert(org,"Customer",customerId,{name:"Pessoa fictícia",phone:"98900000000",street:"Rua antiga"});
  const [owner,attendant,kitchen,foreign]=await Promise.all(accounts.map(login));
  const pos=(body,token=owner)=>call("/api/commerce/managePosSale",{organization_id:org,...body},token);
  const kitchenCall=(body,token=kitchen)=>call("/api/commerce/manageKitchen",{organization_id:org,source:"pos",...body},token);
  const sales=async()=>{const r=await call("/api/commerce/pos-sales",undefined,owner);assert.equal(r.status,200);return r.body.items;};
  const finance=async()=>{const r=await call("/api/commerce/finance",undefined,owner);assert.equal(r.status,200);return r.body;};
  let counter,table;
  await t.test("scoped permissions and discount authority",async()=>{
   const perm=await call("/api/commerce/getMyDeliveryPermissions",{organization_id:org},attendant);
   assert.equal(perm.status,200);assert.equal(perm.body.permissions.can_operate_pos,true);assert.equal(perm.body.permissions.can_change_payment,false);
   assert.equal((await pos(baseSale(),foreign)).status,403);
   assert.equal((await pos({...baseSale(),items:[{product_id:foreignProduct,quantity:1,selections:[]}]})).status,400);
   assert.equal((await pos({...baseSale(),action:"finalize",payment_method:"PIX",payment_confirmed:true},attendant)).status,403);
   assert.equal((await pos({action:"validate_coupon",coupon_code:"LAB10",items})).body.discount,2);
  });
  await t.test("concurrent saved order retry and divergent payload",async()=>{
   const body={...baseSale(),coupon_code:"LAB10"};
   const r=await Promise.all([pos(body,attendant),pos(body,attendant)]);
   assert.deepEqual(r.map(x=>x.status),[200,200]);
   assert.equal(r[0].body.sale.id,r[1].body.sale.id);
   counter=r[0].body.sale.id;
   assert.equal(r[0].body.total,18);
   assert.equal((await pos({...body,discount:3},attendant)).status,409);
   assert.equal((await finance()).total,0);
  });
  await t.test("table uniqueness, save and kitchen dispatch do not duplicate items",async()=>{
   const body={action:"open_table",client_request_id:randomUUID(),customer:{table_label:"Mesa 01"}};
   const r=await Promise.all([pos(body,attendant),pos(body,attendant)]);
   assert.deepEqual(r.map(x=>x.status),[200,200]);table=r[0].body.sale.id;
   assert.equal(r[1].body.sale.id,table);
   assert.equal((await pos({...body,client_request_id:randomUUID()},attendant)).status,409);
   const current=(await sales()).find(s=>s.id===table);
   assert.equal((await pos({action:"save_table",sale_id:table,expected_updated_date:current.updated_date,customer:{table_label:"Mesa 01"},items},attendant)).status,200);
   assert.equal((await kitchenCall({action:"dispatch",id:table},attendant)).status,403);
   const sends=await Promise.all([kitchenCall({action:"dispatch",id:table}),kitchenCall({action:"dispatch",id:table})]);
   assert.deepEqual(sends.map(x=>x.status),[200,200]);
   const updated=(await sales()).find(s=>s.id===table);
   assert.equal(updated.kitchen_batches.length,1);assert.equal(updated.kitchen_batches[0].items[0].quantity,1);
   const batch=updated.kitchen_batches[0].id;
   assert.equal((await kitchenCall({action:"advance",id:table,batch_id:batch,expected_status:"ready"})).status,409);
   for(const stage of ["received","preparing","ready"])assert.equal((await kitchenCall({action:"advance",id:table,batch_id:batch,expected_status:stage})).status,200);
   assert.equal((await finance()).total,0);
  });
  await t.test("explicit payment, stale revision, split payment and finance totals",async()=>{
   const c=(await sales()).find(s=>s.id===counter),b=(await sales()).find(s=>s.id===table);
   const settle={action:"settle_order",sale_id:counter,expected_updated_date:c.updated_date,payment_method:"PIX",payment_confirmed:true};
   assert.equal((await pos({...settle,expected_updated_date:"stale"})).status,409);
   assert.equal((await pos({...settle,payment_confirmed:false})).status,400);
   const results=await Promise.all([pos(settle),pos(settle)]);assert.deepEqual(results.map(x=>x.status),[200,200]);
   assert.equal((await finance()).total,18);
   const close={action:"close_table",sale_id:table,expected_updated_date:b.updated_date,payment_method:"Múltiplas formas",payment_parts:[{method:"PIX",amount:10},{method:"Dinheiro",amount:10}],payment_confirmed:true};
   assert.equal((await pos(close,attendant)).status,403);
   assert.equal((await pos({...close,payment_parts:[{method:"PIX",amount:10},{method:"Dinheiro",amount:9}]})).status,400);
   assert.equal((await pos(close)).status,200);
   assert.equal((await pos(close)).status,409);
   assert.deepEqual(await finance(),{scope:"native_and_pos",total:38,count:2,average:19});
  });
  await t.test("delivery address update is scoped and persisted in same transaction",async()=>{
   const r=await pos({...baseSale(),mode:"delivery",customer:{name:"Pessoa fictícia",phone:"98900000000",street:"Rua nova",district:"Bairro fictício",number:"2",default_address:true,customer_record_id:customerId}});
   assert.equal(r.status,200);assert.equal(r.body.address_updated,true);assert.equal(r.body.total,25);
   const address=(await db.query("SELECT payload FROM lab_records WHERE id=$1",[customerId])).rows[0].payload;assert.equal(address.street,"Rua nova");
   assert.equal((await finance()).total,38);
  });
  await t.test("operator query projection, coupon management and scope checks",async()=>{
   const query=(kind,filter,options={},token=owner)=>call("/api/commerce/query/"+kind,{filter:{organization_id:org,...filter},options},token);
   const products=await query("Product",{active:true},{sort:"sort_order",limit:1},attendant);
   assert.equal(products.status,200);assert.equal(products.body.items[0].id,product);
   assert.equal((await query("Product",{organization_id:otherOrg})).status,403);
   assert.equal((await query("IntegrationCredential",{})).status,404);
   assert.equal((await query("Product",{active:{$ne:false}})).status,400);
   assert.equal((await query("Product",{},{fields:["password_hash"]})).status,400);
   assert.equal((await query("Customer",{},{},attendant)).status,400);
   assert.equal((await query("Customer",{phone:"98900000000"},{},attendant)).body.items[0].id,customerId);
   const coupon={organization_id:org,code:"TEST15",discount_type:"percent",value:15,min_order:0,active:true};
   assert.equal((await call("/api/commerce/coupons",coupon,attendant)).status,403);
   const created=await call("/api/commerce/coupons",coupon,owner);assert.equal(created.status,200);
   assert.equal((await call("/api/commerce/coupons",coupon,owner)).status,409);
   const toggle=await fetch(base+"/api/commerce/coupons/"+created.body.id,{method:"PATCH",headers:{"content-type":"application/json",authorization:"Bearer "+owner},body:JSON.stringify({active:false})});
   assert.equal(toggle.status,200);assert.equal((await query("PosCoupon",{code:"TEST15"})).body.items[0].active,false);
   const cross=await fetch(base+"/api/commerce/coupons/"+created.body.id,{method:"PATCH",headers:{"content-type":"application/json",authorization:"Bearer "+foreign},body:JSON.stringify({active:true})});assert.equal(cross.status,404);
   assert.equal((await query("PosCoupon",{code:"TEST15"})).body.items[0].active,false);
  });
  await t.test("other company cannot read or mutate POS and revoked token is denied",async()=>{
   assert.equal((await call("/api/commerce/pos-sales?organization_id="+org,undefined,foreign)).status,403);
   assert.equal((await call("/api/commerce/pos-sales",undefined,foreign)).body.items.length,0);
   assert.equal((await kitchenCall({action:"dispatch",id:table},foreign)).status,403);
   assert.equal((await call("/api/team/"+accounts[1].id+"/active",{active:false},owner)).status,200);
   assert.equal((await pos(baseSale(),attendant)).status,401);
   assert.equal((await call("/api/commerce/pos-sales",undefined,attendant)).status,401);
  });
 }finally{await db.end();}
});

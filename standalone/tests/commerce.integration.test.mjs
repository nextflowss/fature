import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import pg from "pg";
import {assertLab,hashPassword} from "../src/security.mjs";
assertLab(process.env,"fature_lab_admin");
assert.equal(process.env.FATURE_LAB_API,"http://api:8080");
const db=new pg.Pool({max:4,connectionTimeoutMillis:4000});
const base=process.env.FATURE_LAB_API,password=randomBytes(24).toString("hex"),passwordHash=await hashPassword(password);
const orgA=randomUUID(),orgB=randomUUID(),slug="lab-"+randomUUID().slice(0,8),slugB="lab-"+randomUUID().slice(0,8);
const pA=randomUUID(),pB=randomUUID(),category=randomUUID(),group=randomUUID(),opt=randomUUID();
const owner={id:randomUUID(),org:orgA,email:randomUUID()+"@example.test",role:"owner",perms:{}};
const kitchen={id:randomUUID(),org:orgA,email:randomUUID()+"@example.test",role:"staff",perms:{can_operate_kitchen:true}};
const other={id:randomUUID(),org:orgB,email:randomUUID()+"@example.test",role:"owner",perms:{}};
async function call(path,body,token){
 const headers={};if(body!==undefined)headers["content-type"]="application/json";if(token)headers.authorization="Bearer "+token;
 const r=await fetch(base+path,{method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 return {status:r.status,body:await r.json()};
}
async function login(a){const r=await call("/api/session/login",{email:a.email,password});assert.equal(r.status,200);return r.body.token;}
async function insert(org,kind,id,payload){await db.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb)",[id,org,kind,JSON.stringify(payload)]);}
const storefront=(s,name)=>({slug:s,public_slug:s,display_name:name,business_vertical:"food",is_open:true,accept_delivery:true,accept_pickup:true,accept_dine_in:true,delivery_fee_default:5,delivery_fee_mode:"fixed",min_order_value:0,payment_methods:["PIX","Dinheiro"],show_whatsapp_button:false,show_whatsapp_after_order:false,show_order_notes:true,primary_color:"#166534",accent_color:"#166534"});
const payload=()=>({slug,customer_name:"Cliente Fictício",customer_phone:"98900000000",fulfillment_type:"pickup",payment_method:"PIX",client_request_id:randomUUID(),expected_total:23,items:[{product_id:pA,quantity:1,selections:[{group_id:group,option_ids:[opt]}]}]});
const checkout=body=>call("/api/public/createNativeOrder",body);
test("ported original storefront, checkout, kitchen and native receipts using PostgreSQL",async t=>{
 try{
  await db.query("INSERT INTO organizations(id,name) VALUES($1,'Comercio ficticio A'),($2,'Comercio ficticio B')",[orgA,orgB]);
  await db.query("INSERT INTO lab_store_directory(slug,organization_id) VALUES($1,$2),($3,$4)",[slug,orgA,slugB,orgB]);
  for(const a of [owner,kitchen,other])await db.query("INSERT INTO accounts(id,organization_id,email,password_hash,access_role,can_read_orders,permissions) VALUES($1,$2,$3,$4,$5,true,$6::jsonb)",[a.id,a.org,a.email,passwordHash,a.role,JSON.stringify(a.perms)]);
  await insert(orgA,"StoreProfile",randomUUID(),storefront(slug,"Faturê Lab A"));
  await insert(orgB,"StoreProfile",randomUUID(),storefront(slugB,"Faturê Lab B"));
  await insert(orgA,"ProductCategory",category,{name:"Lanches",active:true,sort_order:1});
  await insert(orgA,"Product",pA,{name:"Lanche Fictício",price:20,active:true,available:true,category_id:category,sort_order:1});
  await insert(orgA,"ComplementGroup",group,{name:"Adicionais",active:true,min_select:1,max_select:1,product_ids:[pA],options:[{id:opt,name:"Queijo Fictício",price:3,active:true,sort_order:1}]});
  await insert(orgB,"Product",pB,{name:"Produto Outra Empresa",price:999,active:true,available:true,sort_order:1});
  const a=await login(owner),k=await login(kitchen),b=await login(other);
  const board=(body,token=a)=>call("/api/commerce/manageBoardOrder",body,token);
  const advance=(id,expected_status,token=k)=>call("/api/commerce/manageKitchen",{action:"advance",source:"native",id,organization_id:orgA,expected_status},token);
  let order;
  await t.test("public menu is original projection with only selected company's products",async()=>{
   const menu=await call("/api/public/getPublicMenu",{slug});
   assert.equal(menu.status,200);assert.equal(menu.body.store.display_name,"Faturê Lab A");
   assert.deepEqual(menu.body.products.map(p=>p.id),[pA]);assert.equal(menu.body.products[0].price,20);
   assert.equal(menu.body.complement_groups[0].options[0].price,3);
   assert.equal((await call("/api/public/getPublicMenu",{slug:"missing-shop"})).status,404);
   assert.equal((await call("/api/public/manageBoardOrder",{})).status,404);
  });
  await t.test("server price, mandatory complement, foreign product and stale quote",async()=>{
   assert.equal((await checkout({...payload(),expected_total:1})).status,409);
   assert.equal((await checkout({...payload(),items:[{product_id:pA,quantity:1,selections:[]}]})).status,400);
   assert.equal((await checkout({...payload(),items:[{product_id:pB,quantity:1,selections:[]}]})).status,400);
   assert.equal((await checkout({...payload(),client_request_id:undefined})).status,400);
   assert.equal((await db.query("SELECT count(*)::int AS n FROM lab_records WHERE organization_id=$1 AND kind='NativeOrder'",[orgA])).rows[0].n,0);
  });
  await t.test("concurrent retries commit one order and one ticket; divergent payload conflicts",async()=>{
   const body=payload(),results=await Promise.all([checkout(body),checkout(body)]);
   assert.ok(results.every(r=>r.status===200),JSON.stringify(results.map(x=>x.status)));
   assert.equal(results[0].body.order_id,results[1].body.order_id);
   assert.equal(results.filter(r=>r.body.duplicate===true).length,1);
   order=results[0].body.order_id;assert.equal(results[0].body.total,23);
   assert.equal((await checkout({...body,customer_name:"Outro Nome Fictício"})).status,409);
   const rows=(await db.query("SELECT payload FROM lab_records WHERE organization_id=$1 AND kind='NativeOrder'",[orgA])).rows;
   assert.equal(rows.length,1);assert.equal(rows[0].payload.ticket_number,1);assert.equal(rows[0].payload.payment_status,"pending");
   assert.equal((await call("/api/commerce/finance",undefined,a)).body.total,0);
  });
  await t.test("native kitchen preserves sequence and scopes, payment requires explicit permission",async()=>{
   assert.equal((await advance(order,"received",b)).status,403);
   assert.equal((await advance(order,"ready")).status,409);
   assert.equal((await advance(order,"received")).body.status,"preparing");
   assert.equal((await advance(order,"preparing")).body.status,"ready");
   assert.equal((await advance(order,"ready")).body.status,"completed");
   assert.equal((await call("/api/commerce/orders",undefined,b)).body.items.length,0);
   assert.equal((await board({id:order,organization_id:orgA,action:"mark_paid",expected_status:"completed"},k)).status,403);
   assert.equal((await call("/api/commerce/finance",undefined,k)).status,403);
  });
  await t.test("payment retry records one confirmed receipt; pending never counts",async()=>{
   const request={id:order,organization_id:orgA,action:"mark_paid",expected_status:"completed"};
   const results=await Promise.all([board(request),board(request)]);
   assert.ok(results.every(r=>r.status===200));assert.equal(results.filter(r=>r.body.already_applied).length,1);
   assert.deepEqual((await call("/api/commerce/finance",undefined,a)).body,{scope:"native_and_pos",total:23,count:1,average:23});
   const row=(await db.query("SELECT payload FROM lab_records WHERE id=$1",[order])).rows[0].payload;
   assert.equal(row.payment_status,"paid");assert.ok(Number.isFinite(Date.parse(row.paid_at)));
  });
  await t.test("delivery and table reuse fee and state rules; cancel excludes pending receipt",async()=>{
   const d=await checkout({...payload(),fulfillment_type:"delivery",expected_total:28,address_street:"Rua Fictícia",address_number:"1",address_district:"Bairro Fictício"});
   assert.equal(d.status,200);assert.equal(d.body.total,28);assert.equal(d.body.ticket_number,2);
   const table=await checkout({...payload(),fulfillment_type:"table",table_label:"Mesa 03",customer_phone:"",payment_method:"Pagar na mesa / no caixa"});
   assert.equal(table.status,200);assert.equal(table.body.total,23);
   assert.equal((await board({id:d.body.order_id,organization_id:orgA,action:"cancel",expected_status:"received",reason:"Teste fictício"})).status,200);
   assert.equal((await board({id:d.body.order_id,organization_id:orgA,action:"mark_paid",expected_status:"cancelled"})).status,409);
   assert.equal((await call("/api/commerce/finance",undefined,a)).body.total,23);
   assert.equal((await advance(table.body.order_id,"received")).body.status,"preparing");
   assert.equal((await advance(table.body.order_id,"preparing")).body.status,"ready");
   assert.equal((await advance(table.body.order_id,"ready")).body.status,"completed");
  });
  await t.test("revoked kitchen session cannot mutate commercial records",async()=>{
   assert.equal((await call("/api/team/"+kitchen.id+"/active",{active:false},a)).status,200);
   assert.equal((await advance(order,"completed")).status,401);
   assert.equal((await call("/api/commerce/orders",undefined,k)).status,401);
  });
  console.log("LAB_STOREFRONT="+slug);
 }finally{await db.end();}
});

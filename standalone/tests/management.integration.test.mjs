import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import pg from "pg";
import {assertLab,hashPassword} from "../src/security.mjs";
assertLab(process.env,"fature_lab_admin");
assert.equal(process.env.FATURE_LAB_API,"http://api:8080");
const db=new pg.Pool({max:3}),base=process.env.FATURE_LAB_API,password=randomBytes(24).toString("hex"),hash=await hashPassword(password);
const org=randomUUID(),other=randomUUID(),slug="lab-manage-"+randomUUID().slice(0,8),otherSlug="lab-service-"+randomUUID().slice(0,8);
const owner={id:randomUUID(),org,role:"owner"},staff={id:randomUUID(),org,role:"staff"},serviceOwner={id:randomUUID(),org:other,role:"owner"};
for(const a of [owner,staff,serviceOwner])a.email=randomUUID()+"@example.test";
async function call(path,body,token){
 const headers={"content-type":"application/json"};if(token)headers.authorization="Bearer "+token;
 const r=await fetch(base+path,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.json()};
}
async function login(a){const r=await call("/api/session/login",{email:a.email,password});assert.equal(r.status,200);return r.body.token;}
const store=(s,vertical)=>({slug:s,public_slug:s,display_name:"Faturê Teste",business_vertical:vertical,service_booking_enabled:vertical==="services",is_open:true,accept_delivery:true,accept_pickup:true,accept_dine_in:true,delivery_fee_default:5,delivery_fee_mode:"fixed",min_order_value:0,payment_methods:["PIX","Dinheiro"],enforce_opening_hours:false,business_timezone:"America/Fortaleza",primary_color:"#166534",accent_color:"#166534"});
async function insert(o,kind,id,payload){await db.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb)",[id,o,kind,JSON.stringify(payload)]);}
async function record(o,kind,id){const row=(await db.query("SELECT id,payload,updated_at FROM lab_records WHERE organization_id=$1 AND kind=$2 AND ($3::text IS NULL OR id=$3)",[o,kind,id??null])).rows[0];return {...row.payload,id:row.id,updated_date:row.updated_at.toISOString()};}
test("store management, catalog and service booking use original handlers with PostgreSQL",async t=>{
 try{
  await db.query("INSERT INTO organizations(id,name) VALUES($1,'Gestao ficticia'),($2,'Servico ficticio')",[org,other]);
  for(const a of [owner,staff,serviceOwner])await db.query("INSERT INTO accounts(id,organization_id,email,password_hash,access_role,active,can_read_orders,permissions) VALUES($1,$2,$3,$4,$5,true,true,$6::jsonb)",[a.id,a.org,a.email,hash,a.role,JSON.stringify({can_operate_pos:a.role==="staff"})]);
  await db.query("INSERT INTO lab_store_directory(slug,organization_id) VALUES($1,$2),($3,$4)",[slug,org,otherSlug,other]);
  await insert(org,"StoreProfile",randomUUID(),store(slug,"food"));await insert(other,"StoreProfile",randomUUID(),store(otherSlug,"services"));
  const [a,k,b]=await Promise.all([owner,staff,serviceOwner].map(login));
  const fn=(name,body,token=a,tenant=org)=>call("/api/commerce/"+name,{organization_id:tenant,...body},token);
  const menu=s=>call("/api/public/getPublicMenu",{slug:s});
  let category,product,service;
  await t.test("owner manages catalog, validates cross-tenant references and stale revisions",async()=>{
   const categoryBody={kind:"category",action:"save",data:{name:"Lanches do Lab",active:true,sort_order:0}};
   assert.equal((await fn("manageMerchantCatalog",categoryBody,k)).status,403);
   const r=await fn("manageMerchantCatalog",categoryBody);assert.equal(r.status,200);category=r.body.id;
   const body={kind:"product",action:"save",data:{name:"Lanche Gestão",price:20,cost:8,category_id:category,active:true,available:true,sort_order:1}};
   assert.equal((await fn("manageMerchantCatalog",body,b,other)).status,400);
   const made=await fn("manageMerchantCatalog",body);assert.equal(made.status,200);product=made.body.id;
   const fresh=await record(org,"Product",product);
   assert.equal((await fn("manageMerchantCatalog",{...body,id:product,expected_updated_date:"stale"})).status,409);
   assert.equal((await fn("manageMerchantCatalog",{...body,id:product,expected_updated_date:fresh.updated_date,data:{...body.data,price:22}})).status,200);
   const result=await menu(slug);assert.equal(result.status,200);assert.equal(result.body.products[0].price,22);
  });
  await t.test("pause and reopening change public menu eligibility",async()=>{
   let p=await record(org,"Product",product);
   assert.equal((await fn("manageCatalogPause",{kind:"product",id:product,action:"indefinite",expected_updated_date:p.updated_date},k)).status,403);
   assert.equal((await fn("manageCatalogPause",{kind:"product",id:product,action:"indefinite",expected_updated_date:p.updated_date})).status,200);
   const closed=await menu(slug);assert.equal(closed.status,200);assert.ok(!closed.body.products.some(x=>x.id===product&&x.available!==false));
   p=await record(org,"Product",product);
   assert.equal((await fn("manageCatalogPause",{kind:"product",id:product,action:"resume",expected_updated_date:p.updated_date})).status,200);
   let profile=await record(org,"StoreProfile");
   assert.equal((await fn("manageStoreAvailability",{action:"close_all",expected_updated_date:profile.updated_date})).status,200);
   assert.equal((await call("/api/public/createNativeOrder",{slug,customer_name:"Cliente Fictício",customer_phone:"98900000000",fulfillment_type:"pickup",payment_method:"PIX",client_request_id:randomUUID(),expected_total:22,items:[{product_id:product,quantity:1,selections:[]}]})).status,409);
   profile=await record(org,"StoreProfile");assert.equal((await fn("manageStoreAvailability",{action:"reopen",expected_updated_date:profile.updated_date})).status,200);
  });
  await t.test("delivery zones, general flags and optimistic settings",async()=>{
   const r=await fn("manageDeliveryZones",{action:"create",name:"Bairro Fictício",city:"São Luís",fee:7,estimated_minutes:30});assert.equal(r.status,200);
   assert.equal((await fn("manageDeliveryZones",{action:"create",name:"Bairro Fictício",city:"São Luís",fee:8})).status,409);
   const list=await fn("manageDeliveryZones",{action:"list"});assert.equal(list.body.zones[0].fee,7);
   let profile=await record(org,"StoreProfile");
   assert.equal((await fn("manageDeliveryZones",{action:"set_mode",mode:"zone",expected_updated_date:profile.updated_date})).status,200);
   const flags={show_whatsapp_button:false,show_order_notes:true,show_delivery_fee_on_menu:true,require_delivery_minimum:true,auto_accept_online_orders:false,show_whatsapp_after_order:false,require_table_phone:false};
   profile=await record(org,"StoreProfile");assert.equal((await fn("manageGeneralSettings",{flags,expected_updated_date:profile.updated_date})).status,200);
   assert.equal((await fn("manageGeneralSettings",{flags,expected_updated_date:profile.updated_date})).status,409);
   assert.equal((await record(org,"StoreProfile")).show_whatsapp_button,false);
  });
  await t.test("opening hours and storefront branding are scoped and revision checked",async()=>{
   let profile=await record(org,"StoreProfile");
   const opening_hours=Array.from({length:7},(_,weekday)=>({weekday,enabled:weekday===1,periods:weekday===1?[{start:"08:00",end:"18:00"}]:[]}));
   const schedule={expected_updated_date:profile.updated_date,business_timezone:"America/Fortaleza",enforce_opening_hours:false,opening_hours};
   assert.equal((await fn("manageStoreSchedule",schedule,k)).status,403);
   assert.equal((await fn("manageStoreSchedule",{...schedule,business_timezone:"Invalid/Zone"})).status,400);
   assert.equal((await fn("manageStoreSchedule",schedule)).status,200);
   assert.equal((await fn("manageStoreSchedule",schedule)).status,409);
   profile=await record(org,"StoreProfile");assert.deepEqual(profile.opening_hours,opening_hours);
   const colors=["primary_color","accent_color","header_background_color","header_text_color","logo_background_color","category_background_color","category_text_color","welcome_background_color","welcome_text_color","page_background_color"];
   const design={...Object.fromEntries(colors.map(key=>[key,"#166534"])),logo_background_mode:"transparent",menu_layout:"grid",welcome_message:"Loja fictícia",logo_url:"",banner_url:"",page_background_url:""};
   const branding={expected_updated_date:profile.updated_date,design};
   assert.equal((await fn("manageStoreBranding",branding,k)).status,403);
   assert.equal((await fn("manageStoreBranding",{...branding,design:{...design,primary_color:"invalid"}})).status,400);
   assert.equal((await fn("manageStoreBranding",branding)).status,200);
   assert.equal((await fn("manageStoreBranding",branding)).status,409);
   const fresh=await record(org,"StoreProfile");assert.equal(fresh.welcome_message,"Loja fictícia");assert.equal(fresh.menu_layout,"grid");
  });
  await t.test("public slug reservation is global without exposing another tenant",async()=>{
   const details=s=>({display_name:"Gestão Lab",phone:"",whatsapp_number:"",document:"",address_street:"",address_number:"",address_district:"",address_city:"",address_postal_code:"",estimated_delivery_time:"30",public_slug:s,min_order_value:0,delivery_fee_default:5,primary_color:"#166534",is_open:true,accept_delivery:true,accept_pickup:true,accept_dine_in:true,business_vertical:"food",service_booking_enabled:false,payment_methods:["PIX"]});
   const profile=await record(org,"StoreProfile"),next=slug+"-novo";
   assert.equal((await fn("manageStoreDetails",{data:details(otherSlug),expected_updated_date:profile.updated_date})).status,409);
   assert.equal((await fn("manageStoreDetails",{data:details(next),expected_updated_date:profile.updated_date})).status,200);
   assert.equal((await menu(next)).status,200);
   assert.equal((await menu(otherSlug)).status,200);
  });
  await t.test("service booking idempotency and owner-only review",async()=>{
   const r=await fn("manageMerchantCatalog",{kind:"product",action:"save",data:{name:"Serviço Fictício",price:50,cost:0,active:true,available:true,service_duration_minutes:30,sort_order:1}},b,other);
   assert.equal(r.status,200);service=r.body.id;
   const date=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
   const request={slug:otherSlug,service_product_id:service,customer_name:"Cliente Fictício",customer_phone:"98900000000",requested_date:date,requested_time:"12:00",notes:"Teste",client_request_id:randomUUID()};
   const results=await Promise.all([call("/api/public/createServiceRequest",request),call("/api/public/createServiceRequest",request)]);
   assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(results[0].body.request_id,results[1].body.request_id);
   assert.equal((await call("/api/public/createServiceRequest",{...request,notes:"Mudou"})).status,409);
   assert.equal((await fn("manageServiceRequests",{action:"list"},a,other)).status,403);
   const list=await fn("manageServiceRequests",{action:"list"},b,other);assert.equal(list.status,200);assert.equal(list.body.requests.length,1);
   const item=list.body.requests[0];assert.equal(item.status,"pending");assert.equal(item.price_quoted,50);
   const reviewed=await fn("manageServiceRequests",{action:"update",id:item.id,expected_updated_date:item.updated_date,status:"confirmed"},b,other);
   assert.equal(reviewed.status,200);assert.equal((await record(other,"ServiceRequest",item.id)).status,"confirmed");
  });
  let ingredient,foreignIngredient,stockProduct,movement;
  const ingredientData={name:"Farinha Lab",unit:"kg",cost_per_unit:4,min_stock:1,active:true,notes:"Fixture"};
  const ingredientBody={data:ingredientData};
  const query=(kind,filter,token=a,tenant=org,options={})=>call("/api/commerce/query/"+kind,{filter:{organization_id:tenant,...filter},options},token);
  await t.test("stock: owner ingredient CRUD is scoped, revision checked and cannot write balance",async()=>{
   assert.equal((await fn("manageIngredient",ingredientBody,k)).status,403);
   assert.equal((await fn("manageIngredient",ingredientBody,a,other)).status,403);
   assert.equal((await fn("manageIngredient",{data:{...ingredientData,stock_quantity:99}})).status,400);
   const made=await fn("manageIngredient",ingredientBody);assert.equal(made.status,200);ingredient=made.body.id;
   const foreign=await fn("manageIngredient",ingredientBody,b,other);assert.equal(foreign.status,200);foreignIngredient=foreign.body.id;
   const fresh=await record(org,"Ingredient",ingredient);assert.equal(fresh.stock_quantity,0);
   assert.equal((await fn("manageIngredient",{id:ingredient,expected_updated_date:fresh.updated_date,data:{...ingredientData,cost_per_unit:5}})).status,200);
   assert.equal((await fn("manageIngredient",{id:ingredient,expected_updated_date:fresh.updated_date,data:ingredientData})).status,409);
   assert.equal((await query("Ingredient",{},k)).status,403);
   assert.equal((await query("Ingredient",{id:foreignIngredient})).body.items.length,0);
   assert.equal((await query("Ingredient",{},a,other)).status,403);
  });
  await t.test("stock: idempotent concurrent adjustments and conflicts preserve balance and ledger",async()=>{
   const fresh=await record(org,"Ingredient",ingredient);
   movement={item_kind:"ingredient",item_id:ingredient,direction:"entry",quantity:10.5,reason:"Compra ficticia",request_id:randomUUID(),expected_updated_date:fresh.updated_date};
   assert.equal((await fn("manageCatalogStock",movement,k)).status,403);
   const retry=await Promise.all([fn("manageCatalogStock",movement),fn("manageCatalogStock",movement)]);
   assert.deepEqual(retry.map(r=>r.status),[200,200]);assert.equal(retry[0].body.movement_id,retry[1].body.movement_id);
   assert.equal(retry.filter(r=>r.body.already_applied===true).length,1);
   assert.equal((await fn("manageCatalogStock",{...movement,reason:"Outro motivo"})).status,409);
   assert.equal((await fn("manageCatalogStock",{...movement,request_id:randomUUID()})).status,409);
   const current=await record(org,"Ingredient",ingredient);assert.equal(current.stock_quantity,10.5);
   const exit={...movement,direction:"exit",quantity:100,request_id:randomUUID(),expected_updated_date:current.updated_date};
   assert.equal((await fn("manageCatalogStock",exit)).status,409);
   assert.equal((await fn("manageCatalogStock",{...exit,item_id:foreignIngredient})).status,404);
   const valid=await fn("manageCatalogStock",{...exit,quantity:1.25});assert.equal(valid.status,200);assert.equal(valid.body.balance,9.25);
   const history=await query("StockMovement",{item_id:ingredient},a,org,{sort:"-created_at",limit:100});assert.equal(history.status,200);assert.equal(history.body.items.length,2);
   assert.equal((await query("StockMovement",{},k)).status,403);
   assert.equal((await query("StockMovement",{item_id:ingredient},b,other)).body.items.length,0);
   assert.equal((await record(org,"Ingredient",ingredient)).stock_quantity,9.25);
  });
  await t.test("stock: recipe is tenant-scoped, product movement is explicit and staff cannot read cost",async()=>{
   const data={name:"Produto Estoque Lab",price:20,cost:7,category_id:category,active:true,available:true,stock_enabled:true,min_stock_alert:1,sort_order:4,recipe_ingredients:[{ingredient_id:foreignIngredient,quantity:0.5}]};
   assert.equal((await fn("manageMerchantCatalog",{kind:"product",action:"save",data})).status,400);
   const made=await fn("manageMerchantCatalog",{kind:"product",action:"save",data:{...data,recipe_ingredients:[{ingredient_id:ingredient,quantity:0.5}]}});assert.equal(made.status,200);stockProduct=made.body.id;
   const p=await record(org,"Product",stockProduct);assert.equal(p.stock_quantity,0);
   const add=await fn("manageCatalogStock",{item_kind:"product",item_id:stockProduct,direction:"entry",quantity:5,reason:"Producao ficticia",request_id:randomUUID(),expected_updated_date:p.updated_date});
   assert.equal(add.status,200);assert.equal(add.body.balance,5);
   const ownerView=await query("Product",{id:stockProduct});assert.equal(ownerView.body.items[0].cost,7);assert.deepEqual(ownerView.body.items[0].recipe_ingredients,[{ingredient_id:ingredient,quantity:0.5}]);
   const staffView=await query("Product",{id:stockProduct},k);assert.equal(staffView.status,200);assert.equal(Object.hasOwn(staffView.body.items[0],"cost"),false);assert.equal(Object.hasOwn(staffView.body.items[0],"recipe_ingredients"),false);
   assert.equal((await query("Product",{id:stockProduct},k,org,{fields:["cost"]})).status,400);
   const current=await record(org,"Ingredient",ingredient);
   assert.equal((await fn("manageIngredient",{id:ingredient,expected_updated_date:current.updated_date,data:{...ingredientData,unit:"g"}})).status,409);
   const count=await fn("manageCatalogStock",{...movement,direction:"set",quantity:0,reason:"Contagem ficticia",request_id:randomUUID(),expected_updated_date:current.updated_date});assert.equal(count.status,200);
   const empty=await record(org,"Ingredient",ingredient);
   assert.equal((await fn("manageIngredient",{id:ingredient,expected_updated_date:empty.updated_date,data:{...ingredientData,unit:"g"}})).status,409);
  });
 }finally{await db.end();}
});

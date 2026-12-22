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
  const events=async id=>(await db.query("SELECT event_type,whatsapp_state FROM lab_order_events WHERE organization_id=$1 AND order_id=$2 ORDER BY event_id",[orgA,id])).rows;
  const eventTypes=async id=>(await events(id)).map(x=>x.event_type);
  const countEvents=async()=>(await db.query("SELECT count(*)::int AS n FROM lab_order_events WHERE organization_id=$1",[orgA])).rows[0].n;
  const feed=(token,query="")=>call("/api/commerce/order-events"+query,undefined,token);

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
   assert.equal(await countEvents(),1);
   assert.deepEqual(await eventTypes(order),["received"]);
   assert.equal((await call("/api/commerce/finance",undefined,a)).body.total,0);
  });
  await t.test("native kitchen preserves sequence and scopes, payment requires explicit permission",async()=>{
   assert.equal((await advance(order,"received",b)).status,403);
   assert.equal((await advance(order,"ready")).status,409);
   assert.equal((await advance(order,"received")).body.status,"preparing");
   assert.equal((await advance(order,"preparing")).body.status,"ready");
   assert.deepEqual(await events(order),[{event_type:"received",whatsapp_state:"simulated"},{event_type:"accepted",whatsapp_state:"simulated"},{event_type:"ready_for_pickup",whatsapp_state:"simulated"}]);
   assert.equal((await advance(order,"ready")).body.status,"completed");
   assert.deepEqual(await eventTypes(order),["received","accepted","ready_for_pickup","picked_up"]);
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
   assert.deepEqual(await eventTypes(d.body.order_id),["received","cancelled"]);
   assert.deepEqual(await eventTypes(table.body.order_id),["received","accepted","ready_at_table","completed_at_table"]);
   assert.ok((await events(table.body.order_id)).every(x=>x.whatsapp_state==="not_applicable"));
  });
  await t.test("native checkout and cancellation change historical stock exactly once",async()=>{
   const ingredient=randomUUID(),foreign=randomUUID();
   await insert(orgA,"Ingredient",ingredient,{name:"Farinha fictícia",unit:"kg",stock_quantity:2,active:true});
   await insert(orgB,"Ingredient",foreign,{name:"Insumo de outra empresa",unit:"kg",stock_quantity:50,active:true});
   const changeRecipe=async id=>await db.query(
    "UPDATE lab_records SET payload=jsonb_set(payload,'{recipe_ingredients}',$2::jsonb) WHERE id=$1",
    [pA,JSON.stringify([{ingredient_id:id,quantity:1.25}])]);
   const balance=async id=>(await db.query("SELECT payload->'stock_quantity' AS n FROM lab_records WHERE id=$1",[id])).rows[0].n;
   const status=async id=>(await db.query("SELECT payload->>'status' AS status FROM lab_records WHERE id=$1",[id])).rows[0].status;
   const allOrders=async()=>(await db.query("SELECT count(*)::int AS n FROM lab_records WHERE organization_id=$1 AND kind='NativeOrder'",[orgA])).rows[0].n;
   const moveRows=async id=>(await db.query("SELECT id,payload FROM lab_records WHERE organization_id=$1 AND kind='StockMovement' AND payload->>'order_id'=$2 ORDER BY payload->>'origin'",[orgA,id])).rows;
   const count=await allOrders(),beforeEvents=await countEvents();
   await changeRecipe(foreign);
   assert.equal((await checkout(payload())).status,409);
   assert.equal(await balance(foreign),50);
   assert.equal(await allOrders(),count);
   assert.equal(await countEvents(),beforeEvents);
   await changeRecipe(ingredient);
   const draft=payload(),attempts=await Promise.all([checkout(draft),checkout(draft)]);
   assert.deepEqual(attempts.map(x=>x.status),[200,200]);
   const id=attempts[0].body.order_id;
   assert.equal(attempts[1].body.order_id,id);
   assert.equal(attempts.filter(x=>x.body.duplicate===true).length,1);
   assert.equal(attempts[0].body.ticket_number,4);
   assert.equal(await allOrders(),count+1);
   assert.equal(await countEvents(),beforeEvents+1);
   assert.equal(await balance(ingredient),0.75);
   const [debit]=await moveRows(id);
   assert.equal(debit.payload.quantity,1.25);
   assert.equal(debit.payload.origin,"native_debit");
   assert.equal((await checkout(payload())).status,409);
   assert.equal(await allOrders(),count+1);
   assert.equal(await balance(ingredient),0.75);
   assert.equal((await moveRows(id)).length,1);
   const cancel={id,organization_id:orgA,action:"cancel",expected_status:"received",reason:"Cancelamento fictício"};
   assert.equal((await board(cancel,k)).status,403);
   assert.equal((await board({...cancel,organization_id:orgB},b)).status,404);
   assert.equal(await status(id),"received");
   await changeRecipe(foreign);
   const setBalance=async n=>await db.query("UPDATE lab_records SET payload=jsonb_set(jsonb_set(payload,'{active}','false'),'{stock_quantity}',to_jsonb($2::numeric)) WHERE id=$1",[ingredient,n]);
   await setBalance(100000000);
   assert.equal((await board(cancel)).status,409);
   assert.equal(await status(id),"received");
   assert.equal((await moveRows(id)).length,1);
   assert.equal(await balance(ingredient),100000000);
   assert.deepEqual(await eventTypes(id),["received"]);
   await setBalance(0.75);
   const cancellations=await Promise.all([board(cancel),board(cancel)]);
   assert.deepEqual(cancellations.map(x=>x.status).sort(),[200,409]);
   assert.equal(await status(id),"cancelled");
   assert.deepEqual(await eventTypes(id),["received","cancelled"]);
   assert.equal(await balance(ingredient),2);
   assert.equal(await balance(foreign),50);
   const history=await moveRows(id);
   assert.equal(history.length,2);
   assert.equal(history[1].payload.origin,"native_reversal");
   assert.equal(history[1].payload.reverses_movement_id,debit.id);
   assert.equal(history[1].payload.quantity,1.25);
   assert.equal((await checkout(draft)).body.duplicate,true);
   assert.equal(await balance(ingredient),2);
   // CI reuses this storefront in Chromium after the HTTP suite.
   await db.query("UPDATE lab_records SET payload=payload-'recipe_ingredients' WHERE id=$1 AND organization_id=$2",[pA,orgA]);
  });
  await t.test("delivery lifecycle, concurrent transition, autoaccept and scoped event cursor",async()=>{
   const r=await checkout({...payload(),fulfillment_type:"delivery",expected_total:28,address_street:"Rua Fictícia",address_number:"1",address_district:"Bairro Fictício"});
   assert.equal(r.status,200);
   const id=r.body.order_id;
   const attempts=await Promise.all([advance(id,"received"),advance(id,"received")]);
   assert.deepEqual(attempts.map(x=>x.status).sort(),[200,409]);
   assert.equal(attempts.find(x=>x.status===200).body.notification_status,"simulated_lab");
   assert.equal((await advance(id,"preparing")).body.status,"ready");
   assert.equal((await advance(id,"ready")).body.status,"out_for_delivery");
   assert.equal((await advance(id,"out_for_delivery")).body.status,"completed");
   assert.deepEqual(await eventTypes(id),["received","accepted","ready_for_delivery","out_for_delivery","delivered"]);
   await db.query("UPDATE lab_records SET payload=jsonb_set(payload,'{auto_accept_online_orders}','true') WHERE organization_id=$1 AND kind='StoreProfile'",[orgA]);
   try{
    const auto=await checkout(payload());assert.equal(auto.status,200);assert.equal(auto.body.status,"preparing");
    assert.deepEqual(await eventTypes(auto.body.order_id),["received","accepted"]);
   }finally{await db.query("UPDATE lab_records SET payload=payload-'auto_accept_online_orders' WHERE organization_id=$1 AND kind='StoreProfile'",[orgA]);}
   assert.equal((await feed()).status,401);
   assert.equal((await feed(b,"?organization_id="+orgA)).status,403);
   assert.deepEqual((await feed(b)).body.items,[]);
   assert.equal((await feed(a,"?after=9223372036854775808")).status,400);
   assert.equal((await feed(a,"?after=-1")).status,400);
   const all=await feed(a);assert.equal(all.status,200);
   assert.equal(all.body.items.length,await countEvents());
   assert.deepEqual(all.body.items.map(x=>x.event_id),Array.from({length:all.body.items.length},(_,i)=>String(i+1)));
   assert.ok(all.body.items.every(x=>!Object.hasOwn(x,"customer_phone")&&!Object.hasOwn(x,"customer_name")));
   assert.deepEqual((await feed(k,"?after="+all.body.next_cursor)).body.items,[]);
   const apiDb=new pg.Pool({user:"fature_lab_app",password:process.env.FATURE_LAB_APP_PASSWORD,max:1});
   const c=await apiDb.connect();
   try{
    assert.equal((await c.query("SELECT event_id FROM lab_order_events")).rowCount,0);
    await c.query("BEGIN");
    await c.query("SELECT set_config('fature.organization_id',$1,true)",[orgB]);
    assert.equal((await c.query("SELECT event_id FROM lab_order_events")).rowCount,0);
    await assert.rejects(c.query("INSERT INTO lab_order_events(organization_id,event_id,order_id,event_type,fulfillment_type,whatsapp_state) VALUES($1,99999,$2,'received','delivery','simulated')",[orgA,id]),{code:"42501"});
    await c.query("ROLLBACK");
    await assert.rejects(c.query("UPDATE lab_order_events SET whatsapp_state='not_applicable'"),{code:"42501"});
   }finally{await c.query("ROLLBACK").catch(()=>{});c.release();await apiDb.end();}
  });
  await t.test("preparation deadline is snapshotted at acceptance, scoped alert projection excludes completed orders",async()=>{
   const alerts=(token,query="")=>call("/api/commerce/order-alerts"+query,undefined,token);
   assert.equal((await alerts()).status,401);
   assert.equal((await alerts(b,"?organization_id="+orgA)).status,403);
   assert.deepEqual((await alerts(b)).body.received,[]);
   const settings=await call("/api/commerce/store-settings",undefined,a);assert.equal(settings.body.data.preparation_minutes,30);
   const config={organization_id:orgA,expected_updated_date:settings.body.updated_date,data:{...settings.body.data,preparation_minutes:12}};
   assert.equal((await call("/api/commerce/manageStoreDetails",{...config,data:{...config.data,preparation_minutes:0}},a)).status,400);
   assert.equal((await call("/api/commerce/manageStoreDetails",{...config,data:{...config.data,preparation_minutes:"12"}},a)).status,400);
   assert.equal((await call("/api/commerce/manageStoreDetails",config,k)).status,403);
   assert.equal((await call("/api/commerce/manageStoreDetails",config,a)).status,200);
   assert.equal((await call("/api/commerce/store-settings",undefined,a)).body.data.preparation_minutes,12);
   const created=await checkout(payload());assert.equal(created.status,200);const id=created.body.order_id;
   let result=await alerts(a);assert.equal(result.status,200);
   assert.equal(result.body.received[0].order_id,id);
   assert.equal(result.body.preparing.some(o=>o.order_id===id),false);
   assert.equal((await advance(id,"received")).body.status,"preparing");
   const persisted=(await db.query("SELECT payload FROM lab_records WHERE id=$1",[id])).rows[0].payload;
   assert.equal(persisted.prep_target_minutes,12);
   assert.equal(Date.parse(persisted.prep_due_at)-Date.parse(persisted.prep_started_at),12*60000);
   const fresh=await call("/api/commerce/store-settings",undefined,a);
   assert.equal((await call("/api/commerce/manageStoreDetails",{organization_id:orgA,expected_updated_date:fresh.body.updated_date,data:{...fresh.body.data,preparation_minutes:20}},a)).status,200);
   result=await alerts(k);
   assert.equal(result.body.preparing.find(o=>o.order_id===id).due_at,persisted.prep_due_at);
   assert.equal(result.body.preparing.find(o=>o.order_id===id).overdue,false);
   // Synthetic lab only: advance the fixture clock without a real 12 minute wait.
   await db.query("UPDATE lab_records SET payload=payload||$2::jsonb WHERE organization_id=$1 AND kind='NativeOrder' AND id=$3",[orgA,JSON.stringify({prep_started_at:new Date(Date.now()-13*60000).toISOString(),prep_due_at:new Date(Date.now()-60000).toISOString()}),id]);
   result=await alerts(a);const overdue=result.body.preparing.find(o=>o.order_id===id);
   assert.equal(overdue.overdue,true);assert.ok(overdue.remaining_ms<0);
   assert.ok([...result.body.received,...result.body.preparing].every(o=>!Object.hasOwn(o,"customer_phone")&&!Object.hasOwn(o,"customer_name")));
   assert.equal((await advance(id,"preparing")).body.status,"ready");
   assert.equal((await alerts(a)).body.preparing.some(o=>o.order_id===id),false);
   await db.query("UPDATE lab_records SET payload=jsonb_set(payload,'{auto_accept_online_orders}','true') WHERE organization_id=$1 AND kind='StoreProfile'",[orgA]);
   try{
    const auto=await checkout(payload());assert.equal(auto.body.status,"preparing");
    const p=(await db.query("SELECT payload FROM lab_records WHERE id=$1",[auto.body.order_id])).rows[0].payload;
    assert.equal(p.prep_target_minutes,20);
    assert.equal(Date.parse(p.prep_due_at)-Date.parse(p.prep_started_at),20*60000);
   } finally{await db.query("UPDATE lab_records SET payload=payload-'auto_accept_online_orders' WHERE organization_id=$1 AND kind='StoreProfile'",[orgA]);}
  });
  await t.test("revoked kitchen session cannot mutate commercial records",async()=>{
   assert.equal((await call("/api/team/"+kitchen.id+"/active",{active:false},a)).status,200);
   assert.equal((await advance(order,"completed")).status,401);
   assert.equal((await call("/api/commerce/orders",undefined,k)).status,401);
   assert.equal((await feed(k)).status,401);
   assert.equal((await call("/api/commerce/order-alerts",undefined,k)).status,401);
  });
  console.log("LAB_STOREFRONT="+slug);
 }finally{await db.end();}
});



import {randomUUID} from "node:crypto";
import {hashPassword,normalizedEmail,validPassword} from "./security.mjs";

const reserved=new Set(["operacao","api","health","assets","loja","login","entrar","pesquisa","mesa","admin","app","favicon","site","status","docs"]);
const allowedPermissions=["can_operate_pos","can_operate_kitchen","can_close_table","can_cancel_orders","can_adjust_items","can_change_payment"];
const exactKeys=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const validEmail=email=>email.length<=254&&/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
export function validateProvisionInput(input){
 if(!exactKeys(input,["name","slug","owner","staff"])||!exactKeys(input.owner,["email","password"]))throw Error("Dados de provisionamento inválidos.");
 const name=typeof input.name==="string"?input.name.trim():"";
 const slug=typeof input.slug==="string"?input.slug.trim().toLowerCase():"";
 if(name.length<2||name.length>100||!(/^[a-z0-9][a-z0-9-]{2,59}$/).test(slug)||reserved.has(slug))throw Error("Nome ou link da loja inválido.");
 const staff=input.staff??[];
 if(!Array.isArray(staff)||staff.length>20)throw Error("Equipe inválida.");
 const accounts=[{...input.owner,role:"owner"},...staff.map(s=>{
  if(!exactKeys(s,["email","password","can_read_orders","permissions"])||typeof s.can_read_orders!=="boolean"||!exactKeys(s.permissions,allowedPermissions)||Object.values(s.permissions).some(v=>typeof v!=="boolean"))throw Error("Permissões de equipe inválidas.");
  return {...s,role:"staff"};
 })].map(a=>{
  const email=normalizedEmail(a.email);
  if(!validEmail(email)||!validPassword(a.password))throw Error("E-mail ou senha inválidos.");
  return {email,password:a.password,role:a.role,canRead:a.role==="owner"||a.can_read_orders===true,permissions:a.role==="owner"?{}:{...a.permissions}};
 });
 if(new Set(accounts.map(a=>a.email)).size!==accounts.length)throw Error("E-mails duplicados.");
 return {name,slug,accounts};
}

// Starts empty: no legacy imports, orders, payments, catalog, or external calls.
// Administrative caller only; the ordinary HTTP API never receives the admin pool.
export async function provisionTenant(pool,input){
 const {name,slug,accounts}=validateProvisionInput(input);
 const prepared=[];
 for(const a of accounts)prepared.push({id:randomUUID(),email:a.email,role:a.role,canRead:a.canRead,permissions:a.permissions,hash:await hashPassword(a.password)});
 const org=randomUUID(),store=randomUUID();
 const profile={slug,public_slug:slug,display_name:name,business_vertical:"food",service_booking_enabled:false,is_open:false,accept_delivery:true,accept_pickup:true,accept_dine_in:true,delivery_fee_default:0,delivery_fee_mode:"fixed",min_order_value:0,payment_methods:["PIX","Dinheiro"],show_whatsapp_button:false,show_whatsapp_after_order:false,whatsapp_number:"",show_order_notes:true,enforce_opening_hours:false,business_timezone:"America/Fortaleza",primary_color:"#166534",accent_color:"#166534"};
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,1))",[slug]);
  await c.query("INSERT INTO organizations(id,name) VALUES($1,$2)",[org,name]);
  for(const a of prepared)await c.query("INSERT INTO accounts(id,organization_id,email,password_hash,access_role,active,can_read_orders,permissions) VALUES($1,$2,$3,$4,$5,true,$6,$7::jsonb)",[a.id,org,a.email,a.hash,a.role,a.canRead,JSON.stringify(a.permissions)]);
  await c.query("INSERT INTO lab_store_directory(slug,organization_id) VALUES($1,$2)",[slug,org]);
  await c.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,'StoreProfile',$3::jsonb)",[store,org,JSON.stringify(profile)]);
  const result=await c.query("COMMIT");if(result.command!=="COMMIT")throw Error("Provisionamento não confirmado.");
  return {organization_id:org,store_id:store,slug,owner_id:prepared[0].id,staff_ids:prepared.slice(1).map(a=>a.id)};
 }catch(e){try{await c.query("ROLLBACK");}catch{}if(e.code==="23505")throw Error("E-mail ou link da loja já está reservado.");throw e;}
 finally{c.release();}
}

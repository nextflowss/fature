import {randomUUID,randomBytes} from "node:crypto";
import pg from "pg";
import {assertLab,hashPassword} from "../src/security.mjs";
assertLab(process.env,"fature_lab_admin");
const db=new pg.Pool({max:1});const org=randomUUID(),product=randomUUID(),password=randomBytes(24).toString("hex"),hash=await hashPassword(password);
const owner={id:randomUUID(),email:randomUUID()+"@example.test"},staff={id:randomUUID(),email:randomUUID()+"@example.test"};
try{
 await db.query("INSERT INTO organizations(id,name) VALUES($1,'Operacao ficticia browser')",[org]);
 for(const a of [owner,staff])await db.query("INSERT INTO accounts(id,organization_id,email,password_hash,access_role,active,can_read_orders,permissions) VALUES($1,$2,$3,$4,$5,true,true,$6::jsonb)",[a.id,org,a.email,hash,a===owner?"owner":"staff",JSON.stringify(a===owner?{}:{can_operate_pos:true})]);
 for(const [kind,id,payload] of [["StoreProfile",randomUUID(),{display_name:"Faturê Lab Operador",delivery_fee_default:5,delivery_fee_mode:"fixed",business_vertical:"food",is_open:true,accept_pickup:true,accept_delivery:true,payment_methods:["PIX"],preparation_minutes:30}],["Product",product,{name:"Lanche Operador",price:20,active:true,available:true,sort_order:1}]])await db.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb)",[id,org,kind,JSON.stringify(payload)]);
 // CI redirects stdout to a private temporary file; never prints or uploads it.
 process.stdout.write(JSON.stringify({org,product,owner,staff,password}));
}finally{await db.end();}


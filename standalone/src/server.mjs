import Fastify from "fastify";
import pg from "pg";
import {registerCommerce} from "./commerce.mjs";
import {registerWeb} from "./web.mjs";
import {registerOperator} from "./operator.mjs";
import {registerStock} from "./stock.mjs";
import {assertLab,hashPassword,newToken,normalizedEmail,tokenHash,validPassword,verifyPassword} from "./security.mjs";
assertLab(process.env,"fature_lab_app");
const pool=new pg.Pool({max:8,connectionTimeoutMillis:4000,options:"-c statement_timeout=8000 -c lock_timeout=6000"});
const app=Fastify({logger:false,bodyLimit:8192,requestTimeout:15000});
class Denied extends Error{constructor(status,message){super(message);this.status=status;}}
const unauthorized=()=>new Denied(401,"Sessão inválida ou expirada.");
const forbidden=()=>new Denied(403,"Acesso não autorizado.");
const notFound=()=>new Denied(404,"Registro não encontrado.");
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dummy=await hashPassword(newToken());
const publicAccount=a=>({id:a.id,email:a.email,organization_id:a.organization_id,access_role:a.access_role,can_read_orders:a.access_role==="owner"||a.can_read_orders===true});
async function tx(fn){
 const c=await pool.connect();
 try{await c.query("BEGIN");const value=await fn(c);const committed=await c.query("COMMIT");if(committed.command!=="COMMIT")throw Error("Transaction did not commit");return value;}
 catch(e){try{await c.query("ROLLBACK");}catch{}throw e;}
 finally{c.release();}
}
function readToken(req){
 const h=req.headers.authorization;
 if(typeof h!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(h))throw unauthorized();
 return tokenHash(h.slice(7));
}
// All protected requests lock the immutable account before checking the session.
// Deactivation and login use the same row lock; no cached role or tenant claim.
async function authorized(req,fn){
 const hash=readToken(req);
 return tx(async c=>{
  const lookup=await c.query("SELECT account_id FROM sessions WHERE token_hash=$1",[hash]);
  if(lookup.rowCount!==1)throw unauthorized();
  const account=(await c.query("SELECT id,organization_id,email,access_role,active,can_read_orders,permissions FROM accounts WHERE id=$1 FOR UPDATE",[lookup.rows[0].account_id])).rows[0];
  if(!account?.active)throw unauthorized();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[account.organization_id])).rowCount)throw unauthorized();
  const valid=await c.query("SELECT 1 FROM sessions WHERE token_hash=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()",[hash,account.id]);
  if(valid.rowCount!==1)throw unauthorized();
  await c.query("SELECT set_config('fature.organization_id',$1,true)",[account.organization_id]);
  return fn(c,account,hash);
 });
}
app.addHook("onSend",async (_req,reply,payload)=>{
 reply.header("Cache-Control","no-store");
 reply.header("X-Content-Type-Options","nosniff");
 return payload;
});
app.setErrorHandler((err,_req,reply)=>{
 const code=err instanceof Denied?err.status:err.statusCode===413?413:err.statusCode===400?400:500;
 if(code===500)console.error("fature_lab_request_failed");
 reply.code(code).send({error:err instanceof Denied?err.message:code===400?"Requisição inválida.":code===413?"Requisição excede o limite.":"Serviço indisponível."});
});
app.get("/health",async()=>{await pool.query("SELECT 1");return {ok:true,runtime:"lab",database:"postgresql"};});
app.post("/api/session/login",async req=>{
 const email=normalizedEmail(req.body?.email),password=req.body?.password;
 if(email.length>254||!email.includes("@")||!validPassword(password))throw unauthorized();
 return tx(async c=>{
  const a=(await c.query("SELECT id,organization_id,email,password_hash,access_role,active,can_read_orders FROM accounts WHERE email=$1 FOR UPDATE",[email])).rows[0];
  const matches=await verifyPassword(password,a?.password_hash??dummy);
  if(!a?.active||!matches)throw unauthorized();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[a.organization_id])).rowCount)throw unauthorized();
  const token=newToken();
  await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",[tokenHash(token),a.id]);
  return {token,account:publicAccount(a)};
 });
});
app.get("/api/session/me",req=>authorized(req,async (_c,a)=>publicAccount(a)));
app.post("/api/session/logout",req=>authorized(req,async(c,_a,hash)=>{
 await c.query("UPDATE sessions SET revoked_at=clock_timestamp() WHERE token_hash=$1 AND revoked_at IS NULL",[hash]);
 return {ok:true};
}));
app.get("/api/orders",req=>authorized(req,async(c,a)=>{
 if(a.access_role!=="owner"&&a.can_read_orders!==true)throw forbidden();
 if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
 const r=await c.query("SELECT id,organization_id,total_cents,status FROM lab_orders WHERE organization_id=$1 ORDER BY id LIMIT 100",[a.organization_id]);
 return {items:r.rows};
}));
app.get("/api/team",req=>authorized(req,async(c,a)=>{
 if(a.access_role!=="owner")throw forbidden();
 const rows=await c.query("SELECT id,email,active,can_read_orders,permissions FROM accounts WHERE organization_id=$1 AND access_role='staff' ORDER BY email,id LIMIT 501",[a.organization_id]);
 if(rows.rowCount>500)throw new Denied(409,"Limite de equipe excedido. Contate o suporte.");
 return {items:rows.rows};
}));
app.post("/api/team/:id/active",req=>authorized(req,async(c,a)=>{
 if(a.access_role!=="owner")throw forbidden();
 if(!uuid.test(req.params.id)||typeof req.body?.active!=="boolean")throw new Denied(400,"Dados inválidos.");
 const target=(await c.query("SELECT id,active FROM accounts WHERE id=$1 AND organization_id=$2 AND access_role='staff' FOR UPDATE",[req.params.id,a.organization_id])).rows[0];
 if(!target)throw notFound();
 await c.query("UPDATE accounts SET active=$2 WHERE id=$1",[target.id,req.body.active]);
 // Old tokens remain revoked when the same account is reactivated.
 if(!req.body.active)await c.query("UPDATE sessions SET revoked_at=clock_timestamp() WHERE account_id=$1 AND revoked_at IS NULL",[target.id]);
 return {ok:true,id:target.id,active:req.body.active};
}));
await registerCommerce(app,{tx,authorized,Denied,forbidden,notFound});
await registerOperator(app,{authorized,Denied,forbidden,notFound});
await registerStock(app,{authorized,Denied,forbidden,notFound});
await registerWeb(app);
app.addHook("onClose",async()=>pool.end());
await app.listen({host:"0.0.0.0",port:8080});
for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>app.close().catch(()=>{process.exitCode=1;}));

import {createServer, type IncomingMessage, type ServerResponse} from "node:http";
import {readInstances} from "./config.ts";
import {acceptUazapiWebhook} from "./gateway.ts";
import {createPool,PostgresInbox} from "./postgres.ts";

const instances=readInstances(process.env.SOFIA_INSTANCES_JSON);
const pool=createPool(process.env.DATABASE_URL||"");
const store=new PostgresInbox(pool);
const port=Number(process.env.PORT||8080);
if(!Number.isInteger(port)||port<1||port>65535)throw Error("INVALID_PORT");
const MAX_BYTES=65536;

async function readJson(req:IncomingMessage):Promise<unknown>{
 let bytes=0;const chunks:Buffer[]=[];
 for await(const chunk of req){
  const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
  bytes+=b.length;
  if(bytes>MAX_BYTES)throw Error("PAYLOAD_TOO_LARGE");
  chunks.push(b);
 }
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function reply(res:ServerResponse,status:number,body:unknown){
 res.writeHead(status,{"content-type":"application/json; charset=utf-8",
  "cache-control":"no-store","x-content-type-options":"nosniff"});
 res.end(JSON.stringify(body));
}
const server=createServer(async(req,res)=>{
 if(req.method==="GET"&&req.url==="/healthz"){
  reply(res,200,{ok:true});return;
 }
 const path=(req.url||"").match(/^\/webhooks\/uazapi\/([A-Za-z0-9_-]{2,80})$/);
 if(req.method!=="POST"||!path){
  reply(res,404,{ok:false,error:"NOT_FOUND"});return;
 }
 if(!String(req.headers["content-type"]||"").includes("application/json")){
  reply(res,415,{ok:false,error:"JSON_REQUIRED"});return;
 }
 const id=path[1];
 try{
  const body=await readJson(req);
  const result=await acceptUazapiWebhook(instances.get(id),body,store);
  reply(res,result.status,result.body);
 }catch(e){
  reply(res,e instanceof Error&&e.message==="PAYLOAD_TOO_LARGE"?413:400,
   {ok:false,error:"INVALID_REQUEST"});
 }
});
server.listen(port,()=>{console.log("sofia_bridge_listening",port);});
process.on("SIGTERM",()=>{server.close(()=>void pool.end());});

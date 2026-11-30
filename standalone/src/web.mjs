import {readFile} from "node:fs/promises";
const root=new URL("../web-dist/",import.meta.url);
const mime={js:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8"};
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
export async function registerWeb(app){
 const index=await readFile(new URL("standalone/web/index.html",root));
 const page=(_req,reply)=>reply.header("Content-Security-Policy",csp).type("text/html; charset=utf-8").send(index);
 app.get("/",page);app.get("/:slug",page);app.get("/:slug/mesa",page);
 app.get("/assets/:filename",async(req,reply)=>{
  const file=req.params.filename;
  if(!/^[a-zA-Z0-9_-]+\.(js|css)$/.test(file))return reply.code(404).send();
  try{return reply.type(mime[file.split(".").pop()]).send(await readFile(new URL("assets/"+file,root)));}
  catch{return reply.code(404).send();}
 });
}

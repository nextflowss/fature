import {readdirSync,readFileSync} from "node:fs";
import {join,relative} from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):e.isFile()?[join(dir,e.name)]:[]);}
const schemaFiles=walk(join(root,"base44/entities")).filter(f=>/\.jsonc?$/.test(f));
const functionFiles=walk(join(root,"base44/functions")).filter(f=>/\/entry\.ts$/.test(f.replaceAll("\\","/")));
const sourceFiles=walk(join(root,"src")).filter(f=>/\.(jsx?|mjs|tsx?)$/.test(f));
const buckets={sdk:[],entities:[],functions:[],auth:[],integrations:[],realtime:[]};
for(const file of sourceFiles){
 const source=readFileSync(file,"utf8"),path=relative(root,file).replaceAll("\\","/");
 for(const [key,re] of Object.entries({sdk:/@base44\/sdk|base44Client/,entities:/\.entities\b/,functions:/\.functions\.invoke\b/,auth:/\.auth\b/,integrations:/\.integrations\b/,realtime:/\.subscribe\s*\(/})){
  if(re.test(source))buckets[key].push(path);
 }
}
console.log(JSON.stringify({kind:"static inventory; dynamic consumers require review",schema_files:schemaFiles.map(f=>relative(root,f)),backend_entries:functionFiles.map(f=>relative(root,f)),frontend:buckets,counts:{schema_files:schemaFiles.length,backend_entries:functionFiles.length,frontend_files:sourceFiles.length,...Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,v.length]))}},null,2));

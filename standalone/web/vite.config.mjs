import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import {resolve} from "node:path";
export default defineConfig({
 root:process.cwd(),plugins:[react(),{name:"fature-native-runtime-only",generateBundle(_options,bundle){
  for(const item of Object.values(bundle))if(item.type==="chunk")for(const id of Object.keys(item.modules)){
   const normalized=id.replaceAll("\\","/");
   if(normalized.includes("/node_modules/@base44/")||/\/src\/api\/base44Client(?:\.js)?$/.test(normalized))throw Error("Legacy SDK included in standalone bundle: "+normalized);
  }
 }}],
 resolve:{alias:[{find:/^@\/api\/base44Client(?:\.js)?$/,replacement:resolve("standalone/web/client.mjs")},{find:"@",replacement:resolve("src")}]},
 build:{outDir:"standalone/web-dist",emptyOutDir:true,rollupOptions:{input:resolve("standalone/web/index.html")}}
});

import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import {resolve} from "node:path";
export default defineConfig({
 root:process.cwd(),plugins:[react()],
 resolve:{alias:[{find:/^@\/api\/base44Client(?:\.js)?$/,replacement:resolve("standalone/web/client.mjs")},{find:"@",replacement:resolve("src")}]},
 build:{outDir:"standalone/web-dist",emptyOutDir:true,rollupOptions:{input:resolve("standalone/web/index.html")}}
});

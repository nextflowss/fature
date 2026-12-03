import {randomBytes} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
const path=new URL("../.env.lab",import.meta.url);
try{
 const existing=readFileSync(path,"utf8");
 const a=existing.match(/^FATURE_LAB_DB_PASSWORD=([a-f0-9]{64})$/m)?.[1],b=existing.match(/^FATURE_LAB_APP_PASSWORD=([a-f0-9]{64})$/m)?.[1];
 if(!a||!b||a===b)throw new Error("Invalid lab-only env; existing file not changed");
 console.log("Lab secrets already present; preserved.");
}catch(e){
 if(e.code!=="ENOENT")throw e;
 const value="FATURE_LAB_DB_PASSWORD="+randomBytes(32).toString("hex")+"\nFATURE_LAB_APP_PASSWORD="+randomBytes(32).toString("hex")+"\n";
 writeFileSync(path,value,{flag:"wx",mode:0o600});
 console.log("Generated local lab-only secrets. Values not printed.");
}

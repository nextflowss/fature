import pg from "pg";
import {assertLab} from "./security.mjs";
import {provisionTenant,provisionStaff,resetAccountPassword} from "./provision.mjs";

// Intentionally lab-only. stdin avoids passwords in process arguments/logs.
assertLab(process.env,"fature_lab_admin");
const chunks=[];let size=0;
try{
 for await(const chunk of process.stdin){size+=chunk.length;if(size>16384)throw Error("Input too large");chunks.push(chunk);}
 const commands={"create-company":provisionTenant,"create-staff":provisionStaff,"reset-password":resetAccountPassword};
 const command=process.argv[2]??"create-company";
 if(!Object.hasOwn(commands,command)||process.argv.length>3)throw Error("Comando inválido");
 const input=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 const pool=new pg.Pool({max:1,connectionTimeoutMillis:4000,options:"-c statement_timeout=8000 -c lock_timeout=6000"});
 try{const result=await commands[command](pool,input);process.stdout.write(JSON.stringify(result)+"\n");}
 finally{await pool.end();}
}catch{console.error("Provisionamento recusado. Verifique os dados, o ambiente isolado e a unicidade de e-mail/link.");process.exitCode=1;}

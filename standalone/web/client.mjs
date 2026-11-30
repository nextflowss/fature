// Adapter for the reviewed storefront only. No SDK or remote fallback.
const allowed=new Set(["getPublicMenu","createNativeOrder"]);
export const base44={functions:{invoke:async(name,body)=>{
 if(!allowed.has(name))throw Error("Função ainda não migrada ao laboratório.");
 const r=await fetch("/api/public/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),credentials:"omit"});
 const data=await r.json();
 if(!r.ok){const error=Error(data.error||"Operação não concluída.");error.response={data,status:r.status};throw error;}
 return {data};
}}};

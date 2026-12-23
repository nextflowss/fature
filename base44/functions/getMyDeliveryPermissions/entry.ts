import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {permissionsForMembership} from "./teamPermissions.mjs";
import {resolveTenantAccess} from "./tenantAccess.mjs";
export default async function(req:Request):Promise<Response>{
  if(req.method!=="POST")return Response.json({error:"Método não permitido."},{status:405});
  try{
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return Response.json({error:"Autenticação necessária."},{status:401});
    const raw=await req.text();
    if(raw.length>2000)return Response.json({error:"Consulta inválida."},{status:413});
    let b:any;
    try{b=JSON.parse(raw||"{}");}catch{return Response.json({error:"Dados inválidos."},{status:400});}
    const org=String(b.organization_id||"").trim();
    if(!org||org.length>120)return Response.json({error:"Empresa não informada."},{status:400});
    if(user.role==="admin")return Response.json({ok:true,permissions:permissionsForMembership(null,true),role:"admin",organization_id:org});
    const access=await resolveTenantAccess(base44.asServiceRole.entities,user,org);
    if(!access)return Response.json({error:"Acesso negado a esta empresa."},{status:403});
    const membership=access.membership;
    return Response.json({ok:true,organization_id:org,role:membership.access_role==="owner"?"owner":membership.staff_role||"staff",
      permissions:permissionsForMembership(membership,false)});
  }catch{
    console.error("get_my_delivery_permissions_failed");
    return Response.json({error:"Não foi possível verificar as permissões."},{status:500});
  }
}

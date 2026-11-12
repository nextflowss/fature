import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {permissionsForMembership} from "./teamPermissions.mjs";
const rows=r=>Array.isArray(r)?r:Array.isArray(r?.items)?r.items:[];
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
    const email=String(user.email||"").trim().toLowerCase();
    if(!email)return Response.json({error:"E-mail não identificado."},{status:403});
    const memberships=rows(await base44.asServiceRole.entities.TenantMembership.filter({
      organization_id:org,user_email:email,active:true,
    },{limit:4}));
    if(memberships.length!==1 || !["owner","staff"].includes(memberships[0].access_role))
      return Response.json({error:"Acesso negado a esta empresa."},{status:403});
    const membership=memberships[0];
    return Response.json({ok:true,organization_id:org,role:membership.access_role==="owner"?"owner":membership.staff_role||"staff",
      permissions:permissionsForMembership(membership,false)});
  }catch(error){
    console.error("get_my_delivery_permissions_failed",error);
    return Response.json({error:"Não foi possível verificar as permissões."},{status:500});
  }
}

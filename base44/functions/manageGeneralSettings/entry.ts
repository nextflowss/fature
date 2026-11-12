import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const FLAG_DEFAULTS={
  show_whatsapp_button:true,show_order_notes:true,
  show_delivery_fee_on_menu:true,require_delivery_minimum:true,
  auto_accept_online_orders:false,show_whatsapp_after_order:true,
  require_table_phone:false,
};
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
export default async function(req:Request):Promise<Response>{
  if(req.method!=="POST")return fail("Método não permitido.",405);
  try{
    const b44=createClientFromRequest(req);
    const user=await b44.auth.me().catch(()=>null);
    if(!user)return fail("Faça login para alterar as configurações.",401);
    const raw=await req.text();
    if(!raw||raw.length>4000)return fail("Solicitação inválida.",413);
    let b:any;
    try{b=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
    const org=String(b.organization_id||"").trim(),expected=String(b.expected_updated_date||"").trim();
    if(!org||org.length>120||!expected)return fail("Empresa ou versão ausentes.");
    if(user.role!=="admin"){
      const owner=rows(await b44.asServiceRole.entities.TenantMembership.filter({
        organization_id:org,user_email:String(user.email||"").toLowerCase(),access_role:"owner",active:true
      },{limit:2}));
      if(owner.length!==1)return fail("Apenas o proprietário pode alterar as regras gerais.",403);
    }
    const flags=b.flags;
    if(!flags||typeof flags!=="object"||Array.isArray(flags))return fail("Flags inválidas.");
    if(Object.keys(flags).length!==Object.keys(FLAG_DEFAULTS).length||
      Object.keys(flags).some(key=>!(key in FLAG_DEFAULTS)||typeof flags[key]!=="boolean"))
      return fail("Envie somente as opções permitidas, marcadas ou desmarcadas.");
    const found=rows(await b44.asServiceRole.entities.StoreProfile.filter({organization_id:org},{limit:2}));
    if(found.length!==1)return fail("Loja não encontrada nesta empresa.",404);
    const profile=found[0];
    if(profile.updated_date!==expected)return fail("As configurações foram modificadas em outra sessão. Atualize.",409);
    const result=await b44.asServiceRole.entities.StoreProfile.updateMany(
      {id:profile.id,organization_id:org,updated_date:expected},{$set:flags}
    );
    if(result.updated!==1)return fail("Outra pessoa modificou as configurações. Recarregue.",409);
    return Response.json({ok:true,flags});
  }catch(error){
    console.error("manage_general_settings_failed",error);
    return fail("Não foi possível salvar as regras gerais.",500);
  }
}

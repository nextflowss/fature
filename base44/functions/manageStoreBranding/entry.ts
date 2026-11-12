import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";

const colorKeys=[
  "primary_color","accent_color","header_background_color","header_text_color",
  "logo_background_color","category_background_color","category_text_color",
  "welcome_background_color","welcome_text_color","page_background_color",
];
const imageKeys=["logo_url","banner_url","page_background_url"];
const fail=(message,status=400)=>Response.json({ok:false,error:message},{status});
const rows=r=>Array.isArray(r)?r:(Array.isArray(r?.items)?r.items:[]);
const color=/^#[0-9a-fA-F]{6}$/;
function cleanPublicImage(raw:unknown):string|null{
  if(typeof raw!=="string"||raw.length>2048)return null;
  const text=raw.trim();
  if(!text)return "";
  try{
    const u=new URL(text);
    if(u.protocol!=="https:"||!u.hostname||u.username||u.password||/[\\)"'\s]/.test(text))return null;
    return u.toString();
  }catch{return null;}
}
export default async function(req:Request):Promise<Response>{
  if(req.method!=="POST")return fail("Método não permitido.",405);
  try{
    const client=createClientFromRequest(req);
    const user=await client.auth.me().catch(()=>null);
    if(!user)return fail("Faça login para configurar a aparência.",401);
    const raw=await req.text();
    if(!raw||raw.length>12000)return fail("Solicitação inválida ou muito grande.",413);
    let body:any;
    try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
    if(!body||typeof body!=="object"||Array.isArray(body))return fail("Formato inválido.");
    const organization=String(body.organization_id||"").trim();
    const expected=String(body.expected_updated_date||"").trim();
    if(!organization||organization.length>120||!expected||expected.length>120)return fail("Loja ou revisão não informada.");
    // Only an application administrator or the owner of THIS organization can update storefront design.
    if(user.role!=="admin"){
      const email=String(user.email||"").trim().toLowerCase();
      if(!email)return fail("Usuário sem e-mail.",403);
      const result=await client.asServiceRole.entities.TenantMembership.filter(
        {organization_id:organization,user_email:email,access_role:"owner",active:true},{limit:2}
      );
      if(rows(result).length<1)return fail("Apenas o responsável pela empresa pode personalizar a loja.",403);
    }
    const profiles=rows(await client.asServiceRole.entities.StoreProfile.filter({organization_id:organization},{limit:2}));
    if(profiles.length!==1)return fail("Perfil de loja não encontrado para esta empresa.",404);
    const profile=profiles[0];
    if(profile.updated_date!==expected)return fail("A loja foi modificada por outra sessão. Atualize antes de salvar.",409);
    const design=body.design;
    if(!design||typeof design!=="object"||Array.isArray(design))return fail("Configuração de design inválida.");
    const allowed=new Set([...colorKeys,...imageKeys,"logo_background_mode","menu_layout","welcome_message"]);
    if(Object.keys(design).some(key=>!allowed.has(key)))return fail("Foi enviado um campo de design não permitido.");
    for(const key of colorKeys){
      if(typeof design[key]!=="string"||!color.test(design[key]))return fail("Informe uma cor hexadecimal válida em "+key+".");
    }
    if(!["transparent","solid"].includes(design.logo_background_mode))return fail("Escolha a exibição correta do logotipo.");
    if(!["list","grid"].includes(design.menu_layout))return fail("Escolha um dos dois layouts disponíveis.");
    const message=String(design.welcome_message||"").trim();
    if(message.length>180)return fail("Mensagem de boas-vindas longa demais.");
    const images:Record<string,string>={};
    for(const key of imageKeys){
      const url=cleanPublicImage(design[key]??"");
      if(url===null)return fail("Imagem inválida em "+key+". Envie uma foto ou logo HTTPS.");
      images[key]=url;
    }
    const patch={
      ...Object.fromEntries(colorKeys.map(key=>[key,design[key].toLowerCase()])),
      ...images,logo_background_mode:design.logo_background_mode,menu_layout:design.menu_layout,
      welcome_message:message,
    };
    const result=await client.asServiceRole.entities.StoreProfile.updateMany(
      {id:profile.id,organization_id:organization,updated_date:expected},{$set:patch}
    );
    if(result.updated!==1)return fail("A loja foi atualizada por outra pessoa. Recarregue e tente novamente.",409);
    return Response.json({ok:true,design:patch});
  }catch(error){
    console.error("manageStoreBranding_failed",error);
    return fail("Falha ao salvar a aparência da loja. Tente novamente.",500);
  }
}

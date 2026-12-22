import {validPreparationMinutes} from "../../src/preparation.mjs";
import {tenantOwnerAuthorized} from "./tenantAccess.mjs";
import {createClientFromRequest} from "../../src/provider.mjs";
import {validPublicSlug} from "./availabilityRules.mjs";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const businessTypes=new Set(["food","retail","services"]);
const paymentsAllowed=new Set(["PIX","Dinheiro","Cartão","Cartão de crédito","Cartão de débito"]);
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
const clean=(v,max)=>String(v??"").trim().slice(0,max);
const positiveMoney=v=>{const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=100000?Math.round(n*100)/100:null;};
const fields=["display_name","phone","whatsapp_number","document","address_street","address_number",
  "address_district","address_city","address_postal_code","estimated_delivery_time"];
export default async function(req        )                  {
  if(req.method!=="POST")return fail("Método não permitido.",405);
  try{
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return fail("Faça login para alterar os dados da loja.",401);
    const raw=await req.text();
    if(!raw||raw.length>7000)return fail("Solicitação inválida.",413);
    let body    ;
    try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
    const org=clean(body.organization_id,120);
    const expected=clean(body.expected_updated_date,120);
    if(!org)return fail("Empresa não informada.");
    if(!await tenantOwnerAuthorized(base44,user,org))return fail("Somente o proprietário desta empresa pode editar os dados.",403);
    const data=body.data;
    if(!data||typeof data!=="object"||Array.isArray(data))return fail("Dados inválidos.");
    const accepted=new Set([...fields,"public_slug","min_order_value","delivery_fee_default","primary_color",
      "is_open","accept_delivery","accept_pickup","accept_dine_in","business_vertical","service_booking_enabled","payment_methods","preparation_minutes"]);
    if(Object.keys(data).some(key=>!accepted.has(key)))return fail("Campo não autorizado.");
    const slug=clean(data.public_slug,100).toLowerCase();
    if(!validPublicSlug(slug))return fail("Link curto inválido ou reservado.");
    const patch    ={};
    for(const key of fields){
      if(typeof data[key]!=="string")return fail("Campo de texto inválido: "+key);
      patch[key]=clean(data[key],key==="display_name"?100:key==="estimated_delivery_time"?50:250);
    }
    if(!patch.display_name||patch.display_name.length<2)return fail("Informe o nome da empresa.");
    const digits=v=>v.replace(/\D/g,"");
    if((patch.phone&&digits(patch.phone).length<10)||(patch.whatsapp_number&&digits(patch.whatsapp_number).length<10))
      return fail("Informe um telefone ou WhatsApp com DDD.");
    if(patch.document&&![11,14].includes(digits(patch.document).length))return fail("CPF/CNPJ inválido.");
    if(typeof data.primary_color!=="string"||!/^#[0-9a-fA-F]{6}$/.test(data.primary_color))
      return fail("Cor principal inválida.");
    patch.primary_color=data.primary_color;
    const min=positiveMoney(data.min_order_value);
    const fee=data.delivery_fee_default===null||data.delivery_fee_default===""?null:positiveMoney(data.delivery_fee_default);
    if(min===null||(fee!==null&&fee>1000)||
      (fee===null&&data.delivery_fee_default!==null&&data.delivery_fee_default!==""))return fail("Verifique o pedido mínimo e a taxa padrão.");
    patch.min_order_value=min;patch.delivery_fee_default=fee;
    for(const key of ["is_open","accept_delivery","accept_pickup","accept_dine_in"]){
      if(typeof data[key]!=="boolean")return fail("Opção de funcionamento inválida.");
      patch[key]=data[key];
    }
    if(!businessTypes.has(data.business_vertical))return fail("Escolha Alimentação, Produtos ou Serviços.");
    if(typeof data.service_booking_enabled!=="boolean")return fail("Configuração de serviços inválida.");
    if(!Array.isArray(data.payment_methods)||data.payment_methods.length>5||
       data.payment_methods.some(x=>!paymentsAllowed.has(x))||new Set(data.payment_methods).size!==data.payment_methods.length)
      return fail("Formas de pagamento inválidas.");
    if(Object.hasOwn(data,"preparation_minutes")){
      if(!validPreparationMinutes(data.preparation_minutes))return fail("Informe um tempo de preparo inteiro entre 1 e 240 minutos.");
      patch.preparation_minutes=data.preparation_minutes;
    }
    patch.business_vertical=data.business_vertical;
    patch.service_booking_enabled=data.service_booking_enabled;
    patch.payment_methods=data.payment_methods;
    patch.public_slug=slug;
    const client=base44.asServiceRole;
    const profiles=rows(await client.entities.StoreProfile.filter({organization_id:org},{limit:2}));
    if(profiles.length>1)return fail("Perfis de loja duplicados. Contate o suporte.",409);
    const old=profiles[0]||null;
    if(old&&old.updated_date!==expected)return fail("A loja foi atualizada em outra sessão. Recarregue.",409);
    // A short public URL cannot belong to another company, even as an old alias.
    const [names,legacy,aliases]=await Promise.all([
      client.entities.StoreProfile.filter({public_slug:slug},{limit:3}),
      client.entities.StoreProfile.filter({slug},{limit:3}),
      client.entities.StoreProfile.filter({legacy_slugs:{$in:[slug]}},{limit:3})
    ]);
    if([...rows(names),...rows(legacy),...rows(aliases)].some(profile=>profile.id!==old?.id))
      return fail("Este link já pertence a outra empresa.",409);
    if(old){
      const res=await client.entities.StoreProfile.updateMany(
        {id:old.id,organization_id:org,updated_date:expected},{$set:patch}
      );
      if(res.updated!==1)return fail("Configurações alteradas por outra pessoa. Recarregue.",409);
      return Response.json({ok:true,updated:true});
    }
    const newProfile=await client.entities.StoreProfile.create({organization_id:org,slug,...patch});
    return Response.json({ok:true,created:true,id:newProfile.id});
  }catch(error){
    console.error("manage_store_details_failed",error);
    return fail("Não foi possível salvar os dados da loja.",500);
  }
}


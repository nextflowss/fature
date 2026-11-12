import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
const norm=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const clean=(value,max=130)=>String(value??"").trim().slice(0,max);
const readAmount=value=>{
  const n=Number(value);
  return Number.isFinite(n)&&n>=0&&n<=1000?Math.round(n*100)/100:null;
};
export default async function(req:Request):Promise<Response>{
  if(req.method!=="POST")return fail("Método não permitido.",405);
  try{
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return fail("Entre na sua conta.",401);
    const raw=await req.text();
    if(!raw||raw.length>6000)return fail("Solicitação inválida.",413);
    let body:any;
    try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
    const action=String(body.action||"");
    const org=clean(body.organization_id,120);
    if(!org||!["list","create","update","toggle","set_mode"].includes(action))return fail("Ação inválida.");
    if(user.role!=="admin"){
      const own=rows(await base44.asServiceRole.entities.TenantMembership.filter({
        organization_id:org,user_email:String(user.email||"").toLowerCase(),access_role:"owner",active:true
      },{limit:2}));
      if(own.length!==1)return fail("Somente o proprietário pode definir taxas de entrega.",403);
    }
    const entity=base44.asServiceRole.entities.DeliveryZone;
    if(action==="set_mode"){
      const mode=String(body.mode||"");
      if(!["fixed","zone"].includes(mode))return fail("Escolha taxa fixa ou taxa por bairro.");
      const profiles=rows(await base44.asServiceRole.entities.StoreProfile.filter({organization_id:org},{limit:2}));
      if(profiles.length!==1)return fail("Loja não encontrada.",404);
      const profile=profiles[0];
      if(String(body.expected_updated_date||"")!==profile.updated_date)return fail("Configurações modificadas por outra sessão. Atualize.",409);
      if(mode==="zone"){
        const enabled=rows(await entity.filter({organization_id:org,active:true},{limit:300}));
        if(enabled.length===0)return fail("Cadastre e ative pelo menos um bairro antes de escolher taxa por bairro.",409);
      }
      const saved=await base44.asServiceRole.entities.StoreProfile.updateMany(
        {id:profile.id,organization_id:org,updated_date:profile.updated_date},{$set:{delivery_fee_mode:mode}}
      );
      if(saved.updated!==1)return fail("O modo de entrega foi alterado. Atualize e tente novamente.",409);
      return Response.json({ok:true,mode});
    }
    if(action==="list"){
      const list=rows(await entity.filter({organization_id:org},{limit:300}))
        .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.name).localeCompare(String(b.name),"pt-BR"));
      return Response.json({ok:true,zones:list.map(z=>({id:z.id,name:z.name,city:z.city||"",fee:z.fee,active:z.active!==false,
        estimated_minutes:Number(z.estimated_minutes||30),sort_order:Number(z.sort_order||0),updated_date:z.updated_date}))});
    }
    const id=clean(body.id,120);
    let existing:any=null;
    if(action!=="create"){
      if(!id)return fail("Região não informada.");
      const found=rows(await entity.filter({id,organization_id:org},{limit:2}));
      if(found.length!==1)return fail("Região não encontrada nesta empresa.",404);
      existing=found[0];
      if(String(body.expected_updated_date||"")!==existing.updated_date)return fail("Esta região mudou. Atualize antes de salvar.",409);
    }
    const name=clean(body.name??existing?.name,130),city=clean(body.city??existing?.city,130);
    const normalized_name=norm(name),normalized_city=norm(city);
    const fee=readAmount(body.fee??existing?.fee);
    const minutes=Number(body.estimated_minutes??existing?.estimated_minutes??30);
    const order=Number(body.sort_order??existing?.sort_order??0);
    if(!normalized_name||name.length>100||!/^[-\p{L}\p{N} .'/()]+$/u.test(name))return fail("Informe um bairro ou condomínio válido.");
    if(city.length>100||fee===null||!Number.isSafeInteger(minutes)||minutes<0||minutes>240||
      !Number.isSafeInteger(order)||Math.abs(order)>10000)return fail("Confira a taxa, tempo e ordem.");
    const others=rows(await entity.filter({organization_id:org,normalized_name},{limit:50}));
    if(others.some(z=>z.id!==existing?.id&&norm(z.city||"")===normalized_city))
      return fail("Já existe uma região com este nome nesta cidade.",409);
    const patch={name,normalized_name,city,fee,estimated_minutes:minutes,sort_order:order};
    if(action==="create"){
      const created=await entity.create({organization_id:org,...patch,active:true});
      return Response.json({ok:true,created:true,id:created.id});
    }
    const next={...patch,active:action==="toggle"?body.active:existing.active!==false};
    if(typeof next.active!=="boolean")return fail("Situação da região inválida.");
    const updated=await entity.updateMany({
      id,organization_id:org,updated_date:existing.updated_date
    },{$set:next});
    if(updated.updated!==1)return fail("A região mudou em outra sessão. Recarregue.",409);
    return Response.json({ok:true,updated:true});
  }catch(error){
    console.error("manage_delivery_zones_failed",error);
    return fail("Não foi possível gerenciar as taxas de entrega.",500);
  }
}

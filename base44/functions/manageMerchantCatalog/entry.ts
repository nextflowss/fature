import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
const rows=v=>Array.isArray(v)?v:Array.isArray(v?.items)?v.items:[];
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
const clean=(v,n=160)=>String(v??"").trim().slice(0,n);
const bounded=(v,min,max)=>Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max?Number(v):null;
const flag=v=>v===true;
const idle="1970-01-01T00:00:00.000Z";
const validKinds=new Set(["category","product","complement"]);
const validOperations=new Set(["save","toggle","archive"]);
async function authorized(b44,user,org){
 if(user?.role==="admin")return true;
 const matches=rows(await b44.asServiceRole.entities.TenantMembership.filter({
  organization_id:org,user_email:String(user?.email||"").trim().toLowerCase(),access_role:"owner",active:true
 },{limit:2}));
 return matches.length===1;
}
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const b44=createClientFromRequest(req),user=await b44.auth.me().catch(()=>null);
  if(!user)return fail("Faça login.",401);
  const raw=await req.text();
  if(!raw||raw.length>40000)return fail("Solicitação grande demais.",413);
  let body;
  try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
  if(!body||typeof body!=="object"||Array.isArray(body))return fail("Dados inválidos.");
  const org=clean(body.organization_id,120),kind=clean(body.kind,20),action=clean(body.action,20);
  const id=clean(body.id,130),expected=clean(body.expected_updated_date,120);
  if(!org||!validKinds.has(kind)||!validOperations.has(action))return fail("Empresa ou ação inválida.");
  if(!(await authorized(b44,user,org)))return fail("Somente o proprietário pode editar este catálogo.",403);
  const svc=b44.asServiceRole.entities;
  const stores=rows(await svc.StoreProfile.filter({organization_id:org},{limit:2}));
  if(stores.length!==1)return fail("Loja não configurada.",409);
  const vertical=stores[0].business_vertical||"food";
  const entity=kind==="product"?svc.Product:kind==="category"?svc.ProductCategory:svc.ComplementGroup;
  let current=null;
  if(id){
   const found=rows(await entity.filter({organization_id:org,id},{limit:2}));
   if(found.length!==1)return fail("Registro não encontrado nesta empresa.",404);
   current=found[0];
   if(!expected||current.updated_date!==expected)return fail("O cadastro mudou. Atualize a tela para evitar sobrescrita.",409);
  }else if(action!=="save")return fail("Ação exige um item existente.");
  const data=body.data;
  if(action==="archive"){
   if(kind!=="product"||!current)return fail("Ação não permitida.");
   const nextActive=current.active===false;
   const result=await entity.updateMany({id,organization_id:org,updated_date:expected},{$set:{active:nextActive}});
   if(result.updated!==1)return fail("Registro alterado em outra sessão.",409);
   return Response.json({ok:true,id,active:nextActive});
  }
  if(action==="toggle"){
   if(!current||!["product","complement"].includes(kind))return fail("Ação inválida.");
   const patch=kind==="product"?{featured:current.featured!==true}:{active:current.active===false,paused_until:idle};
   const result=await entity.updateMany({id,organization_id:org,updated_date:expected},{$set:patch});
   if(result.updated!==1)return fail("Registro alterado em outra sessão.",409);
   return Response.json({ok:true,id});
  }
  if(!data||typeof data!=="object"||Array.isArray(data))return fail("Cadastro inválido.");
  const name=clean(data.name,180);
  if(name.length<2)return fail("Informe um nome válido.");
  const position=bounded(data.sort_order??0,-100000,100000);
  if(position===null||!Number.isInteger(position))return fail("Ordem inválida.");
  let patch={name,sort_order:position};
  if(kind==="category"){
   if(name.length>120)return fail("Nome do grupo muito longo.");
   patch={...patch,description:clean(data.description,400),active:flag(data.active)};
  }else if(kind==="product"){
   const price=bounded(data.price,0,1000000),cost=bounded(data.cost||0,0,1000000);
   const duration=bounded(data.service_duration_minutes??30,10,480);
   const categoryId=clean(data.category_id,130),image=clean(data.image_url,2048);
   const recipe=Array.isArray(data.recipe_ingredients)?data.recipe_ingredients:[];
   if(price===null||cost===null||duration===null||!Number.isInteger(duration))return fail("Confira preços e duração do item.");
   if(recipe.length>70)return fail("Ficha técnica muito extensa.");
   if(categoryId){
    const category=rows(await svc.ProductCategory.filter({id:categoryId,organization_id:org},{limit:2}));
    if(category.length!==1)return fail("O grupo não pertence à empresa.");
   }
   if(image&&!/^https:\/\//i.test(image))return fail("Imagem deve ser HTTPS.");
   const kindFromBusiness=vertical==="services"?"service":"product";
   const ingredients=[];
   if(kindFromBusiness==="product"){
    const ids=recipe.map(r=>clean(r?.ingredient_id,120));
    if(new Set(ids).size!==ids.length)return fail("Ingrediente repetido.");
    for(const row of recipe){
     const ingredientId=clean(row?.ingredient_id,120);
     const qty=bounded(row?.quantity,0.001,100000);
     if(!ingredientId||qty===null)return fail("Ficha técnica inválida.");
     ingredients.push({ingredient_id:ingredientId,quantity:qty});
    }
    if(ids.length){
     const found=rows(await svc.Ingredient.filter({organization_id:org,id:{$in:ids}},{limit:100}));
     if(found.length!==ids.length)return fail("Ingrediente não pertence à empresa.");
    }
   }
   patch={...patch,description:clean(data.description,2000),price,cost,
    category_id:categoryId,image_url:image,active:flag(data.active),
    available:flag(data.available),featured:flag(data.featured),
    item_kind:kindFromBusiness,service_duration_minutes:duration,
    stock_enabled:kindFromBusiness==="product"&&flag(data.stock_enabled),
    min_stock_alert:kindFromBusiness==="product"?bounded(data.min_stock_alert||0,0,1000000):0,
    recipe_ingredients:ingredients
   };
   if(patch.min_stock_alert===null)return fail("Alerta de estoque inválido.");
  }else if(kind==="complement"){
   const min=bounded(data.min_select,0,30),max=bounded(data.max_select,1,30);
   const linked=Array.isArray(data.product_ids)?data.product_ids:[];
   const options=Array.isArray(data.options)?data.options:[];
   if(name.length>100||min===null||max===null||!Number.isInteger(min)||!Number.isInteger(max)||max<min||
      linked.length>100||options.length>30)return fail("Confira os limites dos complementos.");
   const ids=[...new Set(linked.map(x=>clean(x,130)))];
   if(ids.length!==linked.length)return fail("Produtos vinculados repetidos.");
   if(ids.length){
    const own=rows(await svc.Product.filter({organization_id:org,id:{$in:ids}},{limit:150}));
    if(own.length!==ids.length)return fail("Algum produto vinculado não pertence à empresa.");
   }
   const seen=new Set(),normalized=[];
   for(let i=0;i<options.length;i++){
    const o=options[i];
    const optionId=clean(o?.id,100),optionName=clean(o?.name,100),amount=bounded(o?.price,0,100000);
    if(!optionId||!optionName||amount===null||seen.has(optionId))return fail("Opções inválidas ou duplicadas.");
    seen.add(optionId);
    const pause=clean(o?.paused_until,50)||idle;
    if(!Number.isFinite(Date.parse(pause)))return fail("Pausa inválida.");
    normalized.push({id:optionId,name:optionName,price:amount,active:flag(o?.active),
     paused_until:pause,sort_order:i});
   }
   if(flag(data.active)&&normalized.filter(o=>o.active!==false&&Date.parse(o.paused_until)<=Date.now()).length<min)
    return fail("Mínimo de escolhas supera as opções disponíveis.");
   patch={...patch,description:clean(data.description,300),active:flag(data.active),
    min_select:min,max_select:max,product_ids:ids,options:normalized};
  }
  if(current){
   const updated=await entity.updateMany({id,organization_id:org,updated_date:expected},{$set:patch});
   if(updated.updated!==1)return fail("Registro alterado por outro usuário.",409);
   return Response.json({ok:true,id,updated:true});
  }
  const created=await entity.create({...patch,organization_id:org,...(kind==="product"?{stock_quantity:0}:{})});
  return Response.json({ok:true,id:created.id,created:true});
 }catch(e){
  console.warn("manage_merchant_catalog_failed",e?.name||"unknown");
  return fail("Não foi possível salvar o catálogo neste momento.",503);
 }
}

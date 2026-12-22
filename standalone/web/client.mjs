// A closed, same-origin adapter for the ported storefront and operator components.
const publicFunctions=new Set(["getPublicMenu","createNativeOrder","createServiceRequest"]);
const protectedFunctions=new Set(["managePosSale","manageKitchen","manageBoardOrder","getMyDeliveryPermissions","manageMerchantCatalog","manageCatalogPause","manageStoreAvailability","manageStoreSchedule","manageDeliveryZones","manageStoreBranding","manageStoreDetails","manageGeneralSettings","manageServiceRequests","manageIngredient","manageCatalogStock"]);
const kinds=["NativeOrder","PosSale","StoreProfile","Product","ProductCategory","ComplementGroup","PosCoupon","Customer","Ingredient","StockMovement"];
let session=null,epoch=0;
const listeners=new Set(),subscriptions=new Set();
function ended(){session=null;epoch++;for(const f of listeners)f();}
export const onSessionEnded=f=>{listeners.add(f);return()=>listeners.delete(f);};
async function call(path,body,auth=false,method="POST"){
 const current=epoch,token=session?.token;
 if(auth&&!token)throw Error("Entre na sua conta.");
 const r=await fetch(path,{method,headers:{...(body!==undefined?{"content-type":"application/json"}:{}),...(auth?{authorization:"Bearer "+token}:{})},body:body===undefined?undefined:JSON.stringify(body),credentials:"omit",cache:"no-store"});
 if(auth&&current!==epoch)throw Error("Sessão encerrada.");
 const data=await r.json();
 if(!r.ok){if(auth&&r.status===401)ended();const error=Error(data.error||"Operação não concluída.");error.response={data,status:r.status};throw error;}
 return data;
}
export async function signIn(email,password){
 const result=await call("/api/session/login",{email,password});
 if(!result?.token||!result.account?.organization_id||!result.account?.email)throw Error("Sessão inválida.");
 epoch++;session=result;return {...result.account,role:"user"};
}
export async function signOut(){
 try{if(session)await call("/api/session/logout",{},true);}
 finally{ended();}
}
export async function checkSession(){return call("/api/session/me",undefined,true,"GET");}
export async function getTeam(){return call("/api/team",undefined,true,"GET");}
export async function setTeamActive(id,active){return call("/api/team/"+encodeURIComponent(id)+"/active",{active},true);}
export async function getStoreSettings(){return call("/api/commerce/store-settings",undefined,true,"GET");}
export async function saveStoreSettings(organization_id,data,expected_updated_date){return call("/api/commerce/manageStoreDetails",{organization_id,data,expected_updated_date},true);}
export async function getOrderAlerts(){return call("/api/commerce/order-alerts",undefined,true,"GET");}
export async function getFinance(){return call("/api/commerce/finance",undefined,true,"GET");}
setInterval(()=>{if(session)for(const f of subscriptions)f({});},8000);
function entity(kind){
 return {
  filter:async(filter,options,limit,skip,fields)=>{
   const o=typeof options==="string"?{sort:options,limit,skip,fields}:options??{};
   return call("/api/commerce/query/"+kind,{filter,options:o},true);
  },
  get:async id=>{
   const result=await call("/api/commerce/query/"+kind,{filter:{id,organization_id:session?.account.organization_id},options:{limit:2}},true);
   if(result.items.length!==1)throw Error("Registro não localizado.");return result.items[0];
  },
  subscribe:f=>{subscriptions.add(f);return()=>subscriptions.delete(f);},
  ...(kind==="PosCoupon"?{create:body=>call("/api/commerce/coupons",body,true),update:(id,body)=>call("/api/commerce/coupons/"+encodeURIComponent(id),body,true,"PATCH")}:{})
 };
}
export const base44={entities:Object.fromEntries(kinds.map(k=>[k,entity(k)])),functions:{invoke:async(name,body)=>{
 if(publicFunctions.has(name))return {data:await call("/api/public/"+name,body)};
 if(protectedFunctions.has(name))return {data:await call("/api/commerce/"+name,body,true)};
 throw Error("Função ainda não migrada ao laboratório.");
}}};


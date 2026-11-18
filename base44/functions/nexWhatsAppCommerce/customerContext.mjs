// Read-only, tenant-bound customer memory from the customer's own WhatsApp
// number. Never auto-pick one of several conflicting customer records.
import {canonicalBrazilianPhone,matchesOrderPhone,orderPhoneVariants} from "./orderLookup.mjs";
import {isPlausibleName} from "./checkoutConversationPolicy.mjs";
import {extractVerifiedStreet} from "./checkoutFacts.mjs";
const normalize=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const fieldsEqual=(a,b)=>normalize(a)===normalize(b);
const identityKey=r=>[normalize(r.name),normalize(r.street),String(r.number||"").trim(),normalize(r.district)].join("|");
export function customerProfileFromRows(rows,phone,zones=[]){
 const checked=canonicalBrazilianPhone(phone);
 if(!checked||!Array.isArray(rows))return {recognized:false,address:null,name:""};
 const candidates=rows.filter(r=>matchesOrderPhone(phone,r.phone));
 if(!candidates.length)return {recognized:false,address:null,name:""};
 const stores=new Set(candidates.map(r=>String(r.store_id??"")));
 const names=[...new Set(candidates.map(x=>normalize(x.name)).filter(Boolean))];
 // In shared phones/branches, do not claim a unique name or address.
 const uniqueName=stores.size===1&&names.length===1?
  candidates.find(r=>normalize(r.name)===names[0])?.name||"":"";
 const cleanName=isPlausibleName(uniqueName)?String(uniqueName).trim():"";
 const good=candidates.filter(row=>row.street&&row.number&&row.district);
 const addressKeys=new Set(good.map(identityKey).map(key=>key.split("|").slice(1).join("|")));
 const singleAddress=stores.size===1&&names.length===1&&addressKeys.size===1;
 let address=null;
 if(singleAddress){
  const row=[...good].sort((a,b)=>Date.parse(b.last_order_at||0)-Date.parse(a.last_order_at||0))[0];
  const parsed=extractVerifiedStreet(String(row.street)+", "+String(row.number));
  const matchingZones=(zones||[]).filter(z=>z.active!==false&&fieldsEqual(z.name,row.district));
  if(parsed&&matchingZones.length===1){
   address={street:parsed.street,number:parsed.number,district:matchingZones[0].name,
    zone_id:String(matchingZones[0].id),reference:String(row.reference||"").trim().slice(0,130)};
  }
 }
 return {recognized:true,name:cleanName,address,
  ambiguous:stores.size!==1||names.length>1||addressKeys.size>1};
}
export function useStoredDeliveryAddress(draft,profile){
 if(!profile?.recognized||!profile.address)return null;
 const a=profile.address;
 if(!a.street||!a.number||!a.district||!a.zone_id)return null;
 return {...draft,channel:"delivery",zone_id:a.zone_id,district:a.district,
  street:a.street,number:a.number,reference:a.reference||"",
  ...(profile.name&&!draft.name?{name:profile.name}:{})};
}
export async function loadVerifiedCustomerProfile(entity,org,phone,zones=[]){
 const canonical=canonicalBrazilianPhone(phone),organizationId=String(org||"");
 if(!canonical||!organizationId)return {recognized:false,name:"",address:null};
 try{
  const result=await entity.filter({organization_id:organizationId,phone:{$in:orderPhoneVariants(canonical)}},{limit:40});
  const rows=Array.isArray(result)?result:Array.isArray(result?.items)?result.items:[];
  if(rows.length>=40)return {recognized:true,name:"",address:null,ambiguous:true};
  return customerProfileFromRows(rows,canonical,zones);
 }catch{
  // A broken lookup cannot block unrelated sales or leak a different tenant.
  return {recognized:false,name:"",address:null};
 }
}
export function wantsSavedAddress(message){
 const t=normalize(message).replace(/[!?.,;:]+/g," ");
 return /^(sim|isso|pode usar|pode|sim pode usar|mesmo endereco|endereco cadastrado|ultimo endereco|usa meu endereco|o mesmo|o de sempre|pode ser o mesmo)$/.test(t);
}
export function refusesSavedAddress(message){
 const t=normalize(message);
 return /^(nao|n|outro endereco|endereco novo|nao quero|prefiro outro|vou mandar outro)$/.test(t);
}

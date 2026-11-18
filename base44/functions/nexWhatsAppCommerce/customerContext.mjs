// Tenant-bound customer context. Phone is verified by the WhatsApp webhook;
// addresses are only offered when the associated name/account is unambiguous.
import {canonicalBrazilianPhone,matchesOrderPhone,orderPhoneVariants} from "./orderLookup.mjs";
import {isPlausibleName} from "./checkoutConversationPolicy.mjs";
import {extractVerifiedStreet} from "./checkoutFacts.mjs";
const normalize=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const clean=(v,n=180)=>String(v??"").trim().slice(0,n);
const fieldsEqual=(a,b)=>normalize(a)===normalize(b);
export const customerAddressKey=address=>[
 normalize(address?.street),normalize(address?.number),
 normalize(address?.district),normalize(address?.reference)
].join("|");

function recognizedAddresses(rows,zones){
 const list=[];
 for(const row of rows){
  if(!row.street||!row.number||!row.district||row.active===false)continue;
  const parsed=extractVerifiedStreet(clean(row.street,250)+", "+clean(row.number,50));
  const matchingZones=(zones||[]).filter(z=>z.active!==false&&fieldsEqual(z.name,row.district));
  if(!parsed||matchingZones.length!==1)continue;
  list.push({
   id:clean(row.id||row.address_key||customerAddressKey(row),180),
   street:parsed.street,number:parsed.number,district:matchingZones[0].name,
   zone_id:String(matchingZones[0].id),
   reference:clean(row.reference,130),
   last_used_at:clean(row.last_used_at||row.last_order_at,50)
  });
 }
 const sorted=list.sort((a,b)=>Date.parse(b.last_used_at||0)-Date.parse(a.last_used_at||0));
 const used=new Set();
 return sorted.filter(a=>{
  const key=customerAddressKey(a);
  if(used.has(key))return false;
  used.add(key);return true;
 }).map(({last_used_at,...address})=>address).slice(0,15);
}
export function customerProfileFromRows(rows,phone,zones=[],savedAddresses=[],nativeOrders=[]){
 const checked=canonicalBrazilianPhone(phone);
 if(!checked||!Array.isArray(rows))return {recognized:false,address:null,name:"",addresses:[]};
 const candidates=rows.filter(r=>matchesOrderPhone(phone,r.phone));
 const saved=(Array.isArray(savedAddresses)?savedAddresses:[]).filter(r=>
  matchesOrderPhone(phone,r.contact_phone)&&r.active!==false);
 const history=(Array.isArray(nativeOrders)?nativeOrders:[]).filter(r=>
  matchesOrderPhone(phone,r.customer_phone)&&r.fulfillment_type==="delivery"&&
  r.status!=="cancelled"&&r.address_street&&r.address_number&&r.address_district);
 if(!candidates.length&&!saved.length&&!history.length)return {recognized:false,address:null,name:"",addresses:[]};
 const stores=new Set(candidates.map(r=>String(r.store_id??"")));
 const primaryNames=[...new Set(candidates.map(x=>normalize(x.name)).filter(Boolean))];
 const savedNames=[...new Set(saved.map(x=>normalize(x.customer_name)).filter(Boolean))];
 const historyNames=[...new Set(history.map(x=>normalize(x.customer_name)).filter(Boolean))];
 const names=primaryNames.length?primaryNames:savedNames.length?savedNames:historyNames;
 const ambiguousIdentity=(stores.size>1||names.length>1);
 const uniqueName=!ambiguousIdentity&&names.length===1?
  (candidates.find(r=>normalize(r.name)===names[0])?.name||
   saved.find(r=>normalize(r.customer_name)===names[0])?.customer_name||
   history.find(r=>normalize(r.customer_name)===names[0])?.customer_name||""):"";
 const cleanName=isPlausibleName(uniqueName)?clean(uniqueName,85):"";
 const allowedSaved=primaryNames.length?saved.filter(r=>!r.customer_name||names.includes(normalize(r.customer_name))):saved;
 // History is only offered as a candidate from the same verified WhatsApp
 // number AND matching customer identity. Never assume a shared-number order
 // belongs to the current person.
 const allowedHistory=history.filter(r=>!r.customer_name||names.includes(normalize(r.customer_name)))
  .map(r=>({id:String(r.id||""),street:r.address_street,number:r.address_number,
   district:r.address_district,reference:r.address_reference,
   last_used_at:r.confirmed_at||r.created_date}));
 const allAddresses=ambiguousIdentity?[]:recognizedAddresses([...allowedSaved,...candidates,...allowedHistory],zones);
 const addresses=allAddresses.map((a,index)=>({...a,choice:index+1}));
 const ambiguous=ambiguousIdentity||addresses.length>1;
 return {recognized:true,name:cleanName,address:addresses.length===1?stripChoice(addresses[0]):null,
  addresses,ambiguous,customerId:!ambiguousIdentity&&candidates.length===1?clean(candidates[0].id,120):""};
}
function stripChoice(a){
 if(!a)return null;
 const {choice,id,...address}=a;
 return address;
}
export function selectSavedAddress(profile,answer){
 const choices=profile?.addresses?.length?profile.addresses:profile?.address?[profile.address]:[];
 if(!choices.length)return null;
 const text=normalize(answer);
 if(choices.length===1&&/^(sim|isso|pode usar|pode|sim pode usar|mesmo endereco|endereco cadastrado|ultimo endereco|usa meu endereco|o mesmo|o de sempre|pode ser o mesmo)$/.test(text))
  return stripChoice(choices[0]);
 const numbered=text.match(/^(?:endereco\s*|opcao\s*|numero\s*|n[ºo]\s*)?(\d{1,2})$/);
 if(numbered){
  const n=Number(numbered[1]);
  return n>=1&&n<=choices.length?stripChoice(choices[n-1]):null;
 }
 // Accept a district name only when that name identifies exactly one address.
 const candidate=choices.filter(a=>fieldsEqual(a.district,text)||
  fieldsEqual(a.street+", "+a.number,text)||
  fieldsEqual(a.district+" "+a.street+" "+a.number,text));
 return candidate.length===1?stripChoice(candidate[0]):null;
}
export function savedAddressQuestion(profile){
 const entries=profile?.addresses?.length?profile.addresses:profile?.address?[profile.address]:[];
 if(!entries.length)return "";
 if(entries.length===1){
  const row=entries[0];
  return "Encontrei este endereço cadastrado:\n*"+row.street+", "+row.number+" · "+row.district+
   (row.reference?" ("+row.reference+")":"")+"*\n\nA entrega é nesse endereço? 😊";
 }
 return "*Endereços cadastrados*\n\n"+
  entries.slice(0,10).map((a,i)=>(i+1)+". "+a.district+" · "+a.street+", "+a.number+
   (a.reference?" ("+a.reference+")":"")).join("\n")+
  "\n\nPara qual endereço será a entrega? Responda com o número ou diga *novo endereço*. 😊";
}
export function useStoredDeliveryAddress(draft,profile,choice){
 if(!profile?.recognized)return null;
 const a=choice||(!profile?.ambiguous?profile.address:null);
 if(!a?.street||!a.number||!a.district||!a.zone_id)return null;
 return {...draft,channel:"delivery",zone_id:a.zone_id,district:a.district,
  street:a.street,number:a.number,reference:a.reference||"",
  selected_address_key:customerAddressKey(a),
  ...(profile.name&&!draft.name?{name:profile.name}:{})};
}
export async function loadVerifiedCustomerProfile(entity,org,phone,zones=[],addressEntity=null,ordersEntity=null){
 const canonical=canonicalBrazilianPhone(phone),organizationId=String(org||"");
 if(!canonical||!organizationId)return {recognized:false,name:"",address:null,addresses:[]};
 try{
  const variants=orderPhoneVariants(canonical);
  const [result,addressResult,orderResult]=await Promise.all([
   entity.filter({organization_id:organizationId,phone:{$in:variants}},{limit:40}),
   addressEntity?.filter?
    addressEntity.filter({organization_id:organizationId,contact_phone:{$in:variants},active:true},{limit:100}).catch(()=>null):
    Promise.resolve(null),
   ordersEntity?.filter?
    ordersEntity.filter({organization_id:organizationId,customer_phone:{$in:variants},
     fulfillment_type:"delivery"},{sort:"-created_date",limit:80}).catch(()=>null):
    Promise.resolve(null)
  ]);
  const rows=Array.isArray(result)?result:Array.isArray(result?.items)?result.items:[];
  const stored=Array.isArray(addressResult)?addressResult:
   Array.isArray(addressResult?.items)?addressResult.items:[];
  const history=Array.isArray(orderResult)?orderResult:
   Array.isArray(orderResult?.items)?orderResult.items:[];
  if(rows.length>=40||stored.length>=100||history.length>=80)
   return {recognized:true,name:"",address:null,addresses:[],ambiguous:true};
  return customerProfileFromRows(rows,canonical,zones,stored,history);
 }catch{
  return {recognized:false,name:"",address:null,addresses:[]};
 }
}
export function wantsSavedAddress(message){
 return /^(sim|isso|pode usar|pode|sim pode usar|mesmo endereco|endereco cadastrado|ultimo endereco|usa meu endereco|o mesmo|o de sempre|pode ser o mesmo)$/.test(normalize(message).replace(/[!?.,;:]+/g," "));
}
export function refusesSavedAddress(message){
 const t=normalize(message);
 return /^(nao|n|outro endereco|endereco novo|novo endereco|nao quero|prefiro outro|vou mandar outro|adicionar outro endereco)$/.test(t);
}

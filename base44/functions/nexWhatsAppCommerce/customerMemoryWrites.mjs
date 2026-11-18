// Save customer data only after the canonical NativeOrder has succeeded.
// This module never submits an order or changes payment, prices or delivery fees.
import {canonicalBrazilianPhone,orderPhoneVariants,matchesOrderPhone} from "./orderLookup.mjs";
import {customerAddressKey} from "./customerContext.mjs";
import {isPlausibleName} from "./checkoutConversationPolicy.mjs";
import {extractVerifiedStreet} from "./checkoutFacts.mjs";

const clean=(value,max=180)=>String(value??"").trim().slice(0,max);
const norm=value=>clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
const rows=value=>Array.isArray(value)?value:Array.isArray(value?.items)?value.items:[];

export async function saveConfirmedCustomer({svc,organizationId,phone,draft,orderId,store}){
 const org=clean(organizationId,120),number=canonicalBrazilianPhone(phone),id=clean(orderId,120);
 const name=clean(draft?.name,85);
 if(!org||!number||!id||!isPlausibleName(name))return {saved:false,reason:"IDENTITY_MISSING"};
 if(!svc?.Customer?.filter||!svc?.CustomerAddress?.filter)return {saved:false,reason:"MODEL_NOT_AVAILABLE"};
 const variants=orderPhoneVariants(number);
 const found=rows(await svc.Customer.filter({organization_id:org,phone:{$in:variants}},{limit:40}));
 if(found.length>=40)return {saved:false,reason:"CUSTOMER_AMBIGUOUS"};
 if(found.some(c=>!matchesOrderPhone(number,c.phone)))return {saved:false,reason:"PHONE_MISMATCH"};
 // Shared phones and conflicting names are not enough to identify one customer.
 const names=new Set(found.map(c=>norm(c.name)).filter(Boolean));
 if(names.size>1||found.some(c=>c.name&&norm(c.name)!==norm(name)))
  return {saved:false,reason:"NAME_CONFIRMATION_REQUIRED"};
 const stores=new Set(found.map(c=>String(c.store_id??"")));
 if(stores.size>1)return {saved:false,reason:"STORE_AMBIGUOUS"};
 let customer=found[0];
 const now=new Date().toISOString();
 if(!customer){
  const existing=rows(await svc.Customer.filter({
   organization_id:org,external_key:"nextdelivery:whatsapp:"+number
  },{limit:2}));
  if(existing.length>1)return {saved:false,reason:"CUSTOMER_DUPLICATE"};
  customer=existing[0];
  if(customer&&(!matchesOrderPhone(number,customer.phone)||norm(customer.name)!==norm(name)))
   return {saved:false,reason:"IDENTITY_CONFLICT"};
  if(!customer){
   // Native WhatsApp contacts have no InstaDelivery numeric store_id.
   // Zero is the local-only sentinel; imported customers retain their own IDs.
   customer=await svc.Customer.create({
    organization_id:org,store_id:0,external_key:"nextdelivery:whatsapp:"+number,
    phone:number,name,last_order_at:now
   });
  }
 }else if(customer.id&&svc.Customer.updateMany){
  await svc.Customer.updateMany({id:customer.id,organization_id:org,
   phone:{$in:variants}},{$set:{last_order_at:now}});
 }
 if(draft?.channel!=="delivery")return {saved:true,customerId:customer.id,address:false};
 const street=clean(draft.street,250),house=clean(draft.number,50);
 const district=clean(draft.district,150),reference=clean(draft.reference,130);
 if(!extractVerifiedStreet(street+", "+house)||!district||!draft.zone_id)
  return {saved:true,customerId:customer.id,address:false};
 const address={street,number:house,district,reference};
 const key=customerAddressKey(address);
 const foundAddress=rows(await svc.CustomerAddress.filter({
  organization_id:org,contact_phone:number,address_key:key
 },{limit:3}));
 if(foundAddress.length>1)return {saved:true,customerId:customer.id,address:false,reason:"ADDRESS_DUPLICATE"};
 if(foundAddress.length===1){
  const record=foundAddress[0];
  await svc.CustomerAddress.updateMany({
   id:record.id,organization_id:org,contact_phone:number,address_key:key
  },{$set:{last_used_at:now,source_order_id:id,customer_id:customer.id}});
 }else{
  await svc.CustomerAddress.create({
   organization_id:org,store_profile_id:clean(store?.id,120),
   customer_id:clean(customer.id,120),customer_name:name,contact_phone:number,
   address_key:key,street,number:house,district,reference,
   city:clean(store?.address_city,100),postal_code:"",
   label:district,active:true,last_used_at:now,source_order_id:id
  });
 }
 return {saved:true,customerId:customer.id,address:true};
}

// Read-only, bounded sales evidence. Never invent products or modify checkout prices.
const norm=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
export function salesPopularity({nativeOrders=[],instaOrders=[],orderItems=[]}={}){
 const count=new Map(),add=(name,qty)=>{
  const key=norm(name),amount=Number(qty);
  if(!key||!Number.isFinite(amount)||amount<=0||amount>1000)return;
  count.set(key,(count.get(key)||0)+amount);
 };
 for(const order of nativeOrders){
  if(["cancelled"].includes(order?.status))continue;
  if(!["received","preparing","ready","out_for_delivery","completed"].includes(order?.status))continue;
  for(const item of Array.isArray(order?.items)?order.items:[])add(item.name,item.quantity);
 }
 const valid=new Set(instaOrders.filter(o=>Number(o?.status)!==4 &&
  !/cancel/i.test(String(o?.status_label||""))&&Number(o?.sale_value)>0)
  .map(o=>String(o?.order_id||"")).filter(Boolean));
 for(const item of orderItems){
  if(valid.has(String(item?.order_id||"")))add(item.description,item.quantity);
 }
 return Object.fromEntries(count);
}
export function productSalesCount(product,popularity={}){
 return Number(popularity[norm(product?.name)]||0);
}
export async function loadSalesPopularity(svc,organizationId){
 const org=String(organizationId||"");
 if(!org||!svc?.NativeOrder||!svc?.InstaOrder||!svc?.OrderItem)return {};
 try{
  const [native,imported,items]=await Promise.all([
   svc.NativeOrder.filter({organization_id:org},{sort:"-created_date",limit:160}),
   svc.InstaOrder.filter({organization_id:org},{sort:"-sold_at",limit:500}),
   svc.OrderItem.filter({organization_id:org},{sort:"-created_date",limit:500})
  ]);
  return salesPopularity({nativeOrders:rows(native),instaOrders:rows(imported),orderItems:rows(items)});
 }catch{return {};}
}

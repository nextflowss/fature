/**
 * Store templates do not hard-code an industry into checkout.
 * Food and retail both sell products; services create appointment requests.
 * Existing stores without a selected template remain food for compatibility.
 */
export const BUSINESS_VERTICALS = ["food","retail","services"];
export const BUSINESS_LABELS = {
 food:"Alimentação",
 retail:"Loja e produtos",
 services:"Serviços e agendamentos",
};
export function businessVertical(value) {
 return BUSINESS_VERTICALS.includes(value) ? value : "food";
}
export function businessFeatures(profile={}) {
 const type=businessVertical(profile.business_vertical);
 return {
  type, isService:type==="services",
  useCatalog:true,
  sellProducts:type!=="services",
  manageStock:type!=="services",
  allowTables:type==="food"&&profile.accept_dine_in===true,
  allowDelivery:type!=="services"&&profile.accept_delivery!==false,
  allowPickup:type!=="services"&&profile.accept_pickup!==false,
  allowServiceRequests:type==="services"&&profile.service_booking_enabled!==false,
 };
}
export function recommendedChannels(type) {
 if(type==="food")return {accept_delivery:true,accept_pickup:true,accept_dine_in:false};
 if(type==="retail")return {accept_delivery:true,accept_pickup:true,accept_dine_in:false};
 return {accept_delivery:false,accept_pickup:false,accept_dine_in:false};
}
export function catalogLabels(type) {
 if(type==="services")return {title:"Serviços",item:"Serviço",search:"Buscar serviço...",button:"Solicitar agendamento"};
 if(type==="retail")return {title:"Catálogo",item:"Produto",search:"Buscar produto...",button:"Comprar"};
 return {title:"Cardápio",item:"Item",search:"Buscar no cardápio...",button:"Pedir"};
}

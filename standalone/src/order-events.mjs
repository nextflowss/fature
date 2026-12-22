// Native order events, independent of any external provider. Lab is fail-closed:
// simulated means a message would be eligible, NOT queued for live transmission.
const templates=Object.freeze({
 received:"Recebemos seu pedido. Aguarde a confirmação da loja.",
 accepted:"Seu pedido foi aceito e está em preparo.",
 ready_for_pickup:"Seu pedido está pronto para retirada no balcão.",
 ready_for_delivery:"Seu pedido está pronto e em breve sairá para entrega.",
 out_for_delivery:"Seu pedido acaba de sair para entrega.",
 cancelled:"Seu pedido foi cancelado pela loja."
});
export function eventsForOrder(status,fulfillment,{created=false}={}){
 if(!["pickup","delivery","table"].includes(fulfillment))throw Error("Unexpected order fulfillment");
 if(created){
  if(status==="received")return ["received"];
  if(status==="preparing")return ["received","accepted"];
  throw Error("Unexpected initial order status");
 }
 switch(status){
  case "preparing":return ["accepted"];
  case "ready":return [fulfillment==="pickup"?"ready_for_pickup":fulfillment==="delivery"?"ready_for_delivery":"ready_at_table"];
  case "out_for_delivery":
   if(fulfillment==="delivery")return ["out_for_delivery"];
   break;
  case "completed":return [fulfillment==="pickup"?"picked_up":fulfillment==="delivery"?"delivered":"completed_at_table"];
  case "cancelled":return ["cancelled"];
 }
 throw Error("Unexpected order transition event");
}
export function simulateWhatsApp(event,fulfillment,phone){
 if(fulfillment==="table"||!Object.hasOwn(templates,event))return {state:"not_applicable",text:null};
 // Only Brazilian numbers with DDD, optionally country prefix, can be
 // classified eligible here. Provider verification and consent are future gates.
 if(!/^(?:55)?[1-9][0-9][0-9]{8,9}$/.test(String(phone??"")))return {state:"invalid_contact",text:null};
 return {state:"simulated",text:templates[event]};
}
// This function is invoked only after a successful native mutation under its
// tenant advisory lock, in the same transaction as inventory and order state.
export async function recordOrderEvents(c,org,orderId,{created=false}={}){
 const {rows}=await c.query("SELECT payload FROM lab_records WHERE organization_id=$1 AND id=$2 AND kind='NativeOrder'",[org,orderId]);
 if(rows.length!==1)throw Error("Native order event source not found");
 const {status,fulfillment_type:fulfillment,customer_phone:phone}=rows[0].payload;
 const events=eventsForOrder(status,fulfillment,{created});
 let notificationStatus;
 for(const event of events){
  const simulation=simulateWhatsApp(event,fulfillment,phone);
  // Cursor is tenant-local, monotonic under the commerce lock (no global volume leak).
  await c.query("INSERT INTO lab_order_events(organization_id,event_id,order_id,event_type,fulfillment_type,whatsapp_state) SELECT $1::uuid,COALESCE(MAX(event_id),0)+1,$2::text,$3::text,$4::text,$5::text FROM lab_order_events WHERE organization_id=$1 ON CONFLICT (organization_id,order_id,event_type) DO NOTHING",
   [org,orderId,event,fulfillment,simulation.state]);
  if(simulation.state==="simulated")notificationStatus="simulated_lab";
  else if(simulation.state==="invalid_contact")notificationStatus="invalid_contact";
 }
 return notificationStatus;
}

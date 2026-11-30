// Explicitly reject all unlisted operations. No SDK, credentials or network.
const row={id:"lab-order",organization_id:"fature-lab-visual",status:"received",fulfillment_type:"pickup",customer_name:"Pessoa fictícia",created_date:new Date().toISOString(),total:20,subtotal:20,payment_method:"PIX",payment_status:"pending",items:[{name:"Produto fictício",quantity:1,total:20}]};
const scope=q=>{if(q?.organization_id!=="fature-lab-visual")throw Error("Unexpected fixture scope");};
const entity=rows=>({filter:async q=>{scope(q);return rows;},subscribe:()=>()=>{}});
export const base44={
 entities:{NativeOrder:entity([row]),PosSale:entity([]),StoreProfile:entity([{organization_id:"fature-lab-visual",estimated_delivery_time:"30 min"}])},
 functions:{invoke:async(name,payload)=>{scope(payload);if(name==="getMyDeliveryPermissions")return {data:{ok:true,role:"staff",permissions:{can_edit_store:false}}};throw Error("Mutation forbidden in visual lab");}}
};

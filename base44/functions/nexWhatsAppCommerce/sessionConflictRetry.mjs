// Retry the non-checkout message against the latest session after a CAS
// conflict. Never blindly replay a confirmation: creating an order may have
// succeeded before session persistence, and only the order-idempotency key
// should settle that operation.
const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().replace(/[\s.!?]+/g," ").trim();
const approval=s=>/^(confirma|confirmar|confirmo|sim|isso|ok|pode registrar|pode confirmar|pode fazer o pedido)$/.test(normalize(s));
export async function retryNonCheckoutSessionConflict(operation,{message="",maxRetries=1}={}){
 if(typeof operation!=="function")throw Error("OPERATION_REQUIRED");
 let attempt=0;
 while(true){
  try{return await operation();}
  catch(error){
   if(String(error?.message||error?.code)!=="SESSION_VERSION_CONFLICT"||
    approval(message)||attempt>=maxRetries)throw error;
   attempt++;
  }
 }
}

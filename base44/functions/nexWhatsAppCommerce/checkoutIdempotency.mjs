// A stable checkout identifier prevents duplicate native orders if a webhook
// confirmation is retried before its conversation state is saved.
// Only the canonical createNativeOrder backend decides whether to create a sale.
export async function stableCheckoutRequestId({organizationId,contactKey,sessionId,checkoutAnchor}={}){
 const parts=[organizationId,contactKey,sessionId,checkoutAnchor].map(v=>String(v??"").trim());
 if(parts.some(v=>!v))throw new Error("CHECKOUT_IDENTITY_INCOMPLETE");
 const payload=JSON.stringify(["nextdelivery:whatsapp:checkout:v1",...parts]);
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(payload));
 return Array.from(new Uint8Array(hash)).map(v=>v.toString(16).padStart(2,"0")).join("");
}

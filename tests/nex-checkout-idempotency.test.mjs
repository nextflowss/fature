import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {stableCheckoutRequestId} from "../base44/functions/nexWhatsAppCommerce/checkoutIdempotency.mjs";

const target="base44/functions/nexWhatsAppCommerce/entry.ts";

test("the same checkout retry uses the exact same key",async()=>{
 const props={organizationId:"nextflows",contactKey:"5598990000000@s.whatsapp.net",sessionId:"session-a",checkoutAnchor:"message-that-opened-review"};
 const first=await stableCheckoutRequestId(props);
 const retry=await stableCheckoutRequestId({...props});
 assert.equal(first,retry);
 assert.match(first,/^[a-f0-9]{64}$/);
});

test("a new order or another tenant/contact cannot reuse the same key",async()=>{
 const props={organizationId:"nextflows",contactKey:"5598990000000@s.whatsapp.net",sessionId:"session-a",checkoutAnchor:"payment-message-1"};
 const one=await stableCheckoutRequestId(props);
 for(const change of [{checkoutAnchor:"payment-message-2"},{contactKey:"5598990000001@s.whatsapp.net"},{organizationId:"other-tenant"},{sessionId:"session-b"}]){
  assert.notEqual(one,await stableCheckoutRequestId({...props,...change}));
 }
});

test("no arbitrary checkout ID is produced with missing identity",async()=>{
 await assert.rejects(stableCheckoutRequestId({organizationId:"org",contactKey:"phone",sessionId:"session"}),/CHECKOUT_IDENTITY_INCOMPLETE/);
});

test("the real WhatsApp checkout key uses the saved review anchor before invoking the canonical checkout",()=>{
 const source=fs.readFileSync(target,"utf8");
 const anchor=source.indexOf("checkoutAnchor:conversation?.last_incoming_id");
 const canonical=source.indexOf('functions.invoke("createNativeOrder"');
 assert.ok(anchor>=0&&canonical>anchor);
 assert.match(source,/conversation\?\.draft\?\.request_id \|\| await stableCheckoutRequestId/);
 assert.match(source,/result\.request\.client_request_id = result\.draft\.request_id/);
 assert.match(source,/result\.stage="review"/);
 assert.match(source,/client_request_id/);
});

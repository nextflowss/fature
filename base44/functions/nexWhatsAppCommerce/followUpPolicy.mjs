import {effectiveChannels} from "./availabilityRules.mjs";
// Pure policy for one friendly opt-in reminder after a customer received
// a public catalog link. This is NEVER permission to send bulk messages.
const isIso=value=>Number.isFinite(Date.parse(String(value||"")));
export const FOLLOWUP_MINUTES=5;
export const FOLLOWUP_RULE_ID="nex_link_followup";
export function isFollowupEnabled(profile){
 return Array.isArray(profile?.rules)&&profile.rules.some(r=>r?.id===FOLLOWUP_RULE_ID&&r.active===true);
}
export function localTradingHour(time,timezone="America/Fortaleza"){
 try{
  const hour=Intl.DateTimeFormat("en-US",{timeZone:timezone,hour:"2-digit",hourCycle:"h23"}).format(new Date(time));
  return Number(hour);
 }catch{return NaN;}
}
export function followupEligibility({session,connection,profile,store,expectedIncomingId,now=Date.now()}={}){
 const reason=why=>({eligible:false,reason:why});
 if(!session||session.status!=="open"||session.channel!=="whatsapp"||!["product","cart","complement","complement_pair","upsell","channel","zone","district","address","name","payment","change","review"].includes(session.stage))return reason("NOT_WAITING_FOR_MENU");
 if(!isFollowupEnabled(profile))return reason("STORE_OPT_IN_REQUIRED");
 if(!connection||!["test","live"].includes(connection.automation_mode)||connection.status!=="connected")return reason("AUTOMATION_OFF");
 if(!expectedIncomingId||session.last_incoming_id!==expectedIncomingId)return reason("NEWER_CUSTOMER_MESSAGE");
 if(session.last_sent_incoming_id!==expectedIncomingId||!isIso(session.last_sent_at))return reason("LINK_NOT_DELIVERED");
 const draft=session.draft||{};
 const hasCart=(draft.cart||[]).length>0||Boolean(draft.pending)||(draft.queued_products||[]).length>0;
 if(draft.followup_opt_out||draft.followup_sent_for)return reason("FOLLOWUP_NOT_APPLICABLE");
 if(!hasCart&&!draft.menu_link_shared)return reason("FOLLOWUP_NOT_APPLICABLE");
 if(!hasCart&&!isIso(draft.menu_link_intent_at))return reason("LINK_INTENT_UNKNOWN");
 if(!session.contact_phone)return reason("PHONE_UNAVAILABLE");
 if(session.stage==="product"&&hasCart)return reason("PURCHASE_ALREADY_STARTED");
 if(!isIso(session.last_message_at))return reason("MISSING_TIMESTAMP");
 const diff=now-Date.parse(session.last_message_at);
 if(diff<FOLLOWUP_MINUTES*60*1000)return reason("TOO_EARLY");
 if(diff>23*60*60*1000)return reason("OUTSIDE_CUSTOMER_WINDOW");
 if(store?.is_open===false||store?.online_closure_mode==="all")return reason("STORE_CLOSED");
 const availability=effectiveChannels(store||{},now);
 if(availability.mode==="all"||availability.outsideHours)return reason("STORE_CLOSED");
 const hour=localTradingHour(now,store?.business_timezone||"America/Fortaleza");
 if(!Number.isInteger(hour)||hour<9||hour>=20)return reason("OUTSIDE_BUSINESS_HOURS");
 return {eligible:true,reason:"READY"};
}

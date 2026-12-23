/**
 * Online self-service channels. A closing applies to NEW public orders only.
 * It does not stop the internal POS, kitchen, or third-party delivery platforms.
 */
import {isWithinOpeningHours} from "./openingHoursModel.mjs";
export const EMPTY_SCHEDULE = "1970-01-01T00:00:00.000Z";
export const VALID_CLOSURES = ["open","delivery","all"];
export const SCHEDULE_MODES = ["delivery","all"];
export function effectiveChannels(profile, now=Date.now()) {
  const rawMode=String(profile?.online_closure_mode||"open");
  const scheduled=String(profile?.scheduled_closure_mode||"");
  const start=Date.parse(String(profile?.scheduled_closure_at||""));
  const scheduledValid=SCHEDULE_MODES.includes(scheduled)&&Number.isFinite(start)&&start>Date.parse(EMPTY_SCHEDULE);
  const scheduledActive=scheduledValid && now>=start;
  const mode=rawMode==="all"?"all":scheduledActive?scheduled:(VALID_CLOSURES.includes(rawMode)?rawMode:"open");
  const outsideHours=!isWithinOpeningHours(profile,now);
  const masterOpen=profile?.is_open!==false&&!outsideHours;
  const delivery=masterOpen&&mode==="open"&&profile?.accept_delivery!==false;
  const pickup=masterOpen&&mode!=="all"&&profile?.accept_pickup!==false;
  const table=masterOpen&&mode!=="all"&&profile?.accept_dine_in===true;
  return {
    mode:masterOpen?mode:"all",delivery,pickup,table,
    any:delivery||pickup||table,scheduled:scheduledValid,
    scheduledActive,scheduledMode:scheduledValid?scheduled:null,
    scheduledAt:scheduledValid?new Date(start).toISOString():null,
    outsideHours,reason:String(profile?.closure_reason||"").slice(0,180),
  };
}
export function normalizeCompanySlug(name) {
  return String(name??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60);
}
export function validPublicSlug(value) {
  const slug=normalizeCompanySlug(value);
  const reserved=new Set(["loja","login","entrar","pesquisa","mesa","admin","app","api","assets","favicon","site","status","docs"]);
  return /^[a-z0-9][a-z0-9-]{2,59}$/.test(slug)&&!reserved.has(slug);
}
export function channelLabel(type) {
  return ({delivery:"Delivery",pickup:"Retirada",table:"Mesa"})[type]||"Canal";
}

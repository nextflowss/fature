// Validate requested local appointment time against weekly schedule.
// This is a request, not a confirmed reserved slot.
const minute=t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(t))?Number(t.slice(0,2))*60+Number(t.slice(3)):null;
export function requestedTimeAllowed(profile,date,time){
 if(profile?.enforce_opening_hours!==true)return true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date)))return false;
 const timestamp=Date.parse(date+"T12:00:00Z");
 if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==date)return false;
 const at=minute(time);
 if(at===null)return false;
 const weekday=new Date(timestamp).getUTCDay();
 const hours=Array.isArray(profile.opening_hours)?profile.opening_hours:[];
 const current=hours.find(row=>row.weekday===weekday);
 const previous=hours.find(row=>row.weekday===(weekday+6)%7);
 const today=(current?.enabled?current.periods||[]:[]).some(p=>{
  const a=minute(p.start),b=minute(p.end);
  return a!==null&&b!==null&&at>=a&&(b>a?at<b:true);
 });
 if(today)return true;
 return (previous?.enabled?previous.periods||[]:[]).some(p=>{
  const a=minute(p.start),b=minute(p.end);
  return a!==null&&b!==null&&b<a&&at<b;
 });
}

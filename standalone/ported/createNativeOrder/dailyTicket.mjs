// Sequential display tickets, distinct from the immutable order ID.
// Each organization has one StoreProfile acting as an optimistic CAS counter.
export function businessDay(now=Date.now(),timezone="America/Fortaleza"){
 try{
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));
  const fields=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return fields.year+"-"+fields.month+"-"+fields.day;
 }catch{return businessDay(now,"America/Fortaleza");}
}
export function nextTicketNumber(profile,day){
 if(profile?.ticket_day===day){
  const last=Number(profile.ticket_last_number);
  if(!Number.isSafeInteger(last)||last<1)throw Error("TICKET_COUNTER_CORRUPTED");
  return last+1;
 }
 // First day starts at 1; every subsequent business day starts at 11.
 return profile?.ticket_started_at?11:1;
}
export async function reserveDailyTicket(entity,profile,now=Date.now(),maxAttempts=12){
 if(!profile?.id||!profile.organization_id)throw Error("TICKET_STORE_MISSING");
 const day=businessDay(now,profile.business_timezone||"America/Fortaleza");
 for(let attempt=0;attempt<maxAttempts;attempt++){
  const response=await entity.filter({id:profile.id,organization_id:profile.organization_id},{limit:2});
  const rows=Array.isArray(response)?response:response?.items||[];
  if(rows.length!==1)throw Error("TICKET_STORE_MISSING");
  const current=rows[0];
  const value=nextTicketNumber(current,day);
  const query={id:current.id,organization_id:current.organization_id,
   ...(current.updated_date?{updated_date:current.updated_date}:{}),
   ticket_day:current.ticket_day===undefined?{$exists:false}:current.ticket_day,
   ticket_last_number:current.ticket_last_number===undefined?{$exists:false}:current.ticket_last_number};
  const updated=await entity.updateMany(query,{$set:{
   ticket_day:day,ticket_last_number:value,
   ...(current.ticket_started_at?{}:{ticket_started_at:new Date(now).toISOString()})
  }});
  if(updated?.updated===1)return {number:value,day};
 }
 throw Error("TICKET_COUNTER_BUSY");
}

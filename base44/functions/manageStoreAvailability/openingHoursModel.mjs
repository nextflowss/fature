// Weekly opening hours. Input is local business time, never browser local time.
const DAY_NAMES=["domingo","segunda","terca","quarta","quinta","sexta","sabado"];
export const DEFAULT_BUSINESS_TIMEZONE="America/Fortaleza";
export const BUSINESS_TIMEZONES=["America/Fortaleza","America/Sao_Paulo","America/Manaus","America/Belem","America/Cuiaba","America/Rio_Branco"];
export function checkTimeZone(value){
 const tz=String(value||DEFAULT_BUSINESS_TIMEZONE);
 if(!BUSINESS_TIMEZONES.includes(tz))throw new Error("Fuso horário da empresa inválido.");
 return tz;
}
const minutes=t=>{
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(t)))return -1;
 const [h,m]=t.split(":").map(Number);return h*60+m;
};
export function normalizeOpeningHours(value){
 if(!Array.isArray(value)||value.length!==7)throw new Error("Cadastre os sete dias da semana.");
 const seen=new Set();
 const result=[];
 for(const input of value){
  const day=Number(input?.weekday);
  if(!Number.isInteger(day)||day<0||day>6||seen.has(day))throw new Error("Os dias precisam ser únicos e válidos.");
  seen.add(day);
  if(typeof input.enabled!=="boolean")throw new Error("Informe os dias abertos.");
  const periods=input.enabled?input.periods:[];
  if(!Array.isArray(periods)||periods.length>4||(input.enabled&&!periods.length))throw new Error("Configure pelo menos um turno em cada dia habilitado.");
  const mapped=periods.map(p=>{
   const start=minutes(p?.start),end=minutes(p?.end);
   if(start<0||end<0||start===end)throw new Error("Horário inválido. Use HH:MM, com início diferente do fim.");
   return {start:p.start,end:p.end};
  }).sort((a,b)=>minutes(a.start)-minutes(b.start));
  for(let i=1;i<mapped.length;i++){
   const prior=mapped[i-1],next=mapped[i];
   if(minutes(prior.end)<=minutes(prior.start)||minutes(prior.end)>minutes(next.start))
    throw new Error("Turnos sobrepostos ou com intervalo inválido.");
  }
  result.push({weekday:day,enabled:input.enabled,periods:mapped});
 }
 return result.sort((a,b)=>a.weekday-b.weekday);
}
export function emptyOpeningHours(){
 return DAY_NAMES.map((_,weekday)=>({weekday,enabled:false,periods:[]}));
}
function timeParts(now,tz){
 const formatter=new Intl.DateTimeFormat("en-US",{timeZone:tz,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const data=Object.fromEntries(formatter.formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 const days={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6};
 return {weekday:days[data.weekday],minute:Number(data.hour)*60+Number(data.minute)};
}
export function isWithinOpeningHours(profile,now=Date.now()){
 if(profile?.enforce_opening_hours!==true)return true;
 let zone;
 try{zone=checkTimeZone(profile.business_timezone);}catch{return false;}
 const hours=Array.isArray(profile?.opening_hours)?profile.opening_hours:[];
 if(hours.length!==7)return false;
 const {weekday,minute}=timeParts(now,zone);
 const today=hours.find(x=>Number(x.weekday)===weekday);
 const previous=hours.find(x=>Number(x.weekday)===(weekday+6)%7);
 const current=(today?.enabled?today.periods||[]:[]).some(p=>{
  const start=minutes(p.start),end=minutes(p.end);
  return start>=0&&end>=0&&minute>=start&&(end>start?minute<end:true);
 });
 if(current)return true;
 // An evening shift may continue past midnight into the next calendar day.
 return (previous?.enabled?previous.periods||[]:[]).some(p=>{
  const start=minutes(p.start),end=minutes(p.end);
  return start>=0&&end>=0&&end<start&&minute<end;
 });
}
export function businessTimeLabel(profile,now=Date.now()){
 const zone=String(profile?.business_timezone||DEFAULT_BUSINESS_TIMEZONE);
 const open=isWithinOpeningHours(profile,now);
 return {open,scheduleEnabled:profile?.enforce_opening_hours===true,zone};
}

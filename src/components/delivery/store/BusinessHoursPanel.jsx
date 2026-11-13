import {useEffect,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {Clock3,Plus,X,CalendarClock,Save} from "lucide-react";
import {emptyOpeningHours,normalizeOpeningHours,BUSINESS_TIMEZONES,DEFAULT_BUSINESS_TIMEZONE,isWithinOpeningHours} from "./openingHoursModel.mjs";
import {useTenantPermissions} from "../users/useTenantPermissions.js";
const dayNames=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const field="min-h-10 min-w-0 rounded-lg border border-white/15 bg-[#0c1119] px-2.5 text-sm text-white";
const array=r=>Array.isArray(r)?r:r?.items||[];
function blankSlot(){return {start:"09:00",end:"18:00"};}
export default function BusinessHoursPanel({organizationId,currentUser}){
 const {permissions}=useTenantPermissions(organizationId,currentUser);
 const canEdit=permissions.can_edit_store===true;
 const client=useQueryClient();
 const {data:profile,isLoading}=useQuery({
  queryKey:["store-profile",organizationId],enabled:Boolean(organizationId),
  queryFn:async()=>array(await base44.entities.StoreProfile.filter({organization_id:organizationId},{limit:2}))[0]||null,
  staleTime:8000
 });
 const [hours,setHours]=useState(emptyOpeningHours());
 const [enforce,setEnforce]=useState(false);
 const [tz,setTz]=useState(DEFAULT_BUSINESS_TIMEZONE);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  if(!profile)return;
  try{setHours(normalizeOpeningHours(profile.opening_hours));}
  catch{setHours(emptyOpeningHours());}
  setEnforce(profile.enforce_opening_hours===true);
  setTz(BUSINESS_TIMEZONES.includes(profile.business_timezone)?profile.business_timezone:DEFAULT_BUSINESS_TIMEZONE);
 },[profile?.id,profile?.updated_date]);
 const patchDay=(index,updates)=>setHours(list=>list.map((day,i)=>i===index?{...day,...updates}:day));
 const setPeriod=(index,slot,key,value)=>setHours(list=>list.map((day,i)=>i===index?{
  ...day,periods:day.periods.map((p,j)=>j===slot?{...p,[key]:value}:p)
 }:day));
 const recommended=()=>setHours(dayNames.map((_,weekday)=>({
  weekday,enabled:weekday>=1&&weekday<=6,
  periods:weekday>=1&&weekday<=6?[{start:"09:00",end:"12:00"},{start:"14:00",end:"18:00"}]:[]
 })));
 const save=async()=>{
  if(!canEdit||!profile||busy)return;
  let normalized;
  try{
   normalized=normalizeOpeningHours(hours);
   if(enforce&&!normalized.some(x=>x.enabled))throw new Error("Escolha ao menos um dia aberto.");
  }catch(e){toast.error(e.message);return;}
  setBusy(true);
  try{
   const result=await base44.functions.invoke("manageStoreSchedule",{
    organization_id:organizationId,expected_updated_date:profile.updated_date,
    opening_hours:normalized,business_timezone:tz,enforce_opening_hours:enforce
   });
   if(result.data?.ok!==true)throw new Error(result.data?.error||"Horários não confirmados.");
   await client.invalidateQueries({queryKey:["store-profile",organizationId]});
   toast.success(enforce?"Horários ativados. Pedidos respeitam os turnos.":"Horários salvos sem bloquear pedidos automaticamente.");
  }catch(e){toast.error(e?.response?.data?.error||e.message||"Falha ao salvar horários.");}
  finally{setBusy(false);}
 };
 return <section className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-[#151923] p-3 sm:p-5">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><h3 className="flex items-center gap-2 text-sm font-bold text-white"><CalendarClock className="h-4 w-4 text-cyan-300"/>Horários e turnos</h3>
    <p className="mt-1 text-xs leading-5 text-slate-400">Configure manhã, tarde, noite ou turnos próprios por dia. A regra vale para novos pedidos online e não fecha o caixa.</p></div>
   <span className={"rounded-lg px-2.5 py-1.5 text-xs font-semibold "+(profile&&isWithinOpeningHours(profile)?"bg-emerald-400/10 text-emerald-200":"bg-amber-400/10 text-amber-200")}>
    {isLoading?"Verificando...":profile?.enforce_opening_hours!==true?"Horário automático desativado":isWithinOpeningHours(profile)?"Dentro do expediente":"Fora do expediente"}
   </span>
  </div>
  <label className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-slate-200">
   <input type="checkbox" checked={enforce} disabled={!canEdit} onChange={e=>setEnforce(e.target.checked)} className="mt-0.5 accent-cyan-300"/>
   <span><strong className="block text-white">Respeitar automaticamente os horários</strong>
    Desativado: o cardápio permanece disponível enquanto a loja estiver aberta manualmente. Ativado: fecha fora dos turnos cadastrados e reabre no próximo turno, exceto se houver fechamento manual.</span>
  </label>
  <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
   <label className="min-w-0 text-xs text-slate-300">Fuso horário da empresa
    <select value={tz} disabled={!canEdit} onChange={e=>setTz(e.target.value)} className={field+" mt-1 block w-full sm:w-auto"}>
     {BUSINESS_TIMEZONES.map(z=><option key={z} value={z}>{z.replace("America/","")}</option>)}
    </select>
   </label>
   <button type="button" disabled={!canEdit} onClick={recommended} className="min-h-10 rounded-xl border border-cyan-300/20 px-3 text-xs text-cyan-200 disabled:opacity-50">Preencher exemplo (seg. a sáb.)</button>
  </div>
  <div className="grid gap-2">
   {hours.map((day,index)=><div key={day.weekday} className="rounded-xl border border-white/10 bg-black/15 p-3">
    <div className="flex items-center justify-between gap-2">
     <label className="flex items-center gap-2 text-sm font-semibold text-white">
      <input type="checkbox" disabled={!canEdit} checked={day.enabled} onChange={e=>patchDay(index,{enabled:e.target.checked,periods:e.target.checked?(day.periods.length?day.periods:[blankSlot()]):[]})} className="accent-cyan-300"/>
      {dayNames[day.weekday]}
     </label>
     <button type="button" disabled={!canEdit||!day.enabled||day.periods.length>=4} onClick={()=>patchDay(index,{periods:[...day.periods,{start:"18:00",end:"22:00"}]})} className="inline-flex min-h-9 items-center gap-1 text-xs text-cyan-200 disabled:opacity-30"><Plus className="h-3.5 w-3.5"/>Turno</button>
    </div>
    {day.enabled?<div className="mt-2 grid gap-2 sm:grid-cols-2">
     {day.periods.map((period,i)=><div key={i} className="flex min-w-0 items-center gap-1.5">
       <input type="time" aria-label={dayNames[day.weekday]+" início turno "+(i+1)} disabled={!canEdit} value={period.start} onChange={e=>setPeriod(index,i,"start",e.target.value)} className={field+" w-full [color-scheme:dark]"}/>
       <span className="text-xs text-slate-500">até</span>
       <input type="time" aria-label={dayNames[day.weekday]+" fim turno "+(i+1)} disabled={!canEdit} value={period.end} onChange={e=>setPeriod(index,i,"end",e.target.value)} className={field+" w-full [color-scheme:dark]"}/>
       <button type="button" aria-label="Remover turno" disabled={!canEdit||day.periods.length<=1} onClick={()=>patchDay(index,{periods:day.periods.filter((_,j)=>j!==i)})} className="p-1 text-rose-200 disabled:opacity-30"><X className="h-4 w-4"/></button>
      </div>)}
    </div>:<p className="mt-1 text-xs text-slate-500">Fechado neste dia.</p>}
   </div>)}
  </div>
  <button type="button" onClick={save} disabled={busy||!canEdit||!profile} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40">
   <Save className="h-4 w-4"/>{busy?"Salvando...":"Salvar horários"}
  </button>
  <p className="text-[11px] leading-5 text-slate-500">Horários são opcionais. Ao ativá-los, não são aplicados retroativamente aos pedidos já registrados. Um turno pode terminar depois da meia-noite.</p>
 </section>;
}

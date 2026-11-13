import {useState} from "react";
import {base44} from "@/api/base44Client";
import {CalendarClock,X} from "lucide-react";

const field="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-cyan-400";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});

export default function ServiceRequestDialog({store,service,onClose}){
 const [draft,setDraft]=useState({name:"",phone:"",date:"",time:"",notes:""});
 const [busy,setBusy]=useState(false);
 const [done,setDone]=useState(false);
 const [error,setError]=useState("");
 const [requestKey,setRequestKey]=useState(()=>crypto.randomUUID());
 const submit=async e=>{
  e.preventDefault();if(busy||done)return;
  setBusy(true);setError("");
  try{
   const resp=await base44.functions.invoke("createServiceRequest",{
    slug:store.slug,service_product_id:service.id,
    customer_name:draft.name,customer_phone:draft.phone,
    requested_date:draft.date,requested_time:draft.time,
    notes:draft.notes,client_request_id:requestKey,website:""
   });
   if(resp.data?.ok!==true)throw new Error(resp.data?.error||"Solicitação não confirmada.");
   setDone(true);
  }catch(e){
   setError(e?.response?.data?.error||e.message||"Falha ao enviar solicitação.");
  }finally{setBusy(false);}
 };
 return <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
  <section role="dialog" aria-modal="true" aria-label={"Solicitar "+service.name} className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl sm:p-5">
   <div className="flex items-start justify-between gap-2">
    <div><h2 className="text-lg font-bold text-slate-900">{service.name}</h2><p className="mt-1 text-xs text-slate-500">Valor de referência: {money.format(service.price)} · duração estimada: {service.service_duration_minutes||30} min</p></div>
    <button type="button" aria-label="Fechar" onClick={onClose} className="rounded-lg p-2 text-slate-500"><X className="h-5 w-5"/></button>
   </div>
   {done?<div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
     <p className="flex items-center gap-2 font-bold"><CalendarClock className="h-5 w-5"/>Solicitação recebida!</p>
     <p className="mt-2 leading-6">O horário solicitado <strong>ainda não está confirmado</strong>. A equipe entrará em contato para confirmar a disponibilidade. Nenhum pagamento foi efetuado.</p>
     <button onClick={onClose} className="mt-4 min-h-11 w-full rounded-xl bg-slate-900 font-bold text-white">Concluir</button>
    </div>:<form onSubmit={submit} className="mt-4 space-y-3">
    <label className="block text-xs font-semibold text-slate-700">Seu nome<input required minLength={2} maxLength={150} value={draft.name} onChange={e=>setDraft(x=>({...x,name:e.target.value}))} className={field+" mt-1"}/></label>
    <label className="block text-xs font-semibold text-slate-700">Telefone com DDD<input type="tel" required inputMode="tel" minLength={10} maxLength={19} value={draft.phone} onChange={e=>setDraft(x=>({...x,phone:e.target.value}))} className={field+" mt-1"}/></label>
    <div className="grid grid-cols-2 gap-3">
     <label className="block text-xs font-semibold text-slate-700">Data desejada<input required type="date" value={draft.date} onChange={e=>setDraft(x=>({...x,date:e.target.value}))} className={field+" mt-1"}/></label>
     <label className="block text-xs font-semibold text-slate-700">Horário desejado<input required type="time" value={draft.time} onChange={e=>setDraft(x=>({...x,time:e.target.value}))} className={field+" mt-1"}/></label>
    </div>
    <label className="block text-xs font-semibold text-slate-700">Observações (opcional)<textarea maxLength={500} rows={2} value={draft.notes} onChange={e=>setDraft(x=>({...x,notes:e.target.value}))} className={field+" mt-1 resize-none"}/></label>
    <p className="text-xs leading-5 text-slate-500">A data e o horário são apenas uma solicitação. A empresa confirmará o agendamento; não há cobrança nesta etapa.</p>
    {error&&<p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
    <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-cyan-600 px-4 text-sm font-bold text-white disabled:opacity-45">
      {busy?"Enviando solicitação...":"Solicitar agendamento"}
    </button>
   </form>}
  </section>
 </div>;
}

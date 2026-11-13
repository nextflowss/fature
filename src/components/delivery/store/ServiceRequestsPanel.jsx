import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {CalendarDays,RefreshCcw,CheckCircle2,XCircle} from "lucide-react";
import {useTenantPermissions} from "../users/useTenantPermissions.js";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const labels={pending:"Pendente",confirmed:"Confirmado",declined:"Recusado",completed:"Concluído",cancelled:"Cancelado"};

export default function ServiceRequestsPanel({organizationId,currentUser}){
 const [busy,setBusy]=useState("");
 const client=useQueryClient();
 const {permissions}=useTenantPermissions(organizationId,currentUser);
 const canManage=permissions.can_edit_store===true;
 const query=useQuery({queryKey:["service-requests",organizationId],enabled:canManage&&!!organizationId,
  queryFn:async()=>{
   const res=await base44.functions.invoke("manageServiceRequests",{action:"list",organization_id:organizationId});
   if(res.data?.ok!==true)throw new Error(res.data?.error||"Falha na consulta.");
   return res.data.requests||[];
  },staleTime:15000,refetchInterval:30000});
 const change=async(row,status)=>{
  if(busy||!canManage)return;
  if(!window.confirm(status==="confirmed"?"Confirmar esta solicitação para a agenda da empresa? O cliente deve ser avisado pela equipe.":"Atualizar a situação da solicitação?"))return;
  setBusy(row.id);
  try{
   const resp=await base44.functions.invoke("manageServiceRequests",{action:"update",organization_id:organizationId,
    id:row.id,status,expected_updated_date:row.updated_date});
   if(resp.data?.ok!==true)throw new Error(resp.data?.error||"Alteração não confirmada.");
   await client.invalidateQueries({queryKey:["service-requests",organizationId]});
   toast.success("Agendamento atualizado. Avise o cliente pelo canal combinado.");
  }catch(e){toast.error(e?.response?.data?.error||e.message||"Não foi possível atualizar o agendamento.");}
  finally{setBusy("");}
 };
 const records=query.data||[];
 return <section className="space-y-3 rounded-xl border border-white/10 bg-[#151923] p-3 sm:p-5">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><h2 className="flex items-center gap-2 text-base font-bold text-white"><CalendarDays className="h-5 w-5 text-cyan-300"/>Solicitações de serviços</h2>
    <p className="mt-1 text-xs text-slate-400">Pedidos de agendamento do catálogo. Solicitações ainda não são horários reservados nem pagamentos recebidos.</p></div>
   <button type="button" onClick={()=>void query.refetch()} disabled={query.isFetching} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs text-slate-200">
    <RefreshCcw className="h-3.5 w-3.5"/>Atualizar
   </button>
  </div>
  {!canManage&&<p className="text-xs text-amber-200">Somente o responsável da empresa pode consultar os agendamentos.</p>}
  {query.isLoading&&<p className="p-5 text-center text-sm text-slate-400">Carregando solicitações...</p>}
  {query.isError&&<p role="alert" className="rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-xs text-rose-200">Não foi possível consultar as solicitações. Nenhuma foi apagada.</p>}
  {!query.isLoading&&!query.isError&&records.length===0&&<p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-slate-400">Nenhuma solicitação recebida.</p>}
  <div className="grid gap-2">
   {records.map(row=><article key={row.id} className="rounded-xl border border-white/10 bg-[#0b1018] p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
     <p className="font-bold text-white">{row.service_name}</p>
     <span className={"rounded-full px-2 py-1 font-semibold "+(row.status==="confirmed"?"bg-emerald-400/10 text-emerald-200":row.status==="pending"?"bg-amber-300/10 text-amber-100":"bg-white/10 text-slate-300")}>{labels[row.status]||row.status}</span>
    </div>
    <p className="mt-2 text-slate-200">{row.customer_name} · {row.customer_phone}</p>
    <p className="mt-1 text-slate-400">Solicitado para {row.requested_date?.split("-").reverse().join("/")} às {row.requested_time} · {money.format(Number(row.price_quoted||0))}</p>
    {row.notes&&<p className="mt-2 rounded-lg bg-white/5 p-2 text-slate-400">{row.notes}</p>}
    {["pending","confirmed"].includes(row.status)&&canManage&&<div className="mt-3 flex flex-wrap gap-2">
     {row.status==="pending"&&<button type="button" disabled={Boolean(busy)} onClick={()=>change(row,"confirmed")} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-400/25 px-3 font-semibold text-emerald-200 disabled:opacity-40"><CheckCircle2 className="h-4 w-4"/>Confirmar</button>}
     {row.status==="confirmed"&&<button type="button" disabled={Boolean(busy)} onClick={()=>change(row,"completed")} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-cyan-300/20 px-3 font-semibold text-cyan-200 disabled:opacity-40">Concluir</button>}
     <button type="button" disabled={Boolean(busy)} onClick={()=>change(row,row.status==="pending"?"declined":"cancelled")} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-400/20 px-3 font-semibold text-rose-200 disabled:opacity-40"><XCircle className="h-4 w-4"/>Recusar / cancelar</button>
    </div>}
   </article>)}
  </div>
 </section>;
}

import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {CheckCircle2,WalletCards,MessageCircle,RefreshCw} from "lucide-react";
const money=cents=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);
const bands=[["Até R$ 2.000,00","R$ 0,00"],["Acima de R$ 2.000,00 até R$ 4.999,99","R$ 69,90"],["A partir de R$ 5.000,00, sem teto","R$ 129,90"]];
export default function BillingPanel({organizationId,currentUser}){
 const client=useQueryClient();
 const [busy,setBusy]=useState("");
 const [reference,setReference]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const invoke=async(action,extra={})=>{
  const res=await base44.functions.invoke("manageFaturePlan",{action,organization_id:organizationId,...extra});
  if(res.data?.ok!==true)throw Error(res.data?.error||"Não foi possível consultar o plano.");
  return res.data;
 };
 const query=useQuery({queryKey:["fature-plan-statement",organizationId,currentUser?.email],queryFn:()=>invoke("statement"),enabled:Boolean(organizationId),staleTime:15000,refetchOnWindowFocus:true});
 const act=async(action,extra={})=>{
  if(busy)return;setBusy(action);
  try{
   await invoke(action,extra);
   await Promise.all([client.invalidateQueries({queryKey:["fature-plan-access",organizationId]}),client.invalidateQueries({queryKey:["fature-plan-statement",organizationId]})]);
   setReference("");setConfirmed(false);
   toast.success(action==="request_agent"?"Solicitação enviada. Aguarde a confirmação do pagamento.":action==="confirm_agent"?"Pagamento confirmado pela administração. Agente liberado.":"Acesso do agente revogado.");
  }catch(error){toast.error(error?.response?.data?.error||error.message||"Não foi possível concluir a solicitação.");}
  finally{setBusy("");}
 };
 const state=query.data;
 return <section className="space-y-4">
 <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-white">Plano e mensalidade</h2><p className="text-xs text-slate-400">Faixas por faturamento próprio no mês de referência.</p></div><button onClick={()=>query.refetch()} disabled={query.isFetching} aria-label="Atualizar plano" className="rounded-xl border border-white/10 p-3"><RefreshCw className={"h-4 w-4 "+(query.isFetching?"animate-spin":"")}/></button></div>
 <div className="grid gap-2 md:grid-cols-3">{bands.map(([label,price])=><div key={price} className="rounded-xl border border-white/10 p-4"><p className="text-xs text-slate-400">{label}</p><p className="mt-2 text-xl font-bold text-white">{price}<span className="text-xs font-normal text-slate-400"> / mês</span></p></div>)}</div>
 <p className="flex items-start gap-2 text-xs text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0"/>Todos os planos incluem avisos automáticos gratuitos de status pelo WhatsApp.</p>
 {query.isLoading?<p role="status" className="text-sm text-slate-400">Conferindo faturamento da competência...</p>:query.isError||!state?<p role="alert" className="rounded-xl border border-rose-400/20 p-3 text-sm text-rose-200">Não foi possível confirmar o plano. Nenhum valor ou contratação foi presumido.</p>:<>
 <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 space-y-3"><h3 className="flex items-center gap-2 font-semibold"><WalletCards className="h-5 w-5 text-cyan-300"/>Competência {state.competence.split("-").reverse().join("/")}</h3>
 <div className="grid grid-cols-2 gap-2">{[["Recebimentos confirmados",state.revenue_cents],["Mensalidade base estimada",state.base_fee_cents],["Adicional contratado",state.agent_fee_cents],["Total da competência (estimado)",state.total_cents]].map(([label,value])=><div key={label} className="rounded-xl border border-white/10 p-3"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 text-lg font-bold">{money(value)}</p></div>)}</div>
 <p className="text-xs text-slate-400">Adicional já confirmado: {money(state.agent_paid_cents)}. A mensalidade base varia até o fechamento do mês. Nenhum débito automático foi realizado.</p></section>
 <section className="rounded-2xl border border-white/10 p-4 space-y-3"><div><h3 className="flex items-center gap-2 font-semibold"><MessageCircle className="h-5 w-5 text-emerald-300"/>Agente de vendas WhatsApp</h3><p className="mt-1 text-xl font-bold">R$ 189,90<span className="text-xs font-normal text-slate-400"> / mês</span></p></div>
 <p className="text-xs text-slate-400">Atendimento, vendas e follow-up com IA. Requer faixa paga e confirmação do adicional a cada competência.</p>
 {state.agent_active?<p className="text-sm font-semibold text-emerald-300">Ativo nesta competência.</p>:state.agent_state==="requested"?<p className="text-sm text-amber-200">Solicitação pendente de pagamento confirmado.</p>:state.agent_state==="revoked"?<p className="text-sm text-rose-200">Acesso revogado. Contate o suporte.</p>:state.eligible?<button disabled={!!busy} onClick={()=>{if(window.confirm("Solicitar contratação por R$ 189,90 nesta competência? O agente só será liberado após confirmação do pagamento."))act("request_agent");}} className="min-h-11 rounded-xl bg-cyan-300 px-4 text-sm font-bold text-black">Solicitar agente · R$ 189,90</button>:<p className="text-sm text-slate-400">Disponível quando os recebimentos do mês ultrapassarem R$ 2.000,00.</p>}
 {currentUser?.role==="admin"&&state.can_confirm&&state.agent_state==="requested"&&<div className="space-y-2 border-t border-white/10 pt-3"><p className="text-xs text-amber-200">Administração: valide o comprovante fora do sistema antes de confirmar.</p><input value={reference} onChange={e=>setReference(e.target.value)} maxLength={120} placeholder="Referência do pagamento recebido" className="w-full rounded-lg border border-white/10 bg-black p-3 text-sm"/><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo o recebimento real de R$ 189,90.</label><button disabled={!!busy||!confirmed||reference.trim().length<4} onClick={()=>act("confirm_agent",{payment_confirmed:true,payment_reference:reference.trim()})} className="rounded-xl bg-emerald-400 px-4 py-3 text-xs font-bold text-black disabled:opacity-40">Confirmar pagamento e liberar agente</button></div>}
 {currentUser?.role==="admin"&&state.can_confirm&&state.agent_active&&<button disabled={!!busy} onClick={()=>{if(window.confirm("Revogar o acesso nesta competência? Isso não executa estorno."))act("revoke_agent");}} className="rounded-lg border border-rose-400/25 px-3 py-2 text-xs text-rose-200">Revogar acesso</button>}
 </section></>}
 </section>;
}

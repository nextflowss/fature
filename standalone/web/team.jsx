import React,{useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {getTeam,setTeamActive} from "./client.mjs";
export default function Team({organizationId}){
 const team=useQuery({queryKey:["native-team",organizationId],queryFn:getTeam,retry:false});
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function update(member){
  if(busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   await setTeamActive(member.id,!member.active);
   const fresh=await team.refetch();if(fresh.isError)throw Error("Alteração registrada, mas não foi possível recarregar a equipe.");
   setNotice(member.active?"Acesso desativado.":"Acesso reativado.");
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <section className="max-w-3xl"><h2 className="mb-2 text-xl font-bold">Equipe</h2>
 <p className="mb-4 text-sm text-slate-400">Gerencie o acesso dos colaboradores. Novas contas e recuperação de senha são feitas pelo suporte nesta versão.</p>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {team.isLoading?<p>Carregando equipe...</p>:team.isError?<p role="alert">Não foi possível carregar a equipe. <button type="button" onClick={()=>team.refetch()}>Tentar novamente</button></p>:team.data.items.length===0?<p>Nenhum colaborador cadastrado.</p>:<ul className="grid gap-2">{team.data.items.map(m=><li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-4"><div><strong className="break-all">{m.email}</strong><p className="text-sm text-slate-400">{m.active?"Ativo":"Inativo"}</p></div><button type="button" disabled={busy} onClick={()=>update(m)} className="rounded-lg border border-white/15 px-4 py-2">{m.active?"Desativar":"Reativar"}</button></li>)}</ul>}
 </section>;
}

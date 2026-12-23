import {useMemo,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";
import {Check,Mail,Plus,RefreshCcw,Search,ShieldCheck,Users,X} from "lucide-react";
import {DEFAULT_ROLE_PERMISSIONS,PERMISSION_KEYS,STAFF_LABELS,normalizeStaffPermissions} from "./teamPermissions.mjs";
import {useTenantPermissions} from "./useTenantPermissions.js";

const input="mt-1 min-h-10 w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 text-sm text-white outline-none focus:border-cyan-400/50";
const roles=[["manager","Gerente"],["cashier","Caixa"],["attendant","Atendente"],["kitchen","Cozinha"]];
const labels={
  can_operate_pos:["Operar PDV","Criar pedidos e salvar comandas"],
  can_operate_kitchen:["Movimentar pedidos","Avançar etapas na cozinha"],
  can_close_table:["Fechar mesas","Registrar pagamento e fechar a conta"],
  can_cancel_orders:["Cancelar pedidos","Cancelar antes do fechamento"],
  can_adjust_items:["Editar itens","Alterar quantidades, itens e descontos no PDV"],
  can_change_payment:["Receber pagamentos","Confirmar pagamentos no caixa"],
};
const blank=()=>({email:"",name:"",staff_role:"attendant",active:true,permissions:{...DEFAULT_ROLE_PERMISSIONS.attendant}});
export default function TenantUsersPanel({organizationId,currentUser}){
  const cache=useQueryClient();
  const {permissions,loading:loadingRights}=useTenantPermissions(organizationId,currentUser);
  const mayManage=permissions.can_manage_team===true;
  const [showInactive,setShowInactive]=useState(false);
  const [search,setSearch]=useState("");
  const [modal,setModal]=useState(null);
  const [busy,setBusy]=useState(false);
  const query=useQuery({
    queryKey:["tenant-team",organizationId,currentUser?.email],
    enabled:!!organizationId&&mayManage,
    queryFn:async()=>{
      const res=await base44.functions.invoke("manageTenantUsers",{action:"list",organization_id:organizationId});
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Falha ao consultar colaboradores.");
      return res.data.team||[];
    },
    staleTime:10000,refetchOnWindowFocus:true,
  });
  const rows=useMemo(()=>(query.data||[]).filter(row=>(showInactive||row.active)&&
    (!search||(String(row.name||"")+" "+row.email+" "+row.staff_role).toLowerCase().includes(search.toLowerCase()))),
    [query.data,showInactive,search]);
  const openNew=()=>setModal({type:"create",data:blank()});
  const openEdit=row=>setModal({type:"edit",id:row.id,expected_updated_date:row.updated_date,
    data:{email:row.email,name:row.name,staff_role:row.staff_role||"attendant",active:row.active,
      permissions:Object.fromEntries(PERMISSION_KEYS.map(key=>[key,row[key]===true]))}});
  const change=(name,value)=>setModal(prev=>({...prev,data:{...prev.data,[name]:value}}));
  const setRole=role=>setModal(prev=>({...prev,data:{...prev.data,staff_role:role,permissions:{...DEFAULT_ROLE_PERMISSIONS[role]}}}));
  const setPermission=(key,checked)=>setModal(prev=>{
    const next={...prev.data.permissions,[key]:checked};
    if(key==="can_operate_pos"&&!checked){next.can_close_table=false;next.can_adjust_items=false;next.can_change_payment=false;}
    if(["can_close_table","can_adjust_items","can_change_payment"].includes(key)&&checked)next.can_operate_pos=true;
    return {...prev,data:{...prev.data,permissions:next}};
  });
  const perform=async(action,extra,success)=>{
    if(busy)return;
    setBusy(true);
    try{
      const res=await base44.functions.invoke("manageTenantUsers",{action,organization_id:organizationId,...extra});
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Ação não confirmada.");
      await Promise.all([cache.invalidateQueries({queryKey:["tenant-team",organizationId]}),
        cache.invalidateQueries({queryKey:["tenant-permissions",organizationId]})]);
      toast.success(success);
      setModal(null);
    }catch(e){toast.error(e?.response?.data?.error||e?.message||"Não foi possível concluir.");}
    finally{setBusy(false);}
  };
  const submit=()=>{
    if(!modal||busy)return;
    const data=modal.data,email=String(data.email||"").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){toast.error("Informe um e-mail válido.");return;}
    const payload={email,name:String(data.name||"").trim(),staff_role:data.staff_role,
      permissions:normalizeStaffPermissions(data.permissions,data.staff_role),active:data.active};
    if(modal.type==="create")perform("invite",payload,"Convite enviado ao colaborador.");
    else perform("update",{...payload,id:modal.id,expected_updated_date:modal.expected_updated_date},"Permissões atualizadas.");
  };
  const toggleActive=row=>{
    if(row.access_role!=="staff")return;
    if(!window.confirm((row.active?"Inativar ":"Reativar ")+(row.name||row.email)+" nesta empresa?"))return;
    perform("update",{id:row.id,expected_updated_date:row.updated_date,name:row.name||"",
      staff_role:row.staff_role||"attendant",active:!row.active,
      permissions:Object.fromEntries(PERMISSION_KEYS.map(k=>[k,row[k]===true]))},
      row.active?"Colaborador inativado.":"Colaborador reativado.");
  };
  if(loadingRights)return <p className="p-5 text-sm text-slate-400">Verificando permissões...</p>;
  if(!mayManage)return <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs text-amber-200">Somente o proprietário da empresa ou administrador pode gerenciar usuários.</div>;
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2"><Users className="h-5 w-5 text-cyan-300"/><h2 className="text-base font-bold text-white">Usuários</h2></div><p className="mt-1 text-xs leading-5 text-slate-400">Cada conta tem vínculo permanente com uma empresa. Para voltar à equipe, reative o cadastro existente.</p></div>
      <button onClick={openNew} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-black"><Plus className="h-4 w-4"/>Novo usuário</button>
    </header>
    <div className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-[170px] flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input aria-label="Pesquisar usuários" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar nome ou e-mail" className={input+" mt-0 pl-10"}/></label>
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)} className="accent-cyan-300"/>Exibir inativos (arquivados)</label>
      <button disabled={query.isFetching} onClick={()=>query.refetch()} aria-label="Atualizar usuários" className="rounded-xl border border-white/10 p-3 text-slate-300 disabled:opacity-40"><RefreshCcw className="h-4 w-4"/></button>
    </div>
    {query.isError&&<p role="alert" className="rounded-xl bg-rose-400/10 p-3 text-xs text-rose-200">{query.error?.message||"Falha ao carregar."}</p>}
    {query.isLoading&&<p className="py-6 text-center text-xs text-slate-400">Carregando usuários...</p>}
    {!query.isLoading&&!query.isError&&rows.length===0&&<p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">Nenhum usuário encontrado.</p>}
    {!query.isLoading&&!query.isError&&rows.length>0&&<div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full min-w-[580px] text-left text-xs"><thead className="bg-white/5 text-slate-400"><tr><th className="p-3 font-semibold">Nome / e-mail</th><th className="p-3 font-semibold">Função</th><th className="p-3 font-semibold">Situação</th><th className="p-3 text-right font-semibold">Ações</th></tr></thead>
      <tbody className="divide-y divide-white/10">{rows.map(row=><tr key={row.id} className="text-slate-200">
        <td className="p-3"><strong className="block text-white">{row.name||"Sem nome cadastrado"}</strong><span className="mt-0.5 block text-slate-400">{row.email}</span></td>
        <td className="p-3">{row.access_role==="owner"?"Proprietário":STAFF_LABELS[row.staff_role]||"Colaborador"}</td>
        <td className="p-3"><span className={"rounded-full px-2 py-1 text-[11px] font-semibold "+(row.active?"bg-emerald-400/10 text-emerald-300":"bg-slate-400/10 text-slate-400")}>{row.active?"Ativo":"Inativo"}</span></td>
        <td className="p-3"><div className="flex justify-end gap-1.5">{row.access_role==="staff"?<>
          <button onClick={()=>openEdit(row)} className="rounded-lg border border-white/15 px-3 py-2 font-semibold text-slate-200 hover:bg-white/5">Editar</button>
          <button onClick={()=>toggleActive(row)} disabled={busy} className={"rounded-lg border px-3 py-2 font-semibold disabled:opacity-40 "+(row.active?"border-rose-400/20 text-rose-300":"border-emerald-400/20 text-emerald-300")}>{row.active?"Inativar":"Ativar"}</button>
          {row.active&&row.status==="sent"&&<button aria-label="Reenviar convite" onClick={()=>perform("resend",{id:row.id},"Convite reenviado.")} disabled={busy} className="rounded-lg border border-white/10 p-2 text-slate-300 disabled:opacity-40"><Mail className="h-4 w-4"/></button>}
        </>:<span className="flex items-center gap-1 text-[11px] text-slate-500"><ShieldCheck className="h-4 w-4"/>Protegido</span>}</div></td>
      </tr>)}</tbody></table>
    </div>}
    <p className="text-[11px] leading-5 text-slate-500">Inativar preserva o cadastro, pedidos e histórico. A conta permanece vinculada à empresa original. Para reativar, exiba os inativos. Senhas são gerenciadas pelo sistema de autenticação.</p>
    {modal&&<div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 p-2 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setModal(null);}}>
      <div role="dialog" aria-modal="true" aria-label={modal.type==="create"?"Convidar usuário":"Editar permissões"} className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#151a24] shadow-2xl">
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 p-4"><div><h3 className="text-base font-bold text-white">{modal.type==="create"?"Convidar colaborador":"Editar usuário"}</h3><p className="mt-1 text-xs text-slate-400">Defina a função e as permissões.</p></div><button aria-label="Fechar" onClick={()=>setModal(null)} disabled={busy} className="rounded-lg p-2 text-slate-300"><X className="h-5 w-5"/></button></header>
        <div className="space-y-4 overflow-y-auto p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-300">E-mail *<input type="email" autoComplete="off" required disabled={modal.type!=="create"||busy} value={modal.data.email} onChange={e=>change("email",e.target.value)} placeholder="nome@empresa.com" className={input}/></label>
            <label className="text-xs text-slate-300">Nome (opcional)<input maxLength={100} disabled={busy} value={modal.data.name} onChange={e=>change("name",e.target.value)} placeholder="Nome do colaborador" className={input}/></label>
            <label className="text-xs text-slate-300">Função *<select disabled={busy} value={modal.data.staff_role} onChange={e=>setRole(e.target.value)} className={input}>{roles.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            {modal.type==="edit"&&<label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" disabled={busy} checked={modal.data.active} onChange={e=>change("active",e.target.checked)} className="accent-cyan-300"/>Usuário ativo</label>}
          </div>
          <div className="space-y-2 rounded-xl border border-white/10 p-3"><p className="mb-3 text-xs font-bold text-white">Permissões deste usuário</p>
            {PERMISSION_KEYS.map(key=><label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-black/15 px-3 py-2.5">
              <span className="min-w-0"><strong className="block text-xs text-slate-200">{labels[key][0]}</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{labels[key][1]}</span></span>
              <input type="checkbox" disabled={busy||(!modal.data.permissions.can_operate_pos&&["can_close_table","can_adjust_items","can_change_payment"].includes(key))} checked={Boolean(modal.data.permissions[key])} onChange={e=>setPermission(key,e.target.checked)} className="h-4 w-4 shrink-0 accent-cyan-300"/>
            </label>)}
          </div>
          <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/5 p-3 text-xs leading-5 text-slate-300">As senhas não são definidas aqui. Cada colaborador usa o convite e sua própria conta.</div>
        </div>
        <footer className="flex shrink-0 justify-end gap-2 border-t border-white/10 p-4"><button disabled={busy} onClick={()=>setModal(null)} className="min-h-10 rounded-xl border border-white/10 px-4 text-xs font-bold text-slate-300">Cancelar</button><button disabled={busy||!modal.data.email||!modal.data.staff_role} onClick={submit} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"><Check className="h-4 w-4"/>{busy?"Salvando...":modal.type==="create"?"Enviar convite":"Salvar permissões"}</button></footer>
      </div>
    </div>}
  </section>;
}

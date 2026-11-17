import {useCallback,useEffect,useState} from "react";
import {base44} from "@/api/base44Client";
import {CheckCircle2,AlertTriangle,RefreshCcw,KeyRound,ExternalLink,FlaskConical} from "lucide-react";

const errorText=e=>{
 const code=e?.response?.data?.code;
 const diagnostic=e?.response?.data?.diagnostic;
 if(code==="OPENAI_NETWORK"){
  if(diagnostic==="DNS")return "O servidor não conseguiu resolver api.openai.com (DNS). Verifique o acesso externo do servidor.";
  if(diagnostic==="TLS")return "Falha na conexão segura HTTPS com a OpenAI (TLS). Verifique a rede do servidor.";
  if(diagnostic==="CONNECTIVITY")return "O servidor não conseguiu estabelecer conexão com a OpenAI. Verifique o acesso externo do servidor.";
  if(diagnostic==="INVALID_HEADER")return "O servidor rejeitou o cabeçalho da requisição. Confira o segredo da OpenAI no servidor, sem espaços adicionais.";
  if(diagnostic==="UNSUPPORTED_SIGNAL")return "O ambiente de execução não aceitou a configuração de timeout. Verifique a versão atualizada do backend.";
  if(diagnostic==="REDIRECT")return "O servidor recusou a opção de redirecionamento da chamada. Atualize o backend para a versão corrigida.";
  return "O servidor não conseguiu acessar a OpenAI. A chave foi encontrada, mas ainda não foi validada; confira o backend e o acesso à API.";
 }
 return e?.response?.data?.error||e?.message||"Não foi possível verificar a OpenAI.";
};
export default function NexOpenAIStatus({organizationId,compact=false}){
 const [state,setState]=useState(null);
 const [checking,setChecking]=useState(false);
 const [testing,setTesting]=useState(false);
 const [tested,setTested]=useState(false);
 const [error,setError]=useState("");
 const refresh=useCallback(async()=>{
  if(!organizationId)return;
  setChecking(true);setError("");
  try{
   const response=await base44.functions.invoke("previewNex",{action:"provider_status",organization_id:organizationId});
   if(response.data?.ok!==true)throw new Error(response.data?.error||"Status indisponível.");
   setState(response.data);setTested(false);
  }catch(err){setState(null);setError(errorText(err));}
  finally{setChecking(false);}
 },[organizationId]);
 useEffect(()=>{void refresh();},[refresh]);
 const test=async()=>{
  if(testing||checking||state?.configured!==true)return;
  setTesting(true);setTested(false);setError("");
  try{
   const response=await base44.functions.invoke("previewNex",{action:"provider_test",organization_id:organizationId});
   if(response.data?.ok!==true||response.data?.connected!==true)throw new Error(response.data?.error||"Resposta de teste não confirmada.");
   setTested(true);
  }catch(err){setError(errorText(err));}
  finally{setTesting(false);}
 };
 const configured=state?.configured===true;
 return <div className={"min-w-0 rounded-xl border p-3 "+(configured?"border-cyan-300/20 bg-cyan-300/[0.04]":"border-amber-400/20 bg-amber-400/[0.04]")}>
  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
   <div className="min-w-0">
    <p className="flex items-center gap-2 text-xs font-bold text-white"><KeyRound className="h-4 w-4 shrink-0 text-cyan-300"/>API OpenAI — Nex IA</p>
    <p className="mt-1 text-[11px] leading-5 text-slate-400">
     {checking?"Verificando chave no servidor...":!state?"Verificação pendente":
      !configured?"Aguardando a chave da API no servidor":tested?"Conexão real confirmada pela OpenAI":
      "Chave cadastrada no servidor · teste necessário"}
     {state?.model?" · "+state.model:""}
    </p>
   </div>
   <div className="flex flex-wrap gap-2">
    <button type="button" onClick={()=>void refresh()} disabled={checking||testing}
     className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-[11px] font-semibold text-slate-200 disabled:opacity-40">
     <RefreshCcw className={"h-3.5 w-3.5 "+(checking?"animate-spin":"")}/>Atualizar
    </button>
    {configured&&<button type="button" onClick={()=>void test()} disabled={testing||checking}
     className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-cyan-300 px-3 text-[11px] font-bold text-black disabled:opacity-40">
     <FlaskConical className="h-3.5 w-3.5"/>{testing?"Testando...":"Testar conexão"}
    </button>}
   </div>
  </div>
  {tested&&<p role="status" className="mt-2 flex items-center gap-2 text-xs text-emerald-300">
   <CheckCircle2 className="h-4 w-4"/>A OpenAI respondeu ao teste. Nenhuma mensagem foi enviada ao WhatsApp.
  </p>}
  {error&&<p role="alert" className="mt-2 flex items-start gap-2 text-xs text-rose-300">
   <AlertTriangle className="h-4 w-4 shrink-0"/>{error}
  </p>}
  {(!configured||!compact)&&<div className="mt-3 text-[11px] leading-5 text-slate-300">
   {configured
    ?"A chave fica protegida no servidor do Next Delivery. O teste faz uma chamada à API e pode consumir uma pequena quantidade de créditos."
    :<><p>O administrador deve cadastrar a chave na área de configurações seguras do sistema, com o nome exato:</p>
      <code className="mt-1 inline-block max-w-full select-all break-all rounded-md border border-white/10 bg-black/25 px-2 py-1 font-mono text-xs text-cyan-200">NEXTDELIVERY_OPENAI_API_KEY</code>
      <p className="mt-1">Não coloque a chave no chat, no código ou no campo de personalidade.</p></>}
   {!compact&&!configured&&<div className="mt-2 flex flex-wrap gap-3">
    <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 text-cyan-200 underline underline-offset-2">
     Criar chave da API <ExternalLink className="h-3 w-3"/>
    </a>
   </div>}
  </div>}
 </div>;
}
import {useEffect,useState} from "react";
import {RefreshCw} from "lucide-react";

export default function LoadingState({label="Carregando dados...",compact=false}) {
  const [slow,setSlow]=useState(false);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setSlow(true),7000);
    return ()=>window.clearTimeout(timer);
  },[]);
  return <div role="status" aria-live="polite" className={"flex flex-col items-center justify-center gap-3 text-center "+(compact?"min-h-[170px]":"min-h-[330px]")}>
    <RefreshCw className="h-6 w-6 animate-spin text-cyan-300" aria-hidden="true"/>
    <p className="text-sm text-slate-400">{slow?"O carregamento está demorando mais que o normal.":label}</p>
    {slow&&<button type="button" onClick={()=>window.location.reload()} className="min-h-11 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 text-xs font-semibold text-cyan-200">Recarregar página</button>}
  </div>;
}

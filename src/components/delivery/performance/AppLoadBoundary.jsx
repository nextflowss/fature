import React from "react";
import {AlertTriangle,RefreshCw} from "lucide-react";

/** Last-resort recovery for chunk/network or render failures on independent pages. */
export default class AppLoadBoundary extends React.Component {
  constructor(props){super(props);this.state={failed:false};}
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error){console.error("nextdelivery_screen_render_failed",error?.name||"unknown");}
  render(){
    if(!this.state.failed)return this.props.children;
    return <div role="alert" className="mx-auto my-4 max-w-xl rounded-2xl border border-amber-400/20 bg-[#171a21] p-4 text-slate-100 sm:p-5">
      <div className="flex items-start gap-2"><AlertTriangle className="h-5 w-5 shrink-0 text-amber-300"/><div>
        <h2 className="text-sm font-bold text-white">Não foi possível abrir esta tela</h2>
        <p className="mt-2 text-xs leading-6 text-slate-300">Pode ser uma falha temporária de rede. Verifique se a conexão está ativa e tente novamente. Antes de repetir uma operação financeira, confira se ela já foi concluída.</p>
      </div></div>
      <button type="button" onClick={()=>window.location.reload()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950"><RefreshCw className="h-4 w-4"/>Recarregar página</button>
    </div>;
  }
}

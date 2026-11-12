import React from "react";
import {AlertTriangle, RefreshCcw} from "lucide-react";

/**
 * Contém falhas de renderização da área Configurações sem derrubar o Dashboard.
 * Renderização inválida deve mostrar instrução de recuperação, nunca tela branca.
 */
export default class SettingsErrorBoundary extends React.Component {
  constructor(props){
    super(props);
    this.state={hasError:false};
    this.retry=this.retry.bind(this);
  }
  static getDerivedStateFromError(){return {hasError:true};}
  componentDidCatch(error,info){
    console.error("settings_render_error",error,info?.componentStack);
  }
  retry(){this.setState({hasError:false});}
  render(){
    if(!this.state.hasError)return this.props.children;
    return <section role="alert" className="mx-auto max-w-xl rounded-2xl border border-amber-400/25 bg-[#1e1a14] p-5 text-slate-100 shadow-lg">
      <div className="flex items-center gap-2 text-amber-200">
        <AlertTriangle className="h-5 w-5" aria-hidden="true"/>
        <h2 className="text-base font-bold">Não foi possível exibir as configurações</h2>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">Ocorreu um erro ao abrir este formulário. Seus dados permanecem salvos. Você pode tentar novamente; se persistir, atualize a página.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={this.retry} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-black"><RefreshCcw className="h-4 w-4"/>Tentar novamente</button>
        <button type="button" onClick={()=>window.location.reload()} className="min-h-10 rounded-xl border border-white/15 px-4 text-xs font-bold text-slate-200">Atualizar a página</button>
      </div>
    </section>;
  }
}

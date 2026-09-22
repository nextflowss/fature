import { useState } from "react";
import { ArrowLeft, ArrowRight, BarChart3, Smartphone, Sparkles } from "lucide-react";

const questions = [
  { q: "Para entender como sua loja está indo, você precisa juntar informações de relatórios ou telas diferentes?", help: "Queremos saber quanto trabalho existe hoje até chegar a uma visão geral da operação.", opts: ["Não, vejo tudo rápido", "Às vezes", "Frequentemente", "Praticamente sempre"] },
  { q: "Você identifica rápido quais produtos mais geram faturamento, e não só os mais vendidos?", help: "Quantidade vendida e dinheiro gerado podem contar histórias diferentes.", opts: ["Sim, facilmente", "Preciso filtrar relatórios", "Faço contas por fora", "Não acompanho"] },
  { q: "Você consegue ver facilmente seus melhores clientes e quem compra novamente?", help: "Essa leitura ajuda a entender quem realmente movimenta e retorna à loja.", opts: ["Sim", "Parcialmente", "Preciso procurar", "Não acompanho"] },
  { q: "Qual informação você mais gostaria de enxergar em poucos cliques no celular?", help: "Escolha o que mais ajudaria sua gestão no dia a dia.", opts: ["Faturamento e pedidos", "Produtos e ranking", "Clientes e recorrência", "Financeiro e cancelamentos"] },
  { q: "Um painel que organizasse esses dados automaticamente ajudaria sua gestão?", help: "Tudo reunido em uma leitura simples, sem precisar abrir vários relatórios.", opts: ["Ajudaria muito", "Provavelmente", "Talvez", "Pouco"] },
];

export default function ResearchQuiz() {
  const [step, setStep] = useState(-1);
  const [answers, setAnswers] = useState([]);
  const total = questions.length;
  const finished = step >= total;
  const whatsappUrl = "https://wa.me/559891733625?text=" + encodeURIComponent("Oi! Tenho interesse em assinar o Next Delivery por R$ 29,90/mês. Gostaria de saber como faço para ativar meu acesso.");
  const subscribe = () => window.open(whatsappUrl, "_blank", "noopener,noreferrer");
  const choose = (value) => { const next = [...answers]; next[step] = value; setAnswers(next); setStep(step + 1); };

  if (step < 0) return <Shell progress={0}><div className="text-center"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-300/10"><BarChart3 className="h-5 w-5 text-cyan-300" /></div><p className="mt-4 text-[9px] font-bold uppercase tracking-[.12em] text-cyan-300">Pesquisa InstaDelivery</p><h1 className="mx-auto mt-2 max-w-[22rem] text-[2rem] font-black leading-[1.08] tracking-[-.025em] text-balance sm:max-w-md sm:text-4xl">Seus dados ajudam na sua decisão?</h1><p className="mx-auto mt-3 max-w-[21rem] text-xs leading-relaxed text-slate-400 text-balance sm:max-w-md">5 perguntas rápidas sobre como você acompanha sua operação.</p><button onClick={() => setStep(0)} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-black text-black sm:w-auto">Começar <ArrowRight className="h-4 w-4" /></button></div></Shell>;

  if (finished) return <Shell progress={100}><div className="text-center"><Sparkles className="mx-auto h-6 w-6 text-cyan-300" /><p className="mt-3 text-[9px] font-bold uppercase tracking-[.12em] text-cyan-300">Conheça o Next Delivery</p><h1 className="mx-auto mt-2 max-w-[22rem] text-[2rem] font-black leading-[1.08] tracking-[-.025em] text-balance sm:max-w-md sm:text-4xl">Seus principais dados em poucos cliques.</h1><p className="mx-auto mt-3 max-w-[21rem] text-xs leading-relaxed text-slate-400 text-balance sm:max-w-md">Faturamento, produtos, clientes e financeiro em uma visão simples.</p><div className="mx-auto mt-5 max-w-xs rounded-2xl border border-cyan-400/20 bg-cyan-400/[.06] p-4"><p className="text-[11px] text-slate-400">1 usuário administrador</p><div className="mt-1 text-2xl font-black">R$ 29,90 <span className="text-xs font-normal text-slate-500">/mês</span></div><button onClick={subscribe} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-sm font-black text-black">Quero assinar <ArrowRight className="h-4 w-4" /></button></div><p className="mt-4 text-[9px] text-slate-700">Solução independente. InstaDelivery é marca de seu respectivo titular.</p></div></Shell>;

  const item = questions[step];
  return <Shell progress={(step / total) * 100}><div><p className="text-[10px] font-bold text-cyan-300">{step + 1} de {total}</p><h1 className="mt-2 max-w-lg text-[1.7rem] font-black leading-[1.12] tracking-[-.02em] text-balance sm:text-3xl">{item.q}</h1><p className="mt-2 max-w-lg text-xs leading-relaxed text-slate-500 text-pretty">{item.help}</p><div className="mt-5 space-y-2">{item.opts.map((option) => <button key={option} onClick={() => choose(option)} className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[.025] px-4 py-3 text-left text-xs font-semibold text-slate-200 transition hover:border-cyan-400/30 hover:bg-cyan-400/[.05]">{option}<ArrowRight className="h-3.5 w-3.5 text-slate-600" /></button>)}</div>{step > 0 && <button onClick={() => setStep(step - 1)} className="mt-4 inline-flex items-center gap-1 text-[11px] text-slate-500"><ArrowLeft className="h-3.5 w-3.5" /> Voltar</button>}</div></Shell>;
}

function Shell({ children, progress }) {
  return <main className="min-h-screen bg-black px-4 py-5 text-white sm:px-5 sm:py-8"><div className="mx-auto max-w-xl"><header className="mb-6 flex items-center justify-between"><div><strong className="text-sm">Next Delivery</strong><p className="text-[9px] text-slate-600">Pesquisa de gestão</p></div><div className="flex items-center gap-1 text-[10px] text-slate-500"><Smartphone className="h-3 w-3" /> ~1 min</div></header><div className="mb-6 h-1 overflow-hidden rounded-full bg-white/5"><div className="h-full bg-cyan-300 transition-all" style={{ width: `${progress}%` }} /></div>{children}</div></main>;
}

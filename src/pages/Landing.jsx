import { ArrowRight, BarChart3, Check, Clock3, LineChart, PackageSearch, ShieldCheck, Smartphone, Users } from "lucide-react";

const benefits = [
  { icon: BarChart3, title: "Faturamento sem planilha", text: "Acompanhe receita, pedidos e indicadores em uma leitura simples." },
  { icon: PackageSearch, title: "Produtos que mais vendem", text: "Veja rapidamente o que gera mais faturamento e o que merece atenção." },
  { icon: Users, title: "Clientes em destaque", text: "Entenda quem compra mais, ticket médio e recorrência." },
  { icon: Smartphone, title: "Na palma da mão", text: "Abra no celular e encontre os números importantes em poucos cliques." },
];

export default function Landing() {
  const go = () => { window.location.href = "/entrar"; };
  return (
    <main className="min-h-screen bg-black text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div><strong className="text-lg">Next Delivery</strong><p className="text-[11px] text-slate-500">Gestão inteligente para delivery</p></div>
        <button onClick={go} className="rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200">Entrar</button>
      </header>

      <section className="mx-auto max-w-5xl px-5 pb-16 pt-12 text-center sm:pt-20">
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-200"><Clock3 className="h-3.5 w-3.5" /> Seus dados do delivery, mais fáceis de entender</div>
        <h1 className="mx-auto max-w-4xl text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl">Pare de procurar números.<br/><span className="text-cyan-300">Comece a enxergar o seu delivery.</span></h1>
        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">O Next Delivery transforma os dados recebidos da sua operação no InstaDelivery em uma visão prática de vendas, produtos, clientes e financeiro — direto no celular.</p>
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <p className="text-sm text-slate-400">Acesso individual para o gestor</p>
          <div className="mt-2 flex items-end justify-center gap-2"><strong className="text-5xl font-black">R$ 29,90</strong><span className="pb-1 text-slate-500">/mês</span></div>
          <p className="mt-2 text-xs text-slate-500">1 usuário administrador • assinatura mensal</p>
          <button onClick={go} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 py-3.5 font-black text-black transition hover:brightness-110">Quero acessar o Next Delivery <ArrowRight className="h-4 w-4" /></button>
        </div>
      </section>

      <section className="border-y border-white/8 bg-white/[0.025]">
        <div className="mx-auto grid max-w-5xl gap-3 px-5 py-12 sm:grid-cols-2">
          {benefits.map(({icon:Icon,title,text}) => <div key={title} className="rounded-2xl border border-white/8 bg-black/40 p-5"><Icon className="h-6 w-6 text-cyan-300"/><h2 className="mt-4 font-bold">{title}</h2><p className="mt-2 text-sm leading-relaxed text-slate-500">{text}</p></div>)}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-16">
        <div className="grid gap-8 md:grid-cols-2 md:items-center">
          <div><p className="text-xs font-bold uppercase tracking-[.18em] text-cyan-300">Menos relatório. Mais decisão.</p><h2 className="mt-3 text-3xl font-black">Abra. Entenda. Decida.</h2><p className="mt-4 leading-relaxed text-slate-400">Você não precisa navegar por várias telas para descobrir como o negócio está indo. O Next Delivery organiza os indicadores para uma leitura rápida da operação.</p></div>
          <div className="space-y-3">
            {["Visão geral de vendas e faturamento","Leitura financeira e pedidos","Ranking de produtos","Ranking e recorrência de clientes","Filtros rápidos por período","Dados atualizados a partir da integração da operação"].map(x=><div key={x} className="flex items-center gap-3 rounded-xl border border-white/8 p-3 text-sm text-slate-300"><Check className="h-4 w-4 shrink-0 text-emerald-300"/>{x}</div>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-20 text-center">
        <div className="rounded-3xl border border-cyan-400/20 bg-cyan-400/[0.06] p-7 sm:p-10">
          <LineChart className="mx-auto h-8 w-8 text-cyan-300"/>
          <h2 className="mt-4 text-3xl font-black">Seu delivery já gera dados.<br/>Agora faça esses dados trabalharem por você.</h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-slate-400">Tenha uma visão gerencial simples, rápida e pensada para quem precisa tomar decisão no dia a dia.</p>
          <button onClick={go} className="mt-7 inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-6 py-3.5 font-black text-black">Assinar por R$ 29,90/mês <ArrowRight className="h-4 w-4"/></button>
          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4"/> Acesso individual do administrador</div>
        </div>
        <p className="mt-8 text-xs leading-relaxed text-slate-600">Next Delivery é uma solução independente de gestão e visualização de dados. InstaDelivery é marca de seu respectivo titular.</p>
      </section>
    </main>
  );
}

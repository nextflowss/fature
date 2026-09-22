import { ArrowRight, BarChart3, Check, CircleDot, Gift, LineChart, PackageCheck, PackageSearch, ShieldCheck, Smartphone, TrendingUp, Users } from "lucide-react";
import { base44 } from "@/api/base44Client";

const benefits = [
  { icon: BarChart3, title: "Leitura gerencial", text: "Faturamento, pedidos e financeiro em uma visão simples." },
  { icon: PackageSearch, title: "Ranking que muda com a venda", text: "Veja quais produtos estão puxando o faturamento agora." },
  { icon: Users, title: "Clientes em destaque", text: "Veja quem mais compra, quem volta e quem merece uma ação de fidelização." },
  { icon: Smartphone, title: "Decisão na palma da mão", text: "Abra no celular e encontre o que importa em poucos cliques." },
];

export default function Landing() {
  const whatsappUrl = "https://wa.me/559891733625?text=" + encodeURIComponent("Oi! Tenho interesse em assinar o Next Delivery por R$ 29,90/mês. Gostaria de saber como faço para ativar meu acesso.");
  const subscribe = () => { window.open(whatsappUrl, "_blank", "noopener,noreferrer"); };
  const login = () => { base44.auth.redirectToLogin(`${window.location.origin}/entrar`); };

  return (
    <main className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-20 border-b border-white/5 bg-black/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-5">
          <div>
            <strong className="text-base sm:text-lg">Next Delivery</strong>
            <p className="text-[10px] text-slate-500">Gestão em tempo real</p>
          </div>
          <button onClick={login} className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/5">
            Entrar
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-4 pb-10 pt-9 text-center sm:px-5 sm:pb-16 sm:pt-16">
        <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-200">
          <CircleDot className="h-3.5 w-3.5" /> Dados atualizados em tempo real
        </div>

        <h1 className="mx-auto mt-5 max-w-4xl text-[2.15rem] font-black leading-[1.05] tracking-[-.025em] text-balance sm:text-6xl">
          Acompanhe sua gestão.
          <br />
          <span className="text-cyan-300">Decida com os dados acontecendo.</span>
        </h1>

        <p className="mx-auto mt-4 max-w-[22rem] text-sm leading-relaxed text-slate-400 text-pretty sm:mt-6 sm:max-w-2xl sm:text-lg">
          O Next Delivery é uma ferramenta de acompanhamento e tomada de decisão para quem usa InstaDelivery. Enquanto os pedidos entram, sua leitura de faturamento, produtos, clientes e financeiro é atualizada.
        </p>

        <div className="mx-auto mt-7 max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
          <p className="text-xs text-slate-400">1 usuário administrador</p>
          <div className="mt-1.5 flex items-end justify-center gap-2">
            <strong className="text-4xl font-black sm:text-5xl">R$ 29,90</strong>
            <span className="pb-1 text-xs text-slate-500">/mês</span>
          </div>
          <button onClick={subscribe} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 text-sm font-black text-black transition hover:brightness-110">
            Quero acessar o Next Delivery <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      <section className="border-y border-white/8 bg-white/[0.025]">
        <div className="mx-auto grid max-w-5xl gap-3 px-4 py-8 sm:grid-cols-2 sm:px-5 sm:py-12">
          {benefits.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-white/8 bg-black/40 p-4 transition hover:border-cyan-400/20 hover:bg-cyan-400/[0.025] sm:p-5">
              <Icon className="h-5 w-5 text-cyan-300" />
              <h2 className="mt-3 text-sm font-bold sm:text-base">{title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-5 sm:py-16">
        <div className="grid gap-5 md:grid-cols-[0.9fr_1.1fr] md:items-center">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-cyan-300">Por que tempo real importa</p>
            <h2 className="mt-2 text-2xl font-black leading-tight text-balance sm:text-3xl">O ranking muda. Sua decisão também.</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Você deixa de olhar apenas um relatório fechado e passa a acompanhar como a operação está se comportando enquanto vende.
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <TrendingUp className="h-4 w-4" /> Exemplo real de leitura
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Na Degustar, a torta era o produto nº 1 e a coxinha vinha em 2º. Com a onda do morango do amor, o ranking mudou. Depois, com o morango cravejado, mudou novamente.
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-white/8 bg-black/30 p-3"><p className="text-[10px] text-slate-500">Antes</p><strong className="mt-1 block text-xs">Torta</strong></div>
              <div className="rounded-xl border border-white/8 bg-black/30 p-3"><p className="text-[10px] text-slate-500">Depois</p><strong className="mt-1 block text-xs">Morango do amor</strong></div>
              <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.06] p-3"><p className="text-[10px] text-cyan-300">Agora</p><strong className="mt-1 block text-xs">Morango cravejado</strong></div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              O Next Delivery ajuda a perceber esse movimento rapidamente para ajustar destaque, produção, divulgação e decisão comercial.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-10 sm:px-5 sm:pb-14">
        <div className="mb-5">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-cyan-300">Dados que viram ação</p>
          <h2 className="mt-2 text-2xl font-black leading-tight text-balance sm:text-3xl">Não é só acompanhar. É agir mais rápido.</h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/8 bg-white/[0.025] p-4">
            <PackageCheck className="h-5 w-5 text-emerald-300" />
            <h3 className="mt-3 text-sm font-bold">Reposição antes de faltar</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Se um salgado começa a sair muito acima do normal, a gestão percebe o volume e pode mandar produzir mais antes de acabar.
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-white/[0.025] p-4">
            <Gift className="h-5 w-5 text-cyan-300" />
            <h3 className="mt-3 text-sm font-bold">Valorize quem mais compra</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Identifique seus melhores clientes e use essa informação para criar brindes, vantagens ou ações para quem realmente é fiel.
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-white/[0.025] p-4">
            <TrendingUp className="h-5 w-5 text-violet-300" />
            <h3 className="mt-3 text-sm font-bold">Reaja ao que está vendendo agora</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Um produto ganhou força? Você enxerga a mudança de ranking e pode ajustar destaque, divulgação e produção.
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-white/[0.025] p-4">
            <BarChart3 className="h-5 w-5 text-amber-300" />
            <h3 className="mt-3 text-sm font-bold">Enxergue o negócio por inteiro</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Faturamento, cancelamentos, ticket médio, produtos e clientes reunidos para facilitar decisões operacionais e comerciais.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-10 sm:px-5 sm:pb-16">
        <div className="grid gap-5 rounded-3xl border border-white/8 bg-white/[0.025] p-5 md:grid-cols-2 md:items-center sm:p-7">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-cyan-300">Menos relatório. Mais decisão.</p>
            <h2 className="mt-2 text-2xl font-black leading-tight text-balance">Abra. Entenda. Decida.</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              O foco não é substituir o InstaDelivery. É transformar os dados da operação em uma leitura gerencial mais rápida para o dia a dia.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {["Faturamento", "Produtos", "Clientes", "Financeiro"].map((item) => (
              <div key={item} className="flex items-center gap-2 rounded-xl border border-white/8 p-3 text-xs text-slate-300">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" /> {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-16 text-center sm:px-5 sm:pb-20">
        <div className="rounded-3xl border border-cyan-400/20 bg-cyan-400/[0.06] p-5 sm:p-8">
          <LineChart className="mx-auto h-6 w-6 text-cyan-300" />
          <h2 className="mx-auto mt-3 max-w-xl text-2xl font-black leading-tight text-balance sm:text-3xl">Veja sua operação enquanto ela acontece.</h2>
          <p className="mx-auto mt-3 max-w-xl text-xs leading-relaxed text-slate-400 sm:text-sm">
            Gestão em tempo real para acompanhar, comparar e decidir com mais clareza.
          </p>
          <button onClick={subscribe} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 text-sm font-black text-black">
            Assinar por R$ 29,90/mês <ArrowRight className="h-4 w-4" />
          </button>
          <div className="mt-3 flex items-center justify-center gap-2 text-[10px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5" /> Acesso individual do administrador
          </div>
        </div>
        <p className="mt-6 text-[9px] leading-relaxed text-slate-700">Next Delivery é uma solução independente de gestão e visualização de dados. InstaDelivery é marca de seu respectivo titular.</p>
      </section>
    </main>
  );
}

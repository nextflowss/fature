import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { ArrowRight, Loader2, PackageOpen } from "lucide-react";

export default function Login() {
  const [loading, setLoading] = useState(false);

  const handleLogin = () => {
    setLoading(true);
    base44.auth.loginWithProvider("google", `${window.location.origin}/entrar`);
  };

  return (
    <main className="min-h-screen bg-black px-4 py-8 text-white">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-sm items-center justify-center">
        <div className="w-full text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-300/20 bg-cyan-300/10 shadow-[0_0_40px_rgba(103,232,249,0.08)]">
            <PackageOpen className="h-8 w-8 text-cyan-300" />
          </div>

          <p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-cyan-300">Next Delivery</p>
          <h1 className="mt-2 text-3xl font-black leading-tight text-balance">Acesse sua gestão</h1>
          <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-slate-500">
            Entre para acompanhar sua operação em tempo real.
          </p>

          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 py-3.5 text-sm font-black text-black transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {loading ? "Abrindo acesso..." : "Entrar"}
            {!loading ? <ArrowRight className="h-4 w-4" /> : null}
          </button>

          <p className="mt-4 text-[10px] leading-relaxed text-slate-700">
            O acesso é concluído em um ambiente seguro de autenticação.
          </p>
        </div>
      </div>
    </main>
  );
}

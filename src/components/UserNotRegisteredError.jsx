import React from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';

const UserNotRegisteredError = () => {
  const { logout } = useAuth();

  return (
    <div className="flex min-h-screen items-center justify-center bg-black px-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-7 shadow-2xl sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/10 text-amber-300">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <div className="mt-5 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Acesso não liberado</p>
          <h1 className="mt-2 text-2xl font-bold text-white">Esta conta ainda não está vinculada a uma empresa</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">O Next Delivery aceita somente contas Google previamente autorizadas. Confirme se você entrou com o e-mail informado no cadastro da sua empresa.</p>
        </div>
        <div className="mt-6 rounded-xl border border-white/8 bg-black/30 p-4 text-sm leading-6 text-slate-400">
          Se o e-mail estiver correto, solicite ao administrador do Next Delivery a liberação do seu acesso. Nenhum dado de outra empresa é exibido enquanto a conta não estiver vinculada.
        </div>
        <button onClick={() => logout(true)} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-sm font-semibold text-white hover:bg-white/[0.08]">
          <LogOut className="h-4 w-4" />
          Entrar com outra conta Google
        </button>
      </div>
    </div>
  );
};

export default UserNotRegisteredError;

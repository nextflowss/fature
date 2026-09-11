import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { LogIn, Loader2, ShieldCheck } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import GoogleIcon from "@/components/GoogleIcon";
import { safeReturnTo } from "@/lib/authReturnTo";

export default function Login() {
  const [loading, setLoading] = useState(false);
  // Post-login destination (e.g. the MCP OAuth consent page sends users here
  // with returnTo so the grant flow can resume). Same-origin paths only.
  const returnTo = safeReturnTo();

  const handleGoogle = () => {
    setLoading(true);
    base44.auth.loginWithProvider("google", returnTo);
  };

  return (
    <AuthLayout
      icon={LogIn}
      title="Acesse o Next Delivery"
      subtitle="Entre com a conta Google autorizada para sua empresa."
      footer="O acesso é liberado pelo administrador da sua empresa."
    >
      <Button
        variant="outline"
        className="w-full h-12 text-sm font-medium mb-6"
        onClick={handleGoogle}
      >
        <GoogleIcon className="w-5 h-5 mr-2" />
        {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Entrando...</> : "Continuar com Google"}
      </Button>

      <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
        <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" /><div><p className="font-medium text-foreground">Acesso controlado por empresa</p><p className="mt-1 leading-6">Use o mesmo Google informado no cadastro do Next Delivery. Se sua conta ainda não estiver liberada, o sistema vai orientar você a procurar o administrador.</p></div></div>
      </div>
    </AuthLayout>
  );
}

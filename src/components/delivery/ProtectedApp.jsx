import { lazy } from "react";
import { AuthProvider, useAuth } from "@/lib/AuthContext";
import UserNotRegisteredError from "@/components/UserNotRegisteredError";

const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Login = lazy(() => import("@/pages/Login"));

function PrivateApp() {
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div role="status" aria-label="Verificando acesso" className="fixed inset-0 flex items-center justify-center bg-black">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-cyan-300" />
      </div>
    );
  }

  if (authError?.type === "user_not_registered" || authError?.type === "tenant_not_registered") {
    return <UserNotRegisteredError />;
  }

  if (!isAuthenticated || authError?.type === "auth_required") {
    return <Login />;
  }

  return <Dashboard />;
}

export default function ProtectedApp() {
  return <AuthProvider><PrivateApp /></AuthProvider>;
}

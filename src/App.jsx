import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
// Load only the entry screen that the visitor actually opens.
// Public cardápio customers never download the complete back-office bundle.
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Login = lazy(() => import("@/pages/Login"));
const Landing = lazy(() => import("@/pages/Landing"));
const ResearchQuiz = lazy(() => import("@/pages/ResearchQuiz"));
const StoreMenu = lazy(() => import("@/pages/StoreMenu"));
import { Toaster as SonnerToaster } from 'sonner';

const PrivateApp = () => {
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black">
        <div className="w-8 h-8 border-4 border-slate-700 border-t-cyan-300 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError?.type === 'user_not_registered' || authError?.type === 'tenant_not_registered') {
    return <UserNotRegisteredError />;
  }

  if (!isAuthenticated || authError?.type === 'auth_required') {
    return <Login />;
  }

  return <Dashboard />;
};

const ProtectedApp = () => (
  <AuthProvider>
    <PrivateApp />
  </AuthProvider>
);


function App() {

  return (
    <QueryClientProvider client={queryClientInstance}>
      <Router>
        <ScrollToTop />
        <Suspense fallback={<div role="status" aria-label="Carregando a página" className="flex min-h-[50dvh] items-center justify-center bg-black"><div className="h-7 w-7 animate-spin rounded-full border-[3px] border-slate-700 border-t-cyan-300" /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/loja/:slug" element={<StoreMenu mode="online" />} />
          <Route path="/loja/:slug/mesa" element={<StoreMenu mode="table" />} />
          <Route path="/:slug/mesa" element={<StoreMenu mode="table" />} />
          <Route path="/:slug" element={<StoreMenu mode="online" />} />
          <Route path="/pesquisa" element={<ResearchQuiz />} />
          <Route path="/entrar" element={<ProtectedApp />} />
          <Route path="/login" element={<Navigate to="/entrar" replace />} />
          <Route path="*" element={<ProtectedApp />} />
        </Routes>
        </Suspense>
      </Router>
      <Toaster />
      <SonnerToaster position="top-right" richColors theme="dark" />
    </QueryClientProvider>
  )
}

export default App
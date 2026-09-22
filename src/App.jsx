import { useEffect } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import Dashboard from '@/pages/Dashboard';
import Landing from '@/pages/Landing';
import ResearchQuiz from '@/pages/ResearchQuiz';
import { Toaster as SonnerToaster } from 'sonner';
import { base44 } from '@/api/base44Client';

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
    return <Base44LoginRedirect />;
  }

  return <Dashboard />;
};

const Base44LoginRedirect = () => {
  useEffect(() => {
    base44.auth.redirectToLogin(`${window.location.origin}/entrar`);
  }, []);

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black">
      <div className="w-8 h-8 border-4 border-slate-700 border-t-cyan-300 rounded-full animate-spin" />
    </div>
  );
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
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/pesquisa" element={<ResearchQuiz />} />
          <Route path="/entrar" element={<ProtectedApp />} />
          <Route path="/login" element={<Navigate to="/entrar" replace />} />
          <Route path="*" element={<ProtectedApp />} />
        </Routes>
      </Router>
      <Toaster />
      <SonnerToaster position="top-right" richColors theme="dark" />
    </QueryClientProvider>
  )
}

export default App

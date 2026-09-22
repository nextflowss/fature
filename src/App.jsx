import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import Dashboard from '@/pages/Dashboard';
import Login from '@/pages/Login';
import Landing from '@/pages/Landing';
import ResearchQuiz from '@/pages/ResearchQuiz';
import { Toaster as SonnerToaster } from 'sonner';

const AuthenticatedApp = () => {
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Users without a company association must not see an empty/zero dashboard.
  if (authError?.type === 'user_not_registered' || authError?.type === 'tenant_not_registered') {
    return <UserNotRegisteredError />;
  }

  // Keep an explicit login screen instead of silently redirecting every route.
  if (!isAuthenticated || authError?.type === 'auth_required') {
    return (
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/pesquisa" element={<ResearchQuiz />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Dashboard />} />
      <Route path="*" element={<Dashboard />} />
    </Routes>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
        <SonnerToaster position="top-right" richColors theme="dark" />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App

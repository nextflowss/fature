import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import ScrollToTop from './components/ScrollToTop';
// Load only the entry screen that the visitor actually opens.
// Public cardápio customers never download the complete back-office bundle.
const ProtectedApp = lazy(() => import("@/components/delivery/ProtectedApp"));
const Landing = lazy(() => import("@/pages/Landing"));
const ResearchQuiz = lazy(() => import("@/pages/ResearchQuiz"));
const StoreMenu = lazy(() => import("@/pages/StoreMenu"));
import { Toaster as SonnerToaster } from 'sonner';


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
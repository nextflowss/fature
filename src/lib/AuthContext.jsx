import React, { createContext, useState, useContext, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
const AuthContext = createContext(/** @type {any} */ (null));

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }

  useEffect(() => {
    checkAppState();
  }, []);

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      
      try {
        const publicSettings = await base44.app.getPublicSettings();
        setAppPublicSettings(publicSettings);
        
        // Always verify the current Base44 session. Google/platform auth may be
        // cookie-based and therefore not expose appParams.token in the URL.
        await checkUserAuth();
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed:', appError);
        
        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
        } else {
          setAuthError({
            type: 'unknown',
            message: appError.message || 'Failed to load app'
          });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      console.error('Unexpected error:', error);
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      setIsLoadingAuth(true);
      let currentUser = await base44.auth.me();
      if (!currentUser?.id) throw new Error('AUTH_REQUIRED');
      const checkedUserId = currentUser.id;
      // On every authenticated session, resolve the company from the Google account.
      // The backend uses service role only to assign the tenant already authorized
      // in TenantMembership; the browser never chooses its own organization_id.
      if (currentUser?.role !== 'admin') {
        const access = await base44.functions.invoke('ensureDeliveryAccess', {});
        if (access?.data?.ok !== true || !access.data.organization_id)
          throw new Error(access?.data?.error || 'TENANT_ACCESS_FAILED');
        currentUser = await base44.auth.me();
        if (currentUser?.id !== checkedUserId || currentUser.role !== 'user' ||
            currentUser.organization_id !== access.data.organization_id ||
            Number(currentUser.store_id || 0) !== Number(access.data.store_id))
          throw new Error('TENANT_SCOPE_NOT_CONFIRMED');
      }

      setAuthError(null);
      setUser(currentUser);
      setIsAuthenticated(true);
      setIsLoadingAuth(false);
      setAuthChecked(true);
    } catch (error) {
      console.error('User auth check failed');
      queryClientInstance.clear();
      setUser(null);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      setAuthChecked(true);
      
      // If user auth fails, it might be an expired token
      const code=String(error?.response?.data?.error || error?.data?.error || error?.message || '');
      const denied=code.includes('TENANT_MEMBERSHIP_NOT_FOUND') || error?.status===403 || error?.response?.status===403;
      setAuthError({
        type: denied ? 'tenant_not_registered' : 'auth_required',
        message: denied ? 'Acesso à empresa não confirmado.' : 'Não foi possível confirmar a sessão.'
      });
    }
  };

  const logout = (shouldRedirect = true) => {
    // Drop memory-only tenant data when a session ends (shared devices).
    // Never persist customer/order query caches across accounts.
    queryClientInstance.clear();
    setUser(null);
    setIsAuthenticated(false);
    
    if (shouldRedirect) {
      // Use the SDK's logout method which handles token cleanup and redirect
      base44.auth.logout(`${window.location.origin}/entrar`);
    } else {
      // Just remove the token without redirect
      base44.auth.logout();
    }
  };

  const navigateToLogin = () => {
    // Use the SDK's redirectToLogin method
    base44.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      authChecked,
      logout,
      navigateToLogin,
      checkUserAuth,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

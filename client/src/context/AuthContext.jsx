import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { DEFAULT_LOGO_URL } from '../config/branding';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [brandLogo, setBrandLogo] = useState(DEFAULT_LOGO_URL);

  const refreshBranding = useCallback(async () => {
    try {
      const res = await api.getBranding();
      if (res?.logoUrl) {
        setBrandLogo(res.logoUrl);
      } else {
        setBrandLogo(DEFAULT_LOGO_URL);
      }
    } catch {
      setBrandLogo(DEFAULT_LOGO_URL);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await api.getMe();
      setAccount(res.user || null);
      return res.user || null;
    } catch {
      setAccount(null);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
    refreshBranding();
  }, [refreshAuth, refreshBranding]);

  async function login(credentials) {
    const res = await api.login(credentials);
    setAccount(res.user || null);
    return res.user;
  }

  async function register(payload) {
    const res = await api.register(payload);
    setAccount(res.user || null);
    return res.user;
  }

  async function logout() {
    await api.logout().catch(() => {});
    setAccount(null);
  }

  return (
    <AuthContext.Provider
      value={{
        account,
        setAccount,
        authLoading,
        brandLogo,
        refreshBranding,
        refreshAuth,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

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
  }, [refreshAuth]);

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

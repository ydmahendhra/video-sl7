import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { DEFAULT_LOGO_URL, resolveBrandLogo } from '../config/branding';
import { computeAdEligibility } from '../utils/adEligibility';

const BRAND_LOGO_CACHE_KEY = 'donghuatamil_brand_logo_v2';
const AuthContext = createContext(null);

function getInitialBrandLogo() {
  try {
    return resolveBrandLogo(sessionStorage.getItem(BRAND_LOGO_CACHE_KEY));
  } catch {
    return DEFAULT_LOGO_URL;
  }
}

export function AuthProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [brandLogo, setBrandLogo] = useState(getInitialBrandLogo);
  const [adConfig, setAdConfig] = useState(null);
  const [adAccountReady, setAdAccountReady] = useState(false);
  const authRequestRef = useRef(0);
  const [eligibilityClock, setEligibilityClock] = useState(0);

  const refreshBranding = useCallback(async ({ force = false } = {}) => {
    try {
      const res = await api.getBranding({ force });
      const nextLogo = resolveBrandLogo(res?.logoUrl);
      setBrandLogo(nextLogo);
      try {
        sessionStorage.setItem(BRAND_LOGO_CACHE_KEY, nextLogo);
      } catch {
        // Ignore storage restrictions cleanly
      }
    } catch {
      setBrandLogo((prev) => prev || DEFAULT_LOGO_URL);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    const requestId = ++authRequestRef.current;
    const controller = new AbortController();
    // Give the server its bounded 15s MongoDB recovery window plus response time.
    const timer = setTimeout(() => controller.abort(), 22000);
    try {
      const res = await api.getMe(controller.signal);
      if (requestId === authRequestRef.current) { setAccount(res.user || null); setAdAccountReady(true); }
      return res.user || null;
    } catch (err) {
      // Network errors cannot prove that a previously authenticated session ended.
      if (requestId === authRequestRef.current && [401, 403].includes(err?.status)) { setAccount(null); setAdAccountReady(true); }
      return null;
    } finally {
      clearTimeout(timer);
      if (requestId === authRequestRef.current) {
        setAuthLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refreshAuth();
    refreshBranding();
    api
      .getPaymentConfig()
      .then((cfg) => {
        if (cfg) setAdConfig(cfg);
      })
      .catch(() => setAdConfig({}));
  }, [refreshAuth, refreshBranding]);

  const login = useCallback(async (credentials) => {
    const res = await api.login(credentials);
    authRequestRef.current += 1;
    setAuthLoading(false);
    setAdAccountReady(true);
    setAccount(res.user || null);
    return res.user;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await api.register(payload);
    authRequestRef.current += 1;
    setAuthLoading(false);
    setAdAccountReady(true);
    setAccount(res.user || null);
    return res.user;
  }, []);

  const googleLogin = useCallback(async (idToken) => {
    const res = await api.googleLogin(idToken);
    authRequestRef.current += 1;
    setAuthLoading(false);
    setAdAccountReady(true);
    setAccount(res.user || null);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    authRequestRef.current += 1;
    setAccount(null);
    setAuthLoading(false);
    setAdAccountReady(true);
  }, []);

  // Webhook-completed purchases in another tab take effect on focus and
  // during an open session. The expiry timer also restores ads on time.
  useEffect(() => {
    if (!account?.id && adAccountReady) return;
    let busy = false;
    let lastBackgroundRefresh = 0;
    const refresh = async () => {
      if (document.hidden || busy || Date.now() - lastBackgroundRefresh < 2000) return;
      lastBackgroundRefresh = Date.now();
      busy = true;
      try { await refreshAuth(); } finally { busy = false; }
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const poll = setInterval(refresh, 60000);
    const expires = new Date(account?.adFreeSubscription?.expiresAt || 0).getTime();
    const remaining = expires - Date.now();
    const expiryTimer = remaining > 0 && remaining < 2147483647
      ? setTimeout(() => { setEligibilityClock(v => v + 1); refresh(); }, remaining + 100) : null;
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(poll);
      if (expiryTimer) clearTimeout(expiryTimer);
    };
  }, [account?.id, account?.adFreeSubscription?.expiresAt, adAccountReady, refreshAuth]);

  const adEligibility = useMemo(
    () => computeAdEligibility({ account, authLoading: authLoading || !adAccountReady, adConfig }),
    [account, authLoading, adAccountReady, adConfig, eligibilityClock]
  );

  const value = useMemo(
    () => ({
      account,
      setAccount,
      authLoading,
      brandLogo,
      adConfig,
      adEligibility,
      hasAdFreeAccess: adEligibility.hasAdFreeAccess,
      canShowGeneralAds: adEligibility.canShowGeneralAds,
      refreshBranding,
      refreshAuth,
      login,
      register,
      googleLogin,
      logout,
    }),
    [account, authLoading, brandLogo, adConfig, adEligibility, refreshBranding, refreshAuth, login, register, googleLogin, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}


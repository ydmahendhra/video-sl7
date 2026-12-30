import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, Phone, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

import { api } from '../api/client';
import { isAccountAdmin } from '../components/ProtectedRoute';

let googleSdk;
function loadGoogleSdk() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!googleSdk) {
    googleSdk = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const failed = () => {
        clearTimeout(timer);
        script.remove();
        googleSdk = null;
        reject(new Error('Google sign-in could not load.'));
      };
      const timer = setTimeout(failed, 12000);
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => {
        clearTimeout(timer);
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else failed();
      };
      script.onerror = failed;
      document.head.appendChild(script);
    });
  }
  return googleSdk;
}

export default function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { account, brandLogo, login, register, googleLogin } = useAuth();
  const googleButton = useRef(null);
  const [googleState, setGoogleState] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  const isRegisterInitial = location.pathname === '/register';
  const [mode, setMode] = useState(isRegisterInitial ? 'register' : 'login');

  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(location.pathname === '/register' ? 'register' : 'login');
    setError('');
  }, [location.pathname]);

  useEffect(() => {
    if (!account) return;
    const from = location.state?.from;
    const safeFrom = typeof from === 'string' && from.startsWith('/') &&
      !from.startsWith('//') && !from.includes('\\') &&
      !/^\/(?:login|register)(?:[/?#]|$)/i.test(from) ? from : null;
    navigate(safeFrom || (isAccountAdmin(account) ? '/admin' : '/user'), { replace: true });
  }, [account, navigate, location.state]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login({ mobileNumber, password });
      } else {
        await register({ mobileNumber, email, password, confirmPassword, displayName });
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (account) return;
    const controller = new AbortController();
    const target = googleButton.current;
    setGoogleState('loading');

    async function setup() {
      const config = await api.googleConfig(controller.signal);
      if (controller.signal.aborted) return;
      if (!config?.clientId) {
        setGoogleState('disabled');
        return;
      }
      const sdk = await loadGoogleSdk();
      if (controller.signal.aborted) return;
      sdk.initialize({
        client_id: config.clientId,
        callback: async ({ credential }) => {
          if (!credential || controller.signal.aborted) return;
          setSubmitting(true);
          setError('');
          try {
            await googleLogin(credential);
          } catch (err) {
            setError(err.message || 'Google authentication failed.');
          } finally {
            setSubmitting(false);
          }
        },
      });
      sdk.renderButton(target, {
        theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill',
        width: Math.min(400, target.clientWidth),
      });
      setGoogleState('ready');
    }

    setup().catch(() => {
      if (!controller.signal.aborted) setGoogleState('failed');
    });
    return () => {
      controller.abort();
      target.replaceChildren();
    };
  }, [googleLogin, account, attempt]);

  return (
    <main className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-7 shadow-blueGlow sm:p-8">
        {/* Custom Logo framed cleanly for Blue + White card */}
        <div className="mb-6 text-center">
          <div
            style={{ backgroundColor: '#05070D' }}
            className="mx-auto inline-flex items-center rounded-xl px-4 py-2 shadow-sm"
          >
            <img
              src={brandLogo || '/logo.png'}
              alt="DONGHUA TAMIL"
              onError={(e) => {
                e.currentTarget.src = '/logo.png';
              }}
              className="h-8 w-auto object-contain"
            />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            {mode === 'login' ? 'Sign in to Donghua Tamil' : 'Create User Account'}
          </h1>
          <p className="mt-1.5 text-xs text-[#8496B8]">
            {mode === 'login'
              ? 'Sign in with your mobile number and password'
              : 'Register for comments, watch history, watchlist, and Premium Donghua access'}
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="mb-6 grid grid-cols-2 rounded-xl border border-[#1C2640] bg-[#111624] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mode === 'login'
                ? 'bg-[#1558C9] text-white shadow-sm'
                : 'text-[#94A3C0] hover:text-[#6DA2FF]'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mode === 'register'
                ? 'bg-[#1558C9] text-white shadow-sm'
                : 'text-[#94A3C0] hover:text-[#6DA2FF]'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Display Name
              </label>
              <div className="relative">
                <UserPlus className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional display name"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
              Mobile Number
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
              <input
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="Enter your mobile number"
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Email Address (for password recovery)
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Optional recovery email"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Password</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-11 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8496B8] transition hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {mode === 'login' && (
              <div className="mt-1.5 flex justify-end">
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-[#6DA2FF] transition hover:text-[#D4FF24]"
                >
                  Forgot Password?
                </Link>
              </div>
            )}
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-11 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8496B8] transition hover:text-white"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-sm font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-60"
          >
            <span>
              {submitting
                ? 'Signing in...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {googleState === 'ready' && (
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#1C2640]" />
            <span className="text-xs text-[#94A3C0]">OR</span>
            <div className="h-px flex-1 bg-[#1C2640]" />
          </div>
        )}
        <div ref={googleButton} className="flex w-full justify-center" inert={submitting ? '' : undefined} />
        {googleState === 'failed' && (
          <button type="button" className="mt-5 w-full text-sm underline" onClick={() => setAttempt(n => n + 1)}>
            Retry Google sign-in
          </button>
        )}
      </div>
    </main>
  );
}

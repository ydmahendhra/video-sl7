import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import './login-glass.css';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, Phone, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

import { api } from '../api/client';
import { isAccountAdmin } from '../components/ProtectedRoute';

const CLOSE_MS = 550;
const OPEN_MS = 560;
const EXIT_MS = 820;

let googleSdk;
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  const [phase, setPhase] = useState('');
  const [nextMode, setNextMode] = useState(null);
  const switching = useRef(false);
  const authStartedHere = useRef(false);
  const panelRef = useRef(null);
  const previousHeight = useRef(0);
  const heightAnimation = useRef(null);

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
    setPhase('');
    setNextMode(null);
    switching.current = false;
    return () => heightAnimation.current?.cancel();
  }, [location.pathname]);

  // The left panel stays in place. Resize the form only while its contents are hidden.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (phase !== 'open' || !panel || !previousHeight.current) return;
    const nextHeight = panel.offsetHeight;
    if (Math.abs(nextHeight - previousHeight.current) > 2 && panel.animate) {
      heightAnimation.current = panel.animate(
        [{height: previousHeight.current + 'px'}, {height: nextHeight + 'px'}],
        {duration: 300, easing: 'cubic-bezier(.22,1,.36,1)'}
      );
    }
  }, [phase]);

  function changeMode(target) {
    if (target === mode || switching.current || submitting || account) return;
    setError('');
    if (prefersReducedMotion()) {
      setMode(target);
      return;
    }
    switching.current = true;
    previousHeight.current = panelRef.current?.offsetHeight || 0;
    setNextMode(target);
    setPhase('close');
  }

  useEffect(() => {
    if (!nextMode || account) return;
    const timer = window.setTimeout(() => {
      if (phase === 'close') {
        setMode(nextMode);
        setPhase('open');
      } else {
        setNextMode(null);
        setPhase('');
        switching.current = false;
      }
    }, phase === 'close' ? CLOSE_MS : OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [nextMode, phase, account]);

  const signedIn = Boolean(account);
  const admin = isAccountAdmin(account);
  useEffect(() => {
    if (!signedIn) return;
    if (!authStartedHere.current) {
      const from = location.state?.from;
      const safeFrom = typeof from === 'string' && from.startsWith('/') &&
        !from.startsWith('//') && !from.includes('\\') &&
        !/^\/(?:login|register)(?:[/?#]|$)/i.test(from) ? from : null;
      navigate(safeFrom || (admin ? '/admin' : '/user'), { replace: true });
      return;
    }
    // Only a confirmed account closes the form for good. A tab click never navigates.
    const destination = admin ? '/admin' : '/';
    if (prefersReducedMotion()) {
      navigate(destination, { replace: true });
      return;
    }
    switching.current = true;
    setPhase('success');
    const timer = window.setTimeout(() => {
      navigate(destination, { replace: true, state: { authReveal: true } });
    }, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [signedIn, admin, navigate, location.state]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (switching.current || submitting || account) return;
    authStartedHere.current = true;
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login({ mobileNumber, password });
      } else {
        await register({ mobileNumber, email, password, confirmPassword, displayName });
      }
    } catch (err) {
      authStartedHere.current = false;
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
          if (!credential || controller.signal.aborted || switching.current) return;
          authStartedHere.current = true;
          setSubmitting(true);
          setError('');
          try {
            await googleLogin(credential);
          } catch (err) {
            authStartedHere.current = false;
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
      // Keep Google's button in the closing form until the route unmounts.
      if (!authStartedHere.current) target?.replaceChildren();
    };
  }, [googleLogin, account, attempt]);

  return (
    <main className="dt-auth-page">
      <div className="dt-auth-shell" data-mode={mode}>
        <aside className="dt-auth-brand" aria-label="Donghua Tamil">
          <div className="dt-auth-brand-art" aria-hidden="true"><span/><span/><span/></div>
          <Link to="/" className="dt-auth-brand-logo">
            <img src={brandLogo || '/logo.png'} alt="" onError={e => { if (!e.currentTarget.src.endsWith('/logo.png')) e.currentTarget.src='/logo.png'; }} />
            <span>DONGHUA <strong>TAMIL</strong></span>
          </Link>
          <div className="dt-auth-brand-content">
            <h2>Continue your journey.</h2>
            <p>Return to your favourites, watch history and next episode.</p>
          </div>
        </aside>
        <section ref={panelRef} className="dt-auth-panel" data-phase={phase || undefined}
          style={{ '--corner-time': (phase === 'open' ? OPEN_MS : CLOSE_MS) + 'ms' }}
          aria-label={mode === 'login' ? 'Sign in' : 'Create account'} aria-busy={!!phase || submitting}>
          <div className="dt-auth-corners" aria-hidden="true"><span/><span/></div>
          <div className="dt-auth-fields" inert={phase ? '' : undefined}>
            <header className="dt-auth-heading">
              <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
              <p>{mode === 'login' ? 'Sign in with your mobile number and password.' : 'Enter your details to join Donghua Tamil.'}</p>
            </header>
            {/* Mode Tabs */}
            <div className="dt-auth-tabs" role="group" aria-label="Account access mode">
              <button
                type="button"
                onClick={() => changeMode('login')}
                className="dt-auth-tab" aria-pressed={mode === 'login'}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => changeMode('register')}
                className="dt-auth-tab" aria-pressed={mode === 'register'}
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

            <form onSubmit={handleSubmit} className="dt-auth-form">
              {mode === 'register' && (
                <div>
                  <label htmlFor="dt-auth-name" className="dt-auth-label">
                    Display Name
                  </label>
                  <div className="relative">
                    <UserPlus className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                    <input
                      id="dt-auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Optional display name"
                      className="dt-auth-input"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="dt-auth-phone" className="dt-auth-label">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                  <input
                      id="dt-auth-phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="Enter your mobile number"
                    className="dt-auth-input"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="dt-auth-email" className="dt-auth-label">
                    Email Address (for password recovery)
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                    <input
                      id="dt-auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Optional recovery email"
                      className="dt-auth-input"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="dt-auth-password" className="dt-auth-label">Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                  <input
                      id="dt-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="dt-auth-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="dt-auth-eye"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {mode === 'login' && (
                  <div className="mt-1.5 flex justify-end">
                    <Link
                      to="/forgot-password"
                      className="dt-auth-link"
                    >
                      Forgot Password?
                    </Link>
                  </div>
                )}
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="dt-auth-confirm" className="dt-auth-label">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                    <input
                      id="dt-auth-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="dt-auth-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="dt-auth-eye"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="dt-auth-submit"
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
              <div className="dt-auth-divider">
                <div className="dt-auth-divider-line" />
                <span className="dt-auth-muted">OR</span>
                <div className="dt-auth-divider-line" />
              </div>
            )}
            <div ref={googleButton} className="dt-auth-google flex w-full justify-center" inert={submitting ? '' : undefined} />
            {googleState === 'failed' && (
              <button type="button" className="dt-auth-link mt-4 w-full" onClick={() => setAttempt(n => n + 1)}>
                Retry Google sign-in
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

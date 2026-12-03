import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, Phone, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { account, brandLogo, login, register } = useAuth();

  const isRegisterInitial = location.pathname === '/register';
  const [mode, setMode] = useState(isRegisterInitial ? 'register' : 'login');

  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(location.pathname === '/register' ? 'register' : 'login');
    setError('');
  }, [location.pathname]);

  useEffect(() => {
    if (!account) return;
    const from = location.state?.from;
    if (account.role === 'admin') {
      navigate('/admin', { replace: true });
    } else {
      navigate(from || '/user', { replace: true });
    }
  }, [account, navigate, location.state]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login({ mobileNumber, password });
      } else {
        await register({ mobileNumber, password, confirmPassword, displayName });
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
      <div className="rounded-3xl border border-white/[0.08] bg-[#0E1016] p-7 shadow-2xl sm:p-8">
        {/* Custom Logo */}
        <div className="mb-6 text-center">
          <img
            src={brandLogo || '/logo.png'}
            alt="DONGHUA TAMIL"
            onError={(e) => {
              e.currentTarget.src = '/logo.png';
            }}
            className="mx-auto h-10 w-auto object-contain"
          />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            {mode === 'login' ? 'Sign in to Donghua Tamil' : 'Create User Account'}
          </h1>
          <p className="mt-1.5 text-xs text-slate-400">
            {mode === 'login'
              ? 'Sign in with your mobile number and password'
              : 'Register for watch history, saved watchlist, and Premium Donghua access'}
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="mb-6 grid grid-cols-2 rounded-xl border border-white/10 bg-[#050507] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mode === 'login'
                ? 'bg-gradient-to-r from-[#F5B942] to-[#38BDF8] text-[#050507]'
                : 'text-slate-400 hover:text-white'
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
                ? 'bg-gradient-to-r from-[#F5B942] to-[#38BDF8] text-[#050507]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Display Name
              </label>
              <div className="relative">
                <UserPlus className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional display name"
                  className="w-full rounded-xl border border-white/10 bg-[#050507] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Mobile Number
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="Enter your mobile number"
                className="w-full rounded-xl border border-white/10 bg-[#050507] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">Password</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-white/10 bg-[#050507] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F5B942] focus:outline-none"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-xl border border-white/10 bg-[#050507] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F5B942] focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-3 text-sm font-extrabold text-[#050507] shadow-goldGlow transition hover:brightness-110 disabled:opacity-60"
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
      </div>
    </main>
  );
}

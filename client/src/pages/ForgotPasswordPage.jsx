import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { brandLogo } = useAuth();

  const initialEmail = searchParams.get('email') || '';
  const initialToken = searchParams.get('token') || '';

  const [step, setStep] = useState(initialEmail && initialToken ? 'reset' : 'email');
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (initialEmail && initialToken) {
      setEmail(initialEmail);
      setResetToken(initialToken);
      setStep('reset');
    }
  }, [initialEmail, initialToken]);

  async function handleSendOtp(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await api.forgotPassword({ email });
      setInfo(res?.message || 'Verification OTP sent to your email.');
      if (res?.devOtp) {
        setOtp(res.devOtp);
      }
      setStep('otp');
    } catch (err) {
      setError(err.message || 'Unable to send reset OTP.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await api.verifyResetOtp({ email, otp });
      setResetToken(res.resetToken);
      setStep('reset');
    } catch (err) {
      setError(err.message || 'Invalid or expired OTP.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.resetPassword({
        email,
        resetToken,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      setInfo(res?.message || 'Password updated successfully! Redirecting to login...');
      setStep('done');
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 1800);
    } catch (err) {
      setError(err.message || 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-7 shadow-blueGlow sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto inline-flex items-center rounded-xl bg-[#030407] px-4 py-2 shadow-sm">
            <img
              src={brandLogo || '/logo.png'}
              alt="DONGHUA TAMIL"
              onError={(e) => {
                e.currentTarget.src = '/logo.png';
              }}
              className="h-8 w-auto object-contain mix-blend-screen"
            />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            {step === 'reset'
              ? 'Create New Password'
              : step === 'otp'
                ? 'Verify Email OTP'
                : step === 'done'
                  ? 'Password Updated'
                  : 'Forgot Password'}
          </h1>
          <p className="mt-1.5 text-xs text-[#8496B8]">
            {step === 'reset'
              ? 'Enter and confirm your new password below.'
              : step === 'otp'
                ? `Enter the 6-digit OTP sent to ${email}`
                : step === 'done'
                  ? 'Redirecting you to the Login page...'
                  : 'Enter your registered email address to receive a password reset OTP.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{info}</span>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Registered Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your registered email"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-sm font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-60"
            >
              <span>{submitting ? 'Sending OTP...' : 'Send Reset OTP'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                6-Digit Verification OTP
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 6-digit OTP"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-4 text-sm tracking-widest text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-sm font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-60"
            >
              <span>{submitting ? 'Verifying...' : 'Verify OTP'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setError('');
              }}
              className="w-full text-center text-xs font-semibold text-[#8496B8] hover:text-white"
            >
              Change email or resend OTP
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-11 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8496B8] transition hover:text-white"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
                <input
                  type={showConfirmNewPassword ? 'text' : 'password'}
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-11 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmNewPassword((v) => !v)}
                  aria-label={
                    showConfirmNewPassword ? 'Hide confirm new password' : 'Show confirm new password'
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8496B8] transition hover:text-white"
                >
                  {showConfirmNewPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-sm font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-60"
            >
              <span>{submitting ? 'Updating...' : 'Update Password'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        <div className="mt-6 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6DA2FF] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Login
          </Link>
        </div>
      </div>
    </main>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';

export default function WatchAdEarnCard({ onCoinsEarned, compact = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [verified, setVerified] = useState(false);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const syncActiveSession = useCallback(async () => {
    try {
      const res = await api.getActiveAdSession();
      const active = res?.session || null;
      if (active) {
        setSession(active);
        setVerified(Boolean(active.verified));
        if (active.verified) setError('');
      } else {
        setSession(null);
        setVerified(false);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const [cfg] = await Promise.all([api.getAdConfig(), syncActiveSession()]);
      setConfig(cfg);
      setCooldownRemaining(Number(cfg?.cooldownRemainingSec) || 0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [syncActiveSession]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (cooldownRemaining <= 0) return undefined;
    const t = setTimeout(() => setCooldownRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownRemaining]);

  // Handle redirect back from /watch-ad-complete/:key (/user?coin=silver&adStatus=...&sessionId=...)
  useEffect(() => {
    const adStatus = searchParams.get('adStatus');
    if (!adStatus) return;

    if (adStatus === 'verified') {
      syncActiveSession();
    } else if (
      adStatus === 'too_fast' ||
      adStatus === 'invalid' ||
      adStatus === 'expired' ||
      adStatus === 'no_session'
    ) {
      setSession(null);
      setVerified(false);
      setError('Advertisement verification failed. Please click Watch Ad and complete the full process.');
    }

    const next = new URLSearchParams(searchParams);
    next.delete('adStatus');
    next.delete('sessionId');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, syncActiveSession]);

  // Auto-sync when user returns to tab or while waiting for verification
  useEffect(() => {
    if (!session || verified) return undefined;

    function handleReturn() {
      if (!document.hidden) {
        syncActiveSession();
      }
    }

    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    const interval = setInterval(syncActiveSession, 4000);

    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
      clearInterval(interval);
    };
  }, [session, verified, syncActiveSession]);

  async function handleStartAd() {
    if (busy || cooldownRemaining > 0) return;
    setBusy(true);
    setError('');
    setSuccess('');
    setVerified(false);

    // Open VPLINK synchronously during user click with 'noopener' (preserving Referer header for VPLINK view tracking)
    let openedWindow = null;
    if (config?.watchAdUrl) {
      openedWindow = window.open(config.watchAdUrl, '_blank', 'noopener');
    }

    try {
      const res = await api.startAdReward();
      setSession({
        sessionId: res.sessionId,
        token: res.token,
        watchAdUrl: res.watchAdUrl,
        rewardCoins: res.rewardCoins,
        verified: false,
      });

      if (!openedWindow && res.watchAdUrl) {
        setError('Please tap "Open Ad Link" below to complete the advertisement.');
      }
    } catch (err) {
      setError(err.message || 'Unable to start ad reward.');
      if (err.cooldownRemainingSec) {
        setCooldownRemaining(err.cooldownRemainingSec);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleClaimReward() {
    if (!session || !verified || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.claimAdReward({
        sessionId: session.sessionId,
        token: session.token,
      });
      setSession(null);
      setVerified(false);
      setSuccess(`+${res.coinsEarned} Silver Coins added to your wallet!`);
      onCoinsEarned?.(res);
      loadConfig();
    } catch (err) {
      setError(err.message || 'Advertisement could not be verified yet.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="h-32 rounded-2xl skeleton-shimmer" />;
  }

  const adsEnabled = config?.adsEnabled !== false;
  const watchAdConfigured = Boolean(config?.watchAdConfigured);
  const rewardAmount = Number(config?.silverRewardPerAd) || 5;
  const remainingToday = Number(config?.remainingToday ?? 0);

  return (
    <div
      className={`rounded-2xl border border-slate-400/35 bg-gradient-to-br from-[#0B0E17] via-[#111827] to-[#1558C9]/20 ${
        compact ? 'p-4' : 'p-6'
      } shadow-cardBlue`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300/35 bg-slate-200/10 text-slate-200">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold text-white sm:text-lg">
              Watch Ad &amp; Earn Silver Coins
            </h3>
            <p className="text-xs text-[#94A3C0]">
              Earn <strong className="text-slate-100">+{rewardAmount} Silver Coins</strong> per
              verified ad • {remainingToday}/{config?.adDailyLimit || 20} remaining today
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full border border-slate-300/30 bg-slate-200/10 px-3 py-1 text-xs font-extrabold text-slate-100">
          <Coins className="h-3.5 w-3.5 text-slate-200" />+{rewardAmount} Silver
        </span>
      </div>

      {success && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          {success}
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!adsEnabled ? (
        <p className="mt-4 rounded-xl border border-white/10 bg-[#030407]/70 p-3 text-xs text-slate-400">
          Silver Coin ad rewards are currently paused by the Admin.
        </p>
      ) : !watchAdConfigured ? (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Watch Ad Link is not configured yet. Admin can generate &amp; link it in{' '}
          <strong>Admin Panel → Payments &amp; Ads</strong>.
        </p>
      ) : session ? (
        <div className="mt-4 space-y-3 rounded-xl border border-[#1558C9]/35 bg-[#030407]/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              {verified ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Advertisement verified! Claim your Silver Coins below.
                </>
              ) : (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#6DA2FF]" />
                  Complete the advertisement steps and return to verify your reward...
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {!verified && session.watchAdUrl && (
              <a
                href={session.watchAdUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Ad Link
              </a>
            )}
            {verified && (
              <button
                type="button"
                disabled={busy}
                onClick={handleClaimReward}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4FF24] px-4 py-2.5 text-xs font-extrabold text-[#030407] transition hover:brightness-95 disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Crediting...
                  </>
                ) : (
                  `Claim +${session.rewardCoins} Silver Coins`
                )}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={busy || cooldownRemaining > 0 || remainingToday <= 0}
            onClick={handleStartAd}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-slate-200 to-white px-5 py-2.5 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95 disabled:opacity-50"
          >
            <ExternalLink className="h-4 w-4" />
            {cooldownRemaining > 0
              ? 'Please wait before next ad'
              : remainingToday <= 0
                ? 'Daily Limit Reached'
                : `Watch Ad & Earn +${rewardAmount} Silver`}
          </button>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';

export default function WatchAdEarnCard({ onCoinsEarned, compact = false }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [watchRemaining, setWatchRemaining] = useState(0);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await api.getAdConfig();
      setConfig(cfg);
      setCooldownRemaining(Number(cfg?.cooldownRemainingSec) || 0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (watchRemaining <= 0) return undefined;
    const t = setTimeout(() => setWatchRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [watchRemaining]);

  useEffect(() => {
    if (cooldownRemaining <= 0) return undefined;
    const t = setTimeout(() => setCooldownRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownRemaining]);

  async function handleStartAd() {
    if (busy || cooldownRemaining > 0) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.startAdReward();
      setSession(res);
      setWatchRemaining(Number(res.minWatchSeconds) || 15);
      if (res.smartLinkUrl) {
        const win = window.open(res.smartLinkUrl, '_blank', 'noopener,noreferrer');
        if (!win) {
          setError('Pop-up blocked. Please use the "Open Ad Link" button below to complete the ad.');
        }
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
    if (!session || busy || watchRemaining > 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.claimAdReward({
        sessionId: session.sessionId,
        token: session.token,
      });
      setSession(null);
      setSuccess(`+${res.coinsEarned} Silver Coins added to your wallet!`);
      onCoinsEarned?.(res);
      loadConfig();
    } catch (err) {
      setError(err.message || 'Could not claim Silver Coins yet.');
      if (err.remainingSec) {
        setWatchRemaining(err.remainingSec);
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="h-32 rounded-2xl skeleton-shimmer" />;
  }

  const adsEnabled = config?.adsEnabled !== false;
  const smartLinkConfigured = Boolean(config?.smartLinkConfigured);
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
              completed ad • {remainingToday}/{config?.adDailyLimit || 20} remaining today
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
      ) : !smartLinkConfigured ? (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Smart Link URL is not configured yet. Admin can add it in{' '}
          <strong>Admin Panel → Payments &amp; Ads</strong>.
        </p>
      ) : session ? (
        <div className="mt-4 space-y-3 rounded-xl border border-[#1558C9]/35 bg-[#030407]/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-white">
              {watchRemaining > 0
                ? 'Complete viewing the sponsored ad tab...'
                : 'Ad interaction time complete! Claim your Silver Coins.'}
            </span>
            <span className="inline-flex items-center gap-1 font-mono font-bold text-[#D4FF24]">
              <Clock className="h-3.5 w-3.5" />
              {watchRemaining > 0 ? `${watchRemaining}s` : 'Ready'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {session.smartLinkUrl && (
              <a
                href={session.smartLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Ad Link
              </a>
            )}
            <button
              type="button"
              disabled={busy || watchRemaining > 0}
              onClick={handleClaimReward}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407] transition hover:brightness-95 disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Verifying...
                </>
              ) : watchRemaining > 0 ? (
                `Wait ${watchRemaining}s to Claim`
              ) : (
                `Claim +${session.rewardCoins} Silver Coins`
              )}
            </button>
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
              ? `Cooldown (${cooldownRemaining}s)`
              : remainingToday <= 0
                ? 'Daily Limit Reached'
                : `Watch Ad & Earn +${rewardAmount} Silver`}
          </button>
        </div>
      )}
    </div>
  );
}

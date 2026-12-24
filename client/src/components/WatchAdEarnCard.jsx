import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Gift,
  Loader2,
  Play,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { api } from '../api/client';

export default function WatchAdEarnCard({ onCoinsEarned, compact = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const verified = Boolean(session?.verified && !session?.stepReady && session?.status === 'verified');

  const syncActiveSession = useCallback(async () => {
    try {
      const res = await api.getActiveAdSession();
      const active = res?.session || null;
      if (active) {
        setSession(active);
        if (active.verified && !active.stepReady) setError('');
      } else {
        setSession(null);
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

  useEffect(() => {
    const adStatus = searchParams.get('adStatus');
    if (!adStatus) return;

    if (adStatus === 'verified') {
      syncActiveSession();
    } else if (adStatus === 'step_verified') {
      syncActiveSession();
      const stepNum = searchParams.get('step');
      setError('');
      setSuccess(
        stepNum
          ? `Ad ${stepNum} verified! Please complete the next ad step below.`
          : 'Ad verified! Please complete the next ad step below.'
      );
    } else if (
      adStatus === 'too_fast' ||
      adStatus === 'invalid' ||
      adStatus === 'expired' ||
      adStatus === 'no_session'
    ) {
      setSession(null);
      setError('Advertisement verification failed. Please click Watch Ad and complete the full process.');
    }

    const next = new URLSearchParams(searchParams);
    next.delete('adStatus');
    next.delete('sessionId');
    next.delete('step');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, syncActiveSession]);

  useEffect(() => {
    if (!session || verified || session.stepReady) return undefined;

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

    const isStartingFirstStep = !session?.stepReady;
    let openedWindow = null;
    if (isStartingFirstStep && config?.watchAdUrl) {
      openedWindow = window.open(config.watchAdUrl, '_blank', 'noopener');
    }

    try {
      const res = await api.startAdReward();
      const stepUrl = res.activeStepUrl || res.watchAdUrl;
      if (!isStartingFirstStep && stepUrl) {
        openedWindow = window.open(stepUrl, '_blank', 'noopener');
      }

      setSession({
        sessionId: res.sessionId,
        token: res.token,
        watchAdUrl: stepUrl,
        activeStepUrl: stepUrl,
        currentStep: res.currentStep || 1,
        totalSteps: res.totalSteps || 1,
        stepReady: Boolean(res.stepReady),
        steps: Array.isArray(res.steps) ? res.steps : [],
        rewardCoins: res.rewardCoins,
        verified: false,
      });

      if (!openedWindow && stepUrl) {
        setError(`Please tap "Open Ad ${res.currentStep || 1} Link" below to complete the advertisement.`);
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

  async function handleCancelAd() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fetch('/api/coins/ads/cancel', { method: 'POST', credentials: 'include' });
      setSession(null);
    } catch {
      setSession(null);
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
      if (res.session && !res.cycleCompleted) {
        setSession(res.session);
        setCooldownRemaining(0);
        setSuccess(
          `+${res.coinsEarned} Silver Coins added! Ad ${res.nextStep} is now available below.`
        );
      } else {
        setSession(null);
        if (res.cooldownRemainingSec > 0) {
          setCooldownRemaining(Number(res.cooldownRemainingSec));
        }
        setSuccess(
          res.claimedStep && res.cycleCompleted && Number(session.totalSteps) > 1
            ? `+${res.coinsEarned} Silver Coins added! All ${session.totalSteps} ads completed.`
            : `+${res.coinsEarned} Silver Coins added to your wallet!`
        );
      }
      onCoinsEarned?.(res);
      loadConfig();
    } catch (err) {
      setError(err.message || 'Advertisement could not be verified yet.');
      syncActiveSession();
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="h-44 rounded-2xl skeleton-shimmer" />;
  }

  const adsEnabled = config?.adsEnabled !== false;
  const watchAdConfigured = Boolean(config?.watchAdConfigured);
  const rewardAmount = Number(config?.silverRewardPerAd) || 5;
  const dailyLimit = Number(config?.adDailyLimit) || 6;
  const remainingToday = Number(config?.remainingToday ?? dailyLimit);
  const todayClaims = Number(config?.todayClaims ?? Math.max(0, dailyLimit - remainingToday));
  const todayEarnedCoins = todayClaims * rewardAmount;
  const dailyMaxCoins = dailyLimit * rewardAmount;
  const progressPercent = Math.min(100, Math.round((todayClaims / Math.max(1, dailyLimit)) * 100));

  const formatCooldown = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}h ${m}m ${rem}s`;
    if (m > 0) return `${m}m ${rem}s`;
    return `${rem}s`;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white sm:text-sm">
        <Gift className="h-4 w-4 text-[#6DA2FF]" />
        <span>EARN FREE SILVER COINS (WATCH ADS)</span>
      </div>

      <div
        className={`rounded-2xl border border-[#243252] bg-gradient-to-b from-[#0E1629] to-[#080C15] ${
          compact ? 'p-4' : 'p-5 sm:p-7'
        } shadow-cardBlue`}
      >
        {/* Top Badges */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
            <Star className="h-3 w-3 fill-current" />
            100% FREE - NO MONEY NEEDED
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#030407]/70 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-200">
            DAILY LIMIT: {remainingToday}/{dailyLimit} REMAINING
          </span>
        </div>

        {/* Title & Bilingual Subtitles */}
        <div className="mt-4 text-center">
          <h3 className="font-display text-lg font-extrabold text-white sm:text-2xl">
            Watch Video Ads &amp; Earn +{rewardAmount} Free Silver Coins
          </h3>
          <p className="mt-1 text-xs font-semibold text-[#94A3C0] sm:text-sm">
            விளம்பரம் பார்த்து இலவச சில்வர் காயின்கள் பெறுங்கள்!
          </p>
          <p className="mt-1 text-[11px] text-[#8496B8] sm:text-xs">
            Watch a short ad to get +{rewardAmount} Silver Coins instantly. Use coins to watch Donghua series &amp; movies.
          </p>
        </div>

        {/* Today's Reward Progress */}
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#050811]/80 px-4 py-2.5 text-xs">
          <span className="font-semibold text-[#94A3C0]">Today&apos;s Reward:</span>
          <div className="relative h-2 flex-1 min-w-[120px] overflow-hidden rounded-full bg-[#1C2640]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#10B981] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="inline-flex items-center gap-1.5 font-bold text-white">
            <Gift className="h-3.5 w-3.5 text-amber-300" />
            {todayEarnedCoins} / {dailyMaxCoins} Coins Earned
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
          <p className="mt-4 rounded-xl border border-white/10 bg-[#030407]/70 p-3 text-center text-xs text-slate-400">
            Silver Coin ad rewards are currently paused by the Admin.
          </p>
        ) : !watchAdConfigured ? (
          <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs text-amber-200">
            Watch Ad Link is not configured yet. Admin can generate &amp; link it in{' '}
            <strong>Admin Panel → Payments &amp; Ads</strong>.
          </p>
        ) : session ? (
          <div className="mt-5 space-y-3 rounded-xl border border-[#1558C9]/35 bg-[#030407]/80 p-4">
            {/* Sequential Ad Step Progress */}
            {Array.isArray(session.steps) && session.steps.length > 1 && (
              <div className="grid grid-cols-3 gap-2">
                {session.steps.map((step) => {
                  const isClaimed = step.status === 'claimed';
                  const isVerified = step.status === 'verified';
                  const isActive = step.status === 'active';
                  const isReady = step.status === 'ready';
                  return (
                    <div
                      key={step.stepNumber}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-bold transition ${
                        isClaimed
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : isVerified
                            ? 'border-[#D4FF24]/60 bg-[#D4FF24]/15 text-[#D4FF24]'
                            : isActive
                              ? 'border-[#1558C9] bg-[#1558C9]/20 text-white shadow-sm'
                              : isReady
                                ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                                : 'border-white/10 bg-white/[0.03] text-slate-500'
                      }`}
                    >
                      {isClaimed || isVerified ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : isActive ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6DA2FF]" />
                      ) : null}
                      <span>
                        Ad {step.stepNumber}{' '}
                        {isClaimed
                          ? 'Claimed'
                          : isVerified
                            ? 'Claim'
                            : isActive
                              ? 'Verifying'
                              : isReady
                                ? 'Ready'
                                : 'Locked'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                {verified ? (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    Ad {session.currentStep || 1} verified! Claim your Silver Coins below.
                  </>
                ) : session.stepReady ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    Ad {session.currentStep} is unlocked! Watch Ad {session.currentStep} to earn +{session.rewardCoins} Silver Coins.
                  </>
                ) : (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#6DA2FF]" />
                    {Number(session.totalSteps) > 1
                      ? `Ad ${session.currentStep || 1} of ${session.totalSteps}: Complete the ad and return to claim your coins...`
                      : 'Complete the advertisement steps and return to verify your reward...'}
                  </>
                )}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {!verified && session.stepReady && (
                <button
                  type="button"
                  disabled={busy || cooldownRemaining > 0 || remainingToday <= 0}
                  onClick={handleStartAd}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] via-[#1D8FE1] to-[#10B981] px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-white shadow transition hover:brightness-110 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  {cooldownRemaining > 0
                    ? 'Please wait before next ad'
                    : `Watch Ad ${session.currentStep} & Get +${session.rewardCoins} Silver Coins`}
                </button>
              )}

              {!verified && !session.stepReady && (session.activeStepUrl || session.watchAdUrl) && (
                <>
                  <a
                    href={session.activeStepUrl || session.watchAdUrl}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1558C9] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#1045A1]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {Number(session.totalSteps) > 1
                      ? `Open Ad ${session.currentStep || 1} Link`
                      : 'Open Ad Link'}
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCancelAd}
                    className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-semibold text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </>
              )}
              {verified && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClaimReward}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4FF24] px-4 py-3 text-xs font-extrabold text-[#030407] transition hover:brightness-95 disabled:opacity-50"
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
          <div className="mt-5">
            <button
              type="button"
              disabled={busy || cooldownRemaining > 0 || remainingToday <= 0}
              onClick={handleStartAd}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] via-[#1D8FE1] to-[#10B981] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wide text-white shadow-lg transition hover:brightness-110 disabled:opacity-50 sm:text-sm"
            >
              <Play className="h-4 w-4" />
              {remainingToday <= 0
                ? 'Daily Limit Reached'
                : cooldownRemaining > 0
                  ? `Next cycle unlocks in ${formatCooldown(cooldownRemaining)}`
                  : `WATCH AD & GET +${rewardAmount} FREE SILVER COINS`}
            </button>
          </div>
        )}

        <div className="mt-4 flex justify-center">
          <span className="rounded-full border border-white/10 bg-[#050811] px-4 py-1 text-[10px] font-semibold text-[#94A3C0]">
            +{rewardAmount} Silver per ad • Instant Credit • Free Access
          </span>
        </div>
      </div>
    </div>
  );
}

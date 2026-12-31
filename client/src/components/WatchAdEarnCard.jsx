import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Loader2,
  Play,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { api } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { rememberRewardReturn, rememberOpenedReward, forgetOpenedReward } from '../utils/rewardReturn';

function formatCooldown(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m ${rem}s`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export default function WatchAdEarnCard({ onCoinsEarned, compact = false }) {
  const { resolvedTheme } = useTheme();
  const { account } = useAuth();
  const isLight = resolvedTheme === 'light';
  const [searchParams, setSearchParams] = useSearchParams();
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cooldowns, setCooldowns] = useState({});
  const [sessionsByProvider, setSessionsByProvider] = useState({});
  const [busyProvider, setBusyProvider] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const sessionTokens = useRef(new Map());
  const actionBusy = useRef(false);
  const requestVersion = useRef(0);

  const syncActiveSessions = useCallback(async () => {
    if (actionBusy.current) return;
    const version = ++requestVersion.current;
    try {
      const res = await api.getActiveAdSession();
      if (version === requestVersion.current && !actionBusy.current && res?.sessionsByProvider) {
        setSessionsByProvider({ ...res.sessionsByProvider });
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const loadConfig = useCallback(async () => {
    if (actionBusy.current) return;
    const version = ++requestVersion.current;
    try {
      const cfg = await api.getAdConfig();
      if (version !== requestVersion.current || actionBusy.current) return;
      setConfig(cfg);
      if (Array.isArray(cfg?.links)) {
        const nextCd = {};
        const nextSessions = {};
        for (const link of cfg.links) {
          nextCd[link.providerIndex] = Number(link.cooldownRemainingSec) || 0;
          nextSessions[link.providerIndex] = link.activeSession || null;
        }
        setCooldowns(nextCd);
        setSessionsByProvider(nextSessions);
      }
    } catch (err) {
      if (version === requestVersion.current) setError(err.message || 'Unable to load Silver Coin ads. Please retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    const refresh = () => { if (!document.hidden) loadConfig(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(timer);
    };
  }, [loadConfig]);

  // Independent 1-second tick for all link cooldowns; auto-refreshes config when any timer expires
  const hasActiveCooldown = Object.values(cooldowns).some((sec) => Number(sec) > 0);
  useEffect(() => {
    if (!hasActiveCooldown) return undefined;

    const timer = setInterval(() => {
      let expiredNow = false;
      setCooldowns((prev) => {
        const next = { ...prev };
        for (const idx of Object.keys(prev)) {
          if (prev[idx] > 0) {
            next[idx] = prev[idx] - 1;
            if (next[idx] === 0) expiredNow = true;
          }
        }
        return next;
      });
      if (expiredNow) {
        loadConfig();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [hasActiveCooldown, loadConfig]);

  useEffect(() => {
    const adStatus = searchParams.get('adStatus');
    if (!adStatus) return;

    const providerIndex = Number(searchParams.get('providerIndex')) || null;

    if (adStatus === 'verified') {
      loadConfig();
      setError('');
      setSuccess(
        providerIndex
          ? `Ad Link ${providerIndex} verified! Tap Claim below to receive your Silver Coins.`
          : 'Advertisement verified! Tap Claim below to receive your Silver Coins.'
      );
    } else if (
      adStatus === 'too_fast' ||
      adStatus === 'invalid' ||
      adStatus === 'invalid_destination' ||
      adStatus === 'invalid_session' ||
      adStatus === 'ambiguous_session' ||
      adStatus === 'expired' ||
      adStatus === 'no_session' ||
      adStatus === 'error'
    ) {
      loadConfig();
      const messages = {
        invalid_destination: 'This ad link has an outdated completion URL. Please report this ad link to the administrator.',
        invalid_session: 'The ad session could not be authenticated. Reopen the ad from this account.',
        ambiguous_session: 'More than one ad is open. Complete one ad link at a time.',
        no_session: 'The return could not find your active ad session. Open the ad from this profile in the same browser.',
        too_fast: 'The ad returned before the required watch time. Please complete the full ad.',
        expired: 'This ad session expired or was cancelled. Start a new ad.',
        error: 'The verification server is temporarily unavailable. Please try again.',
      };
      setError(messages[adStatus] || 'Advertisement verification failed. Please complete the full ad.');
    }

    if (adStatus === 'claimed') { loadConfig(); setSuccess('This Silver Coin reward has already been claimed.'); }

    const next = new URLSearchParams(searchParams);
    next.delete('adStatus');
    next.delete('sessionId');
    next.delete('step');
    next.delete('providerIndex');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loadConfig]);

  // Poll/refresh when any link is in 'started' (verifying) state
  const hasVerifyingSession = Object.values(sessionsByProvider).some(
    (session) => session?.status === 'started' && !session?.verified
  );

  useEffect(() => {
    if (!hasVerifyingSession) return undefined;

    function handleReturn() {
      if (!document.hidden) {
        syncActiveSessions();
      }
    }

    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    const interval = setInterval(handleReturn, 4000);

    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
      clearInterval(interval);
    };
  }, [hasVerifyingSession, syncActiveSessions]);

  async function handleStartAd(providerIndex) {
    if (actionBusy.current || (cooldowns[providerIndex] || 0) > 0) return;
    actionBusy.current = true;
    requestVersion.current++;
    setBusyProvider(providerIndex);
    setError('');
    setSuccess('');

    // Open during the original click (mobile browsers block async popups).
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    try {
      const res = await api.startAdReward(providerIndex);
      const stepUrl = res.activeStepUrl || res.watchAdUrl;

      setSessionsByProvider((prev) => ({
        ...prev,
        [providerIndex]: {
          sessionId: res.sessionId,
          providerIndex,
          token: res.token,
          watchAdUrl: stepUrl,
          activeStepUrl: stepUrl,
          rewardCoins: res.rewardCoins,
          expiresAt: res.expiresAt,
          status: res.status || 'started',
          verified: Boolean(res.verified),
        },
      }));

      if (stepUrl && !res.verified) {
        sessionTokens.current.set(res.sessionId, res.token);
        rememberOpenedReward(window, { sessionId: res.sessionId, accountId: account?.id, providerIndex, expiresAt: res.expiresAt });
        const target = popup && !popup.closed ? popup : window;
        rememberRewardReturn(target, { sessionId: res.sessionId, token: res.token });
        target.location.assign(stepUrl);
      } else if (popup && !popup.closed) {
        popup.close();
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setError(err.message || `Unable to start Ad Link ${providerIndex}.`);
      if (err.data?.cooldownRemainingSec) {
        setCooldowns((prev) => ({
          ...prev,
          [providerIndex]: Number(err.data.cooldownRemainingSec),
        }));
      }
    } finally {
      actionBusy.current = false;
      setBusyProvider(null);
    }
  }

  function handleOpenAd(providerIndex) {
    const sess = sessionsByProvider[providerIndex];
    if (actionBusy.current || !sess?.activeStepUrl || sess.status !== 'started') return;
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    const target = popup && !popup.closed ? popup : window;
    rememberOpenedReward(window, { sessionId: sess.sessionId, accountId: account?.id, providerIndex, expiresAt: sess.expiresAt });
    rememberRewardReturn(target, { sessionId: sess.sessionId, token: sessionTokens.current.get(sess.sessionId) || sess.token || '' });
    target.location.assign(sess.activeStepUrl);
  }

  async function handleCancelAd(providerIndex) {
    if (actionBusy.current) return;
    actionBusy.current = true; requestVersion.current++;
    setBusyProvider(providerIndex);
    setError('');
    try {
      await api.cancelAdReward(providerIndex);
      forgetOpenedReward(window, sessionsByProvider[providerIndex]?.sessionId);
      setSessionsByProvider((prev) => ({ ...prev, [providerIndex]: null }));
    } catch (err) {
      setError(err.message || 'Unable to cancel ad. Please retry.');
    } finally {
      actionBusy.current = false;
      setBusyProvider(null);
    }
  }

  async function handleClaimReward(providerIndex) {
    const sess = sessionsByProvider[providerIndex];
    if (!sess || !sess.verified || actionBusy.current) return;
    actionBusy.current = true; requestVersion.current++;
    setBusyProvider(providerIndex);
    setError('');
    try {
      const res = await api.claimAdReward({
        sessionId: sess.sessionId,
        token: sess.token,
      });
      forgetOpenedReward(window, sess.sessionId);
      setSessionsByProvider((prev) => ({ ...prev, [providerIndex]: null }));
      if (res.cooldownRemainingSec > 0) {
        setCooldowns((prev) => ({ ...prev, [providerIndex]: Number(res.cooldownRemainingSec) }));
      }
      setSuccess(
        `+${res.coinsEarned} Silver Coins added from Ad Link ${providerIndex}!`
      );
      onCoinsEarned?.(res);
    } catch (err) {
      setError(err.message || 'Advertisement could not be verified yet.');
    } finally {
      actionBusy.current = false;
      setBusyProvider(null);
      loadConfig();
    }
  }

  if (loading) {
    return <div className="h-44 rounded-2xl skeleton-shimmer" />;
  }

  const adsEnabled = config?.adsEnabled !== false;
  const links = Array.isArray(config?.links) ? config.links.filter((l) => l.configured) : [];
  const watchAdConfigured = links.length > 0;
  const defaultReward = Number(config?.silverRewardPerAd) || 5;
  const dailyLimit = Number(config?.adDailyLimit) || 6;
  const remainingToday = Number(config?.remainingToday ?? dailyLimit);
  const todayClaims = Number(config?.todayClaims ?? Math.max(0, dailyLimit - remainingToday));
  const progressPercent = Math.min(100, Math.round((todayClaims / Math.max(1, dailyLimit)) * 100));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white sm:text-sm">
        <Gift className="h-4 w-4 text-[#6DA2FF]" />
        <span>EARN FREE SILVER COINS (WATCH ADS)</span>
      </div>

      <div
        className={`rewards-card-light rounded-2xl border border-[#243252] bg-gradient-to-b from-[#0E1629] to-[#080C15] ${
          compact ? 'p-4' : 'p-5 sm:p-7'
        } shadow-cardBlue`}
      >
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
            <Star className="h-3 w-3 fill-current" />
            100% FREE - NO MONEY NEEDED
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#030407]/70 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-200">
            DAILY LIMIT: {remainingToday}/{dailyLimit} REMAINING
          </span>
        </div>

        <div className="mt-4 text-center">
          <h3 className="font-display text-lg font-extrabold text-white sm:text-2xl">
            Watch Video Ads &amp; Earn Free Silver Coins
          </h3>
          <p className="mt-1 text-xs font-semibold text-[#94A3C0] sm:text-sm">
            விளம்பரம் பார்த்து இலவச சில்வர் காயின்கள் பெறுங்கள்!
          </p>
          <p className="mt-1 text-[11px] text-[#8496B8] sm:text-xs">
            Each Ad Link has its own independent reward &amp; cooldown timer. Watch any available link anytime!
          </p>
        </div>

        {/* Today's Reward Progress */}
        <div
          className={`mt-5 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            isLight
              ? 'border-[#CBD5E1] bg-[#F8FAFC]'
              : 'border-white/10 bg-[#050811]/80'
          }`}
        >
          <span className={`font-semibold ${isLight ? 'text-[#475569]' : 'text-[#94A3C0]'}`}>
            Today&apos;s Claims:
          </span>
          <div
            className={`relative h-2 flex-1 min-w-[120px] overflow-hidden rounded-full ${
              isLight ? 'bg-[#E2E8F0]' : 'bg-[#1C2640]'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isLight ? 'bg-[#16A34A]' : 'bg-gradient-to-r from-[#2563EB] to-[#10B981]'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span
            className={`inline-flex items-center gap-1.5 font-bold ${
              isLight ? 'text-[#0F172A]' : 'text-white'
            }`}
          >
            <Gift className={`h-3.5 w-3.5 ${isLight ? 'text-[#16A34A]' : 'text-amber-300'}`} />
            {todayClaims} / {dailyLimit} Completed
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

        {!config ? (
          <button type="button" onClick={loadConfig} className="mt-4 w-full rounded-xl border border-white/15 p-3 text-xs font-semibold text-slate-200">Retry loading Silver Coin ads</button>
        ) : !adsEnabled ? (
          <p className="mt-4 rounded-xl border border-white/10 bg-[#030407]/70 p-3 text-center text-xs text-slate-400">
            Silver Coin ad rewards are currently paused by the Admin.
          </p>
        ) : !watchAdConfigured ? (
          <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center text-xs text-amber-200">
            Watch Ad Links are not configured yet. Admin can configure them in{' '}
            <strong>Admin Panel → Payments &amp; Ads</strong>.
          </p>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {links.map((link) => {
              const idx = link.providerIndex;
              const sess = sessionsByProvider[idx];
              const cdSec = Number(cooldowns[idx]) || 0;
              const isBusy = busyProvider === idx;
              const isVerified = Boolean(sess?.verified && sess?.status === 'verified');
              const isStarted = Boolean(sess && !isVerified && sess?.status === 'started');
              const reward = Number(link.rewardCoins) || defaultReward;

              return (
                <div
                  key={idx}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                    isVerified
                      ? 'border-[#D4FF24]/60 bg-[#D4FF24]/10'
                      : isStarted
                        ? 'border-[#1558C9] bg-[#1558C9]/15'
                        : cdSec > 0
                          ? 'border-white/10 bg-[#030407]/60'
                          : 'border-[#243252] bg-[#050811]/90 hover:border-[#1558C9]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                        Ad Link {idx}
                      </span>
                      <span className="rounded-full bg-[#1558C9]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#6DA2FF]">
                        +{reward} Silver
                      </span>
                    </div>

                    <div className="mt-2.5 text-xs">
                      {isVerified ? (
                        <p className="flex items-center gap-1.5 font-semibold text-[#D4FF24]">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          Verified! Ready to claim.
                        </p>
                      ) : isStarted ? (
                        <p className="flex items-center gap-1.5 font-medium text-blue-200">
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-[#6DA2FF]" />
                          Waiting for ad completion...
                        </p>
                      ) : cdSec > 0 ? (
                        <p className="flex items-center gap-1.5 font-semibold text-amber-300">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          Resets in {formatCooldown(cdSec)}
                        </p>
                      ) : remainingToday <= 0 ? (
                        <p className="text-slate-400">Daily limit reached</p>
                      ) : (
                        <p className="flex items-center gap-1.5 text-emerald-300 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          Available Now
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-2">
                    {isVerified ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleClaimReward(idx)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#D4FF24] px-3 py-2.5 text-xs font-extrabold text-[#030407] transition hover:brightness-95 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Crediting...
                          </>
                        ) : (
                          `Claim +${sess?.rewardCoins || reward} Silver`
                        )}
                      </button>
                    ) : isStarted ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOpenAd(idx)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1558C9] px-3 py-2 text-xs font-extrabold text-white transition hover:bg-[#1045A1]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Ad
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCancelAd(idx)}
                          className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || cdSec > 0 || remainingToday <= 0}
                        onClick={() => handleStartAd(idx)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] via-[#1D8FE1] to-[#10B981] px-3 py-2.5 text-xs font-extrabold uppercase tracking-wide text-white shadow transition hover:brightness-110 disabled:opacity-45"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {cdSec > 0
                          ? `Wait ${formatCooldown(cdSec)}`
                          : remainingToday <= 0
                            ? 'Limit Reached'
                            : `Watch Ad ${idx}`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex justify-center">
          <span
            className={`rounded-full border px-4 py-1 text-[10px] font-semibold ${
              isLight
                ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]'
                : 'border-white/10 bg-[#050811] text-[#94A3C0]'
            }`}
          >
            Independent Cooldowns • Server Verified • Instant Silver Credit
          </span>
        </div>
      </div>
    </div>
  );
}

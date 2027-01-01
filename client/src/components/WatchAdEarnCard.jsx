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
import { rememberRewardReturn, rememberOpenedReward, forgetOpenedReward, getRewardReturn, clearRewardReturn, completeRewardReturn } from '../utils/rewardReturn';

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
  const [returnBusy, setReturnBusy] = useState(false);
  const [retryReturn, setRetryReturn] = useState(0);
  const [claimedAd, setClaimedAd] = useState(null);
  const [visitClock, setVisitClock] = useState(Date.now);
  const scrollTarget = useRef(null);
  const returnInFlight = useRef(null);
  const onCoinsEarnedRef = useRef(onCoinsEarned);
  useEffect(() => { onCoinsEarnedRef.current = onCoinsEarned; }, [onCoinsEarned]);
  const returnKey = searchParams.get('rewardReturnKey');
  const returnSid = searchParams.get('rewardReturnSid') || '';
  const sessionTokens = useRef(new Map());
  const launchedVisit = useRef(null);
  const actionBusy = useRef(false);
  const requestVersion = useRef(0);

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

  const hasWaitingVisit = Object.values(sessionsByProvider).some(session =>
    session?.status === 'started' && Number(session.visitReadyAt) > visitClock);
  useEffect(() => {
    if (!hasWaitingVisit) return undefined;
    setVisitClock(Date.now());
    const timer = setInterval(() => setVisitClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasWaitingVisit]);

  const showCredit = useCallback((data) => {
    const providerIndex = Number(data.providerIndex) || null;
    const coins = Number(data.coinsEarned);
    if (providerIndex) {
      scrollTarget.current = providerIndex;
      setSessionsByProvider(prev => ({ ...prev, [providerIndex]: null }));
      if (Number(data.cooldownRemainingSec) > 0) setCooldowns(prev => ({ ...prev, [providerIndex]: Number(data.cooldownRemainingSec) }));
    }
    if (Number.isFinite(coins) && coins > 0) setClaimedAd({ providerIndex, coins });
    setSuccess(Number.isFinite(coins) && coins > 0
      ? `Ad Link ${providerIndex || ''}: +${coins} Silver Coins ${data.alreadyClaimed ? 'already credited' : 'credited automatically'}!`
      : 'This Silver Coin reward has already been credited.');
    if (launchedVisit.current?.sessionId === data.sessionId) launchedVisit.current = null;
    clearRewardReturn(window, data.sessionId);
    if (Number.isFinite(data.silverBalance) && !data.alreadyClaimed) {
      Promise.resolve(onCoinsEarnedRef.current?.(data)).catch(() => {});
    } else {
      api.getCoinWallet().then(fresh => onCoinsEarnedRef.current?.(fresh)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (returnKey === null || !account?.id) return undefined;
    let cancelled = false;
    let retryTimer;
    const requestId = JSON.stringify([returnKey, returnSid, account.id, retryReturn]);
    // Reuse the same request during React's development double-mount. The
    // server transaction is also idempotent if the browser retries.
    async function processReturn() {
      let binding = getRewardReturn(window, returnSid, account.id);
      if (binding?.ambiguous) return { status: 'ambiguous_session' };
      let data;
      for (let i = 0; i < 2; i++) {
        try {
          data = await completeRewardReturn(api, returnKey, binding);
          if (data?.status && data.status !== 'error') return data;
          if (data?.claimPending && data.sessionId && !binding) {
            binding = { sessionId: data.sessionId, token: '' };
            rememberRewardReturn(window, binding);
          }
        } catch (err) {
          if (err.status === 403) return { status: 'request_blocked' };
          if (err.status === 400) return { status: 'invalid_session' };
        }
        if (i === 0) await new Promise(resolve => setTimeout(resolve, 1200));
      }
      return data || { status: 'error' };
    }

    setReturnBusy(true);
    setError('');
    setSuccess('');
    actionBusy.current = true;
    requestVersion.current++;
    if (returnInFlight.current?.id !== requestId) {
      returnInFlight.current = { id: requestId, promise: processReturn() };
    }
    returnInFlight.current.promise.then(async data => {
      if (cancelled) return;
      const status = data?.status || 'error';
      const providerIndex = Number(data?.providerIndex) || null;
      if (status === 'claimed') {
        showCredit(data);
      } else if (status === 'waiting') {
        // The user's callback arrived before the administrator's configured
        // minimum duration. Keep the session and retry once the server permits.
        const seconds = Math.max(1, Math.min(180, Number(data.retryAfterSec) || 1));
        setError(`Your link visit is nearly ready. Silver will be credited automatically in ${seconds}s.`);
        retryTimer = setTimeout(() => setRetryReturn(value => value + 1), seconds * 1000 + 300);
      } else if (status === 'verified') {
        if (providerIndex) scrollTarget.current = providerIndex;
        setError(data.claimError || 'Reward ready, but automatic credit could not finish. Your reward is available below.');
        clearRewardReturn(window, data.sessionId);
      } else {
        const messages = {
          invalid_destination: 'The link return could not be matched. Use Claim visit reward below for your exact ad.',
          visit_unavailable: 'This reward link was changed or paused. Please open the current link again.',
          invalid_session: 'The ad session could not be authenticated. Sign in with the same account.',
          ambiguous_session: 'Multiple ads are open. Use Claim visit reward on the ad you just completed.',
          no_session: 'The active ad session could not be found. Retry in the same browser and account.',
          too_fast: 'The ad returned before the required watch time. Please complete the full ad.',
          expired: 'This ad session expired or was cancelled. Start a new ad.',
          request_blocked: 'The verification request was blocked. Retry in the same browser.',
          error: 'Verification or credit is temporarily unavailable. Retry below without watching again.',
        };
        setError(messages[status] || 'Advertisement verification failed.');
        if (['expired', 'too_fast'].includes(status)) clearRewardReturn(window, data.sessionId);
      }
      if (cancelled) return;
      actionBusy.current = false;
      setReturnBusy(false);
      // Keep the genuine return on retryable failures, but strip callback
      // parameters after credit or a definitive result.
      if (!['error','no_session','request_blocked','invalid_destination','waiting'].includes(status)) {
        setSearchParams(prev => {
          const next = new URLSearchParams(prev);
          next.delete('rewardReturnKey');
          next.delete('rewardReturnSid');
          if (providerIndex && ['claimed','verified'].includes(status)) next.set('rewardProvider', String(providerIndex));
          return next;
        }, { replace: true });
      }
      loadConfig();
    }).catch(() => {
      if (cancelled) return;
      actionBusy.current = false;
      setReturnBusy(false);
      setError('Unable to complete the reward. Retry verification below.');
      loadConfig();
    });
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [returnKey, returnSid, account?.id, retryReturn, loadConfig, setSearchParams, showCredit]);

  useEffect(() => {
    if (loading || !config || !scrollTarget.current) return;
    const target = document.getElementById(`silver-ad-link-${scrollTarget.current}`);
    if (!target) return;
    scrollTarget.current = null;
    const frame = requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [loading, config, claimedAd]);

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
        invalid_destination: 'Use Claim visit reward on the ad you just completed.',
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

  const completeVisit = useCallback(async (sess) => {
    if (!sess?.sessionId || actionBusy.current || !account?.id) return;
    actionBusy.current = true; requestVersion.current++;
    setBusyProvider(sess.providerIndex);
    setError(''); setSuccess('');
    try {
      const token = sessionTokens.current.get(sess.sessionId) || sess.token || '';
      const data = await api.completeAdVisit({ sessionId: sess.sessionId, token });
      if (data.status === 'claimed') {
        showCredit(data);
        // A manual claim can recover a stale completion URL in this tab.
        setSearchParams(prev => {
          const next = new URLSearchParams(prev);
          next.delete('rewardReturnKey'); next.delete('rewardReturnSid');
          return next;
        }, { replace: true });
      } else if (data.status === 'waiting') {
        setError(`Please complete the link visit. Claim becomes available in ${data.retryAfterSec || 1}s.`);
      } else if (data.status === 'verified') {
        setError(data.claimError || 'Reward ready. Retry to finish crediting your wallet.');
      } else {
        setError(data.status === 'visit_unavailable' ? 'This link was changed or paused. Open the current link again.'
          : data.status === 'expired' ? 'This reward session expired. Please open the ad again.'
          : 'Could not credit the link visit. Retry using the same account.');
      }
    } catch (err) {
      setError(err.message || 'Could not credit the link visit. Please retry.');
    } finally {
      actionBusy.current = false;
      setBusyProvider(null);
      loadConfig();
    }
  }, [account?.id, showCredit, setSearchParams, loadConfig]);

  useEffect(() => {
    // No continuous database polling while an ad is open. A genuine browser
    // return triggers at most one attempt for the exact link this tab launched.
    const away = () => { if (launchedVisit.current) launchedVisit.current.away = true; };
    const returned = () => {
      if (document.hidden || !document.hasFocus()) { away(); return; }
      const visit = launchedVisit.current;
      if (!visit?.away || visit.accountId !== account?.id || returnKey !== null || actionBusy.current) return;
      visit.away = false;
      // Early tab switches should not destroy the pending visit or auto-award
      // while the browser stays on this page. The explicit button can recover.
      if (Date.now() >= Number(visit.visitReadyAt)) completeVisit(visit);
    };
    window.addEventListener('blur', away);
    window.addEventListener('focus', returned);
    document.addEventListener('visibilitychange', returned);
    return () => {
      window.removeEventListener('blur', away);
      window.removeEventListener('focus', returned);
      document.removeEventListener('visibilitychange', returned);
    };
  }, [account?.id, returnKey, completeVisit]);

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
          visitReadyAt: res.visitReadyAt,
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
        launchedVisit.current = { sessionId: res.sessionId, providerIndex, token: res.token,
          accountId: account?.id, visitReadyAt: res.visitReadyAt, away: document.hidden || !document.hasFocus() };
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
    launchedVisit.current = { ...sess, accountId: account?.id,
      away: document.hidden || !document.hasFocus() };
  }

  async function handleCancelAd(providerIndex) {
    if (actionBusy.current) return;
    actionBusy.current = true; requestVersion.current++;
    setBusyProvider(providerIndex);
    setError('');
    try {
      await api.cancelAdReward(providerIndex);
      forgetOpenedReward(window, sessionsByProvider[providerIndex]?.sessionId);
      if (launchedVisit.current?.providerIndex === providerIndex) launchedVisit.current = null;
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

  if (loading && !returnBusy) {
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
            Open an available ad link, complete the visit and return. Coins are credited automatically; if there is no redirect, tap Claim visit reward.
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

        {returnBusy && (
          <div role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-blue-400/35 bg-blue-500/15 px-3.5 py-2.5 text-xs font-bold text-blue-200">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> Checking your reward session and automatically crediting Silver Coins…
          </div>
        )}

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
            {returnKey !== null && !returnBusy && (
              <button type="button" className="ml-auto rounded-lg border border-rose-300/30 px-2 py-1 font-bold" onClick={() => setRetryReturn(value => value + 1)}>Retry</button>
            )}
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
              const visitWait = Math.max(0, Math.ceil(((Number(sess?.visitReadyAt) || 0) - visitClock) / 1000));
              const reward = Number(link.rewardCoins) || defaultReward;

              return (
                <div
                  key={idx}
                  id={`silver-ad-link-${idx}`}
                  className={`scroll-mt-24 flex flex-col justify-between rounded-xl border p-4 transition ${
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

                    {claimedAd?.providerIndex === idx && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" /> +{claimedAd.coins} Silver credited automatically
                      </p>
                    )}
                    <div className="mt-2.5 text-xs">
                      <p className="mb-1.5 text-[11px] text-[#94A3C0]">
                        Reset: {formatCooldown(Number(link.cooldownMinutes) * 60)} after claim
                      </p>
                      {isVerified ? (
                        <p className="flex items-center gap-1.5 font-semibold text-[#D4FF24]">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          Reward ready to claim.
                        </p>
                      ) : isStarted ? (
                        <p className="flex items-center gap-1.5 font-medium text-blue-200">
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-[#6DA2FF]" />
                          Complete the link visit, then return to claim.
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
                        disabled={isBusy || returnBusy}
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
                      <>
                        <button type="button" disabled={isBusy || returnBusy || visitWait > 0}
                          onClick={() => completeVisit(sess)}
                          className="inline-flex w-full justify-center rounded-xl bg-[#D4FF24] px-3 py-2.5 text-xs font-extrabold text-[#030407] disabled:opacity-50">
                          {isBusy ? 'Crediting…' : visitWait > 0 ? `Claim after ${formatCooldown(visitWait)}` : `Claim visit reward +${sess.rewardCoins || reward} Silver`}
                        </button>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy || returnBusy}
                          onClick={() => handleOpenAd(idx)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1558C9] px-3 py-2 text-xs font-extrabold text-white transition hover:bg-[#1045A1]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Ad
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || returnBusy}
                          onClick={() => handleCancelAd(idx)}
                          className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || returnBusy || cdSec > 0 || remainingToday <= 0}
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
            Independent Cooldowns • Automatic Silver Credit
          </span>
        </div>
      </div>
    </div>
  );
}

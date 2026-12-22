import { useCallback, useEffect, useRef, useState } from 'react';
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

function detectAdBlocker() {
  if (typeof document === 'undefined') return false;
  try {
    const bait = document.createElement('div');
    bait.className = 'adsbox ad-banner ad-placement pub_300x250';
    bait.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;';
    bait.innerHTML = '&nbsp;';
    document.body.appendChild(bait);
    const blocked =
      bait.offsetHeight === 0 ||
      bait.offsetParent === null ||
      window.getComputedStyle(bait).display === 'none' ||
      window.getComputedStyle(bait).visibility === 'hidden';
    bait.remove();
    return blocked;
  } catch {
    return false;
  }
}

export default function WatchAdEarnCard({ onCoinsEarned, compact = false }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [readyToClaim, setReadyToClaim] = useState(false);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const openedMarkedRef = useRef(false);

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
    if (cooldownRemaining <= 0) return undefined;
    const t = setTimeout(() => setCooldownRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownRemaining]);

  const checkServerVerification = useCallback(
    async (activeSession) => {
      if (!activeSession) return;
      const adBlockDetected = detectAdBlocker();
      try {
        const res = await api.verifyAdReward({
          sessionId: activeSession.sessionId,
          token: activeSession.token,
          adBlockDetected,
        });
        if (res?.readyToClaim) {
          setReadyToClaim(true);
          setError('');
        } else if (res?.adBlockDetected) {
          setReadyToClaim(false);
          setSession(null);
          setError(res.error || 'Ad blocker detected. Please disable your ad blocker to earn Silver Coins.');
        } else if (res?.error) {
          setReadyToClaim(false);
          setSession(null);
          setError(res.error);
        }
      } catch (err) {
        if (err?.status === 403 || err?.adBlockDetected) {
          setReadyToClaim(false);
          setSession(null);
        }
        if (err?.message) {
          setError(err.message);
        }
      }
    },
    []
  );

  // Track when user actually leaves to view the opened Smart Link ad tab and verify upon return
  useEffect(() => {
    if (!session || readyToClaim) return undefined;

    function handleLeftPage() {
      if (openedMarkedRef.current || !session) return;
      openedMarkedRef.current = true;
      api
        .markAdOpened({ sessionId: session.sessionId, token: session.token })
        .catch(() => {});
    }

    function handleVisibilityOrFocus() {
      if (document.hidden) {
        handleLeftPage();
      } else if (openedMarkedRef.current) {
        checkServerVerification(session);
      }
    }

    window.addEventListener('blur', handleLeftPage);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const interval = setInterval(() => {
      if (openedMarkedRef.current) {
        checkServerVerification(session);
      }
    }, 3000);

    return () => {
      window.removeEventListener('blur', handleLeftPage);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(interval);
    };
  }, [session, readyToClaim, checkServerVerification]);

  async function handleStartAd() {
    if (busy || cooldownRemaining > 0) return;
    setBusy(true);
    setError('');
    setSuccess('');
    setReadyToClaim(false);
    openedMarkedRef.current = false;

    const adBlockDetected = detectAdBlocker();
    if (adBlockDetected) {
      setBusy(false);
      setError('Ad blocker detected. Please disable your ad blocker to earn Silver Coins.');
      return;
    }

    // Open Smart Link synchronously during user click gesture so mobile/desktop browsers don't block it
    let openedWindow = null;
    if (config?.smartLinkUrl) {
      openedWindow = window.open(config.smartLinkUrl, '_blank', 'noopener,noreferrer');
    }

    try {
      const res = await api.startAdReward({ adBlockDetected: false });
      setSession(res);
      if (openedWindow) {
        openedMarkedRef.current = true;
        api
          .markAdOpened({ sessionId: res.sessionId, token: res.token })
          .catch(() => {});
      } else if (res.smartLinkUrl) {
        setError('Please tap "Open Ad Link" below to view the advertisement.');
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
    if (!session || !readyToClaim || busy) return;
    setBusy(true);
    setError('');
    const adBlockDetected = detectAdBlocker();
    try {
      const res = await api.claimAdReward({
        sessionId: session.sessionId,
        token: session.token,
        adBlockDetected,
      });
      setSession(null);
      setReadyToClaim(false);
      openedMarkedRef.current = false;
      setSuccess(`+${res.coinsEarned} Silver Coins added to your wallet!`);
      onCoinsEarned?.(res);
      loadConfig();
    } catch (err) {
      setError(err.message || 'Could not claim Silver Coins yet.');
      if (err?.status === 400 || err?.status === 403 || err?.status === 409) {
        setReadyToClaim(false);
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
      ) : !smartLinkConfigured ? (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Smart Link URL is not configured yet. Admin can add it in{' '}
          <strong>Admin Panel → Payments &amp; Ads</strong>.
        </p>
      ) : session ? (
        <div className="mt-4 space-y-3 rounded-xl border border-[#1558C9]/35 bg-[#030407]/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              {readyToClaim ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Advertisement verified! You can claim your Silver Coins now.
                </>
              ) : (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#6DA2FF]" />
                  Viewing sponsored advertisement... Keep the ad tab open until verification completes.
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {!readyToClaim && session.smartLinkUrl && (
              <a
                href={session.smartLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (!openedMarkedRef.current) {
                    openedMarkedRef.current = true;
                    api
                      .markAdOpened({ sessionId: session.sessionId, token: session.token })
                      .catch(() => {});
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Ad Link
              </a>
            )}

            {readyToClaim && (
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

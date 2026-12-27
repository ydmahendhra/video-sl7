const DEFAULT_POPUP_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours per Section 8C
const POPUP_STORAGE_KEY = 'donghua_ad_popup_last_at';
const POPUP_SCRIPT_SRC = 'https://bauval.org/14/4188b54c53702d4f6082b4d7ff585daa';

const EXCLUDED_ROUTE_PREFIXES = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/wallet',
  '/coins',
  '/buy-coins',
  '/admin',
  '/artist',
];

let currentEligibility = {
  subscriptionStatusResolved: false,
  hasAdFreeAccess: false,
  canShowGeneralAds: false,
  canShowPopunder: false,
  popunderCooldownMs: DEFAULT_POPUP_COOLDOWN_MS,
};

export function updateAdManagerEligibility(eligibility, adConfig) {
  const hours = Math.min(168, Math.max(1, Number(adConfig?.popunderIntervalHours) || 24));
  currentEligibility = {
    subscriptionStatusResolved: Boolean(eligibility?.subscriptionStatusResolved),
    hasAdFreeAccess: Boolean(eligibility?.hasAdFreeAccess),
    canShowGeneralAds: Boolean(eligibility?.canShowGeneralAds),
    canShowPopunder: Boolean(eligibility?.canShowPopunder),
    popunderCooldownMs: hours * 60 * 60 * 1000,
  };
  // Immediately remove injected popup script if user becomes Ad-Free
  if (currentEligibility.hasAdFreeAccess && typeof document !== 'undefined') {
    const existing = document.querySelector('script[data-donghua-ad-popup="true"]');
    if (existing) existing.remove();
  }
}

export function isAdRestrictedRoute(pathname) {
  const path = String(pathname || '/').toLowerCase();
  return EXCLUDED_ROUTE_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function getLastPopupTimestamp() {
  try {
    const val = Number(localStorage.getItem(POPUP_STORAGE_KEY) || 0);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function canTriggerPopupAd(now = Date.now()) {
  if (typeof window === 'undefined') return false;
  if (!currentEligibility.subscriptionStatusResolved) return false;
  if (currentEligibility.hasAdFreeAccess) return false;
  if (!currentEligibility.canShowGeneralAds || !currentEligibility.canShowPopunder) return false;
  if (isAdRestrictedRoute(window.location.pathname)) return false;
  if (document.fullscreenElement || document.webkitFullscreenElement) return false;
  const lastAt = getLastPopupTimestamp();
  return now - lastAt >= (currentEligibility.popunderCooldownMs || DEFAULT_POPUP_COOLDOWN_MS);
}

export function markPopupTriggered(now = Date.now()) {
  try {
    localStorage.setItem(POPUP_STORAGE_KEY, String(now));
  } catch {
    // Ignore storage errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('donghua_ad_cooldown');
      ch.postMessage({ lastAt: now });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
}

/**
 * Loads the Popunder/Popup script at most once per 24-hour window for eligible non-subscribed users.
 * Completely disabled for Ad-Free subscribers and while subscription status is loading.
 */
export function initControlledAdPopupManager() {
  if (typeof window === 'undefined' || window.__donghuaAdManagerInit) return () => {};
  window.__donghuaAdManagerInit = true;

  let scriptInjected = false;
  let channel = null;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('donghua_ad_cooldown');
      channel.onmessage = (event) => {
        const remoteAt = Number(event?.data?.lastAt || 0);
        if (remoteAt > getLastPopupTimestamp()) {
          try {
            localStorage.setItem(POPUP_STORAGE_KEY, String(remoteAt));
          } catch {
            // Ignore
          }
        }
      };
    }
  } catch {
    // Ignore
  }

  function handleUserBrowseClick(event) {
    const target = event?.target;
    if (!target || typeof target.closest !== 'function') return;

    if (
      target.closest('.video-player-container') ||
      target.closest('form') ||
      target.closest('nav')
    ) {
      return;
    }

    if (!canTriggerPopupAd()) return;

    markPopupTriggered();

    if (scriptInjected || document.querySelector('script[data-donghua-ad-popup="true"]')) {
      return;
    }
    scriptInjected = true;

    const script = document.createElement('script');
    script.async = true;
    script.src = POPUP_SCRIPT_SRC;
    script.setAttribute('data-cfasync', 'false');
    script.setAttribute('data-donghua-ad-popup', 'true');
    document.body.appendChild(script);
  }

  document.addEventListener('click', handleUserBrowseClick, { passive: true });

  return () => {
    document.removeEventListener('click', handleUserBrowseClick);
    if (channel) channel.close();
    window.__donghuaAdManagerInit = false;
  };
}

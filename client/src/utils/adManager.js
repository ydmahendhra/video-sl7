const POPUP_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
const POPUP_STORAGE_KEY = 'donghua_ad_popup_last_at';
const POPUP_SCRIPT_SRC = 'https://bauval.org/14/4188b54c53702d4f6082b4d7ff585daa';

const EXCLUDED_ROUTE_PREFIXES = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/admin',
  '/artist',
];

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
  if (isAdRestrictedRoute(window.location.pathname)) return false;
  if (document.fullscreenElement || document.webkitFullscreenElement) return false;
  const lastAt = getLastPopupTimestamp();
  return now - lastAt >= POPUP_COOLDOWN_MS;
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
 * Loads the external notification/popup script at most once per 10-minute cooldown window,
 * never on initial page load, auth pages, or inside video player controls.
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

    // Never trigger on video player, fullscreen, rotation, or auth/navigation controls
    if (
      target.closest('.video-player-container') ||
      target.closest('form') ||
      target.closest('nav')
    ) {
      return;
    }

    if (!canTriggerPopupAd()) return;

    // Mark cooldown immediately before injecting so simultaneous clicks/tabs cannot double-fire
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

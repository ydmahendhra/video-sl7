const POPUP_STORAGE_KEY = 'donghua_ad_popup_last_at';
let lastPopup = 0;

export function isPublicAdRoute(path) {
  return /^\/(?:$|(?:library|donghua|movies|movie|watch|ongoing|completed|search)(?:\/|$))/i.test(path);
}

// Only arm the popup inside sponsored content. Never attach a third-party
// click handler to app navigation, account forms or the video player.
export function reservePopup(hours) {
  const interval = Math.min(168, Math.max(1, Number(hours) || 24)) * 3600000;
  try {
    lastPopup = Math.max(lastPopup, Number(localStorage.getItem(POPUP_STORAGE_KEY)) || 0);
  } catch { /* Storage may be blocked. Keep the in-memory limit. */ }
  const now = Date.now();
  if (now - lastPopup < interval || document.fullscreenElement || document.webkitFullscreenElement) return false;
  lastPopup = now;
  try { localStorage.setItem(POPUP_STORAGE_KEY, String(now)); } catch { /* Session only. */ }
  return true;
}

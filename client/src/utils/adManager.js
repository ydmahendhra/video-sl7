const POPUP_STORAGE_KEY = 'donghua_ad_popup_last_at';
const sources = {
  popunder: 'https://abscloud.org/1/43e575c65cb1256477603ae0c3b5236d',
  social: 'https://bauval.org/14/4188b54c53702d4f6082b4d7ff585daa',
};

export function isPublicAdRoute(path) {
  return /^\/(?:$|(?:library|donghua|movies|movie|watch|ongoing|completed|search)(?:\/|$))/i.test(path);
}

function cooldownPassed(hours) {
  const interval = Math.min(168, Math.max(1, Number(hours) || 24)) * 3600000;
  try {
    const last = Number(localStorage.getItem(POPUP_STORAGE_KEY)) || 0;
    return Date.now() - last >= interval;
  } catch {
    return true;
  }
}

function recordInteraction(event) {
  if (!event.isTrusted || !isPublicAdRoute(location.pathname) ||
      document.fullscreenElement || document.webkitFullscreenElement) return;
  document.removeEventListener('click', recordInteraction, true);
  try {
    localStorage.setItem(POPUP_STORAGE_KEY, String(Date.now()));
  } catch { /* The per-document script guard remains in effect. */ }
}

const installed = new Set();

function install(format, target) {
  if (installed.has(format)) return;
  const script = document.createElement('script');
  script.dataset.cfasync = 'false';
  script.dataset.dtFormat = format;
  script.async = true;
  script.src = sources[format];
  script.onload = () => {
    script.dataset.state = 'loaded';
    if (format === 'popunder') document.addEventListener('click', recordInteraction, true);
  };
  script.onerror = () => {
    installed.delete(format);
    script.remove();
    console.warn('Unable to load ad script:', format);
  };
  installed.add(format);
  target.appendChild(script);
}

// Removing a script element does not remove the provider's document listeners.
// Start a clean document before rendering a protected page or an ad-free session.
export function requiresCleanPage(social, popunder) {
  return (!social && installed.has('social')) || (!popunder && installed.has('popunder'));
}

export function installPageAds(social, popunder, hours) {
  if (!isPublicAdRoute(location.pathname)) return;
  if (popunder && cooldownPassed(hours)) install('popunder', document.head);
  if (social) install('social', document.body);
}

const sources = {
  popunder: 'https://abscloud.org/1/8ece25e984bc376f715160c82f482e47',
  social: 'https://bauval.org/14/003fb4c7c004c62717744ad004e17c78',
};

export function isPublicAdRoute(path) {
  return /^\/(?:$|(?:library|donghua|movies|movie|watch|ongoing|completed|search)(?:\/|$))/i.test(path);
}

// The provider tracks successful impressions and frequency. A normal website
// click does not prove a popup opened; storing it suppressed legitimate ads.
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

export function installPageAds(social, popunder) {
  if (!isPublicAdRoute(location.pathname)) return;
  if (popunder) install('popunder', document.head);
  if (social) install('social', document.body);
}


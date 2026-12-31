import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AD_FRAME_ORIGIN, getIsolatedAdFrameUrl, mountAdFrame } from '../utils/adFrame';

export const ADSTERRA_UNITS = {
  rect300x250: {
    key: '247f70107276a77ccdd2c2e2cb7fad5a',
    width: 300,
    height: 250,
    src: 'https://bauval.org/22/247f70107276a77ccdd2c2e2cb7fad5a',
  },
  leaderboard728x90: {
    key: '27cd7394176e09bd6d0de507f9f12905',
    width: 728,
    height: 90,
    src: 'https://bauval.org/22/27cd7394176e09bd6d0de507f9f12905',
  },
  mobile320x50: {
    key: '9cdc8bc0b7cac15e3a2f44819a763728',
    width: 320,
    height: 50,
    src: 'https://bauval.org/22/9cdc8bc0b7cac15e3a2f44819a763728',
  },
  sky160x300: {
    key: '6c5474de8c999d7bbe74abb241a2ee4b',
    width: 160,
    height: 300,
    src: 'https://bauval.org/22/6c5474de8c999d7bbe74abb241a2ee4b',
  },
  sky160x600: {
    key: 'e4df86e23bfac9b5a249b9b47cb2abe4',
    width: 160,
    height: 600,
    src: 'https://bauval.org/22/e4df86e23bfac9b5a249b9b47cb2abe4',
  },
  banner468x60: {
    key: 'cfc3a3c208585d9d1eb33f519d503573',
    width: 468,
    height: 60,
    src: 'https://bauval.org/22/cfc3a3c208585d9d1eb33f519d503573',
  },
};

// A sandboxed srcdoc deliberately has an opaque origin. Never grant ad
// scripts allow-same-origin: they must not see the signed-in user's data.
const AD_LOAD_TIMEOUT = 18000;

export function buildAdSrcDoc(unit, token) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8">
<style>
:root { color-scheme: light dark; background: transparent !important; }
html,body { margin:0; padding:0; background:transparent !important; overflow:hidden;
  display:flex; align-items:center; justify-content:center; width:100%; height:100%; }
iframe { color-scheme: light dark; background:transparent; border:0; }
</style></head>
<body>
<script>
  const slotToken = ${JSON.stringify(token)};
  function report(type) {
    parent.postMessage({type, token: slotToken}, '*');
  }
  // The srcdoc's own load event is not an ad. Wait for provider content.
  function contentLoaded(el, outerLoaded = false) {
    if (!el || !el.tagName) return;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    if (el.tagName === 'IFRAME') {
      const src = el.getAttribute('src');
      // Sync provider tags sometimes create an about:blank child and write
      // HTML into it; accept actual rendered content, not an empty iframe.
      let childContent = false;
      try {
        const body = el.contentDocument?.body;
        childContent = Boolean(body && (body.innerText.trim() ||
          body.querySelector('img,video,canvas,svg,iframe,a[href]')));
      } catch { /* cross-origin creative: its load event is the signal */ }
      if ((src && !/^about:blank(?:#.*)?$/i.test(src)) || el.getAttribute('srcdoc') || childContent) {
        report('dt-ad-ready');
      }
    } else if (el.tagName === 'IMG' && el.naturalWidth > 1 && el.naturalHeight > 1) {
      report('dt-ad-ready');
    }
  }
  const watched = new WeakSet();
  function watchContent() {
    for (const el of document.querySelectorAll('iframe,img')) {
      if (watched.has(el)) continue;
      watched.add(el);
      el.addEventListener('load', () => contentLoaded(el));
      if (el.tagName === 'IMG' && el.complete) contentLoaded(el);
    }
  }
  document.addEventListener('load', event => contentLoaded(event.target), true);
  // Catch provider-created frames that loaded synchronously before the
  // MutationObserver could install an individual listener.
  window.addEventListener('load', () => {
    for (const el of document.querySelectorAll('iframe,img')) contentLoaded(el, true);
  });
  new MutationObserver(watchContent).observe(document.body, {childList:true,subtree:true});
  addEventListener('error', function(event) {
    if (event.target && event.target.id === 'dt-provider') report('dt-ad-failed');
    // Other script errors may be recoverable while a creative is still loading.
  }, true);
  window.atOptions = {
    key: '${unit.key}', format: 'iframe',
    height: ${unit.height}, width: ${unit.width}, params: {}
  };
</script>
<script id="dt-provider" data-cfasync="false" src="${unit.src}"></script>
</body></html>`;
}

export function AdsterraUnit({
  unitKey, className = '', label = 'Sponsored', immediate = false,
  placement = 'banner', onLoad, closeable = false, onClose, onUnavailable,
}) {
  const { adEligibility } = useAuth();
  const isAllowed = placement === 'preroll'
    ? adEligibility?.canShowPreRoll
    : placement === 'native-player'
      ? adEligibility?.canShowNativeBelowPlayer && adEligibility?.canShowBannerUnits
      : adEligibility?.canShowBannerUnits;
  const unit = ADSTERRA_UNITS[unitKey];
  const containerRef = useRef(null);
  const frameRef = useRef(null);
  const token = useId();
  const [scale, setScale] = useState(1);
  const [visible, setVisible] = useState(immediate);
  const [status, setStatus] = useState('pending');
  const [closed, setClosed] = useState(false);
  // Re-arm a previously failed or dismissed slot when an Ad-Free period
  // expires. While entitled, no iframe or provider code is mounted.
  useEffect(() => {
    if (!isAllowed) {
      setStatus('pending');
      setClosed(false);
      setVisible(immediate);
    }
  }, [isAllowed, immediate]);
  const onLoadRef = useRef(onLoad);
  const onUnavailableRef = useRef(onUnavailable);
  onLoadRef.current = onLoad;
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    if (!isAllowed || !unit || !containerRef.current) return;
    const measure = () => {
      const width = containerRef.current?.clientWidth;
      if (width > 0) setScale(Math.min(1, width / unit.width));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [isAllowed, unit, closed, status === 'failed']);

  useEffect(() => {
    if (!isAllowed || closed || status === 'failed') return;
    if (immediate || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const el = containerRef.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '250px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, isAllowed, immediate, closed, status]);

  useEffect(() => {
    if (!visible || !isAllowed || !unit || closed) return;
    const frame = frameRef.current;
    if (!frame) return;
    setStatus('pending');
    let settled = false;
    const finish = next => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      setStatus(next);
      if (next === 'ready') onLoadRef.current?.();
      else onUnavailableRef.current?.();
    };
    const isolatedUrl = getIsolatedAdFrameUrl(unitKey, token);
    const receive = event => {
      if (event.origin !== (isolatedUrl ? AD_FRAME_ORIGIN : 'null') || event.source !== frame.contentWindow || event.data?.token !== token) return;
      if (event.data.type === 'dt-ad-ready') finish('ready');
      if (event.data.type === 'dt-ad-failed') finish('failed');
    };
    window.addEventListener('message', receive);
    const timer = setTimeout(() => finish('failed'), AD_LOAD_TIMEOUT);
    // Install the listener before executing the provider script.
    mountAdFrame(frame, isolatedUrl, buildAdSrcDoc(unit, token));
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [visible, isAllowed, unit, unitKey, token, closed]);

  if (!unit || !isAllowed || closed || status === 'failed') return null;
  const ready = status === 'ready';
  return (
    <div ref={containerRef}
      className={`relative flex w-full flex-col items-center justify-center ${className}`}
      data-ad-state={status}
      aria-label="Advertisement placement" 
    >
      {(ready || closeable) && <div className="mb-1.5 flex w-full items-center justify-center gap-3" style={{ maxWidth: unit.width }}>
        {label && <span className="text-[10px] font-semibold uppercase tracking-widest text-[#6E7FA3]">{label}</span>}
        {closeable && <button type="button" onClick={() => { setClosed(true); onClose?.(); }}
          aria-label="Close advertisement"
          className="ml-auto min-h-[44px] rounded-md border border-slate-500/40 px-3 text-xs font-semibold text-slate-500 hover:underline">
          Close ×
        </button>}
      </div>}
      <div className="flex items-center justify-center overflow-hidden"
        style={{ width: '100%', maxWidth: unit.width, height: unit.height * scale, background: 'transparent' }}>
        {visible && <iframe ref={frameRef}
          title={`Advertisement ${unit.width}x${unit.height}`}
          width={unit.width} height={unit.height} scrolling="no"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          style={{ transform: `scale(${scale})`, width: unit.width, height: unit.height,
            maxWidth: 'none', colorScheme: 'light dark', background: 'transparent' }}
          className="block shrink-0 border-0"
        />}
      </div>
    </div>
  );
}

/**
 * Automatically selects the best Adsterra banner size for the active viewport:
 * - Desktop (>= 1024px): 728x90 Leaderboard
 * - Tablet (640px - 1023px): 468x60 Banner
 * - Mobile (< 640px): 320x50 Mobile Banner
 */
export function ResponsiveAdBanner({ className = '', closeable = false, placement = 'banner' }) {
  const { adEligibility } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [unitKey, setUnitKey] = useState(() => {
    if (typeof window === 'undefined') return 'leaderboard728x90';
    if (window.innerWidth >= 1024) return 'leaderboard728x90';
    if (window.innerWidth >= 640) return 'banner468x60';
    return 'mobile320x50';
  });

  useEffect(() => {
    function handleResize() {
      const w = window.innerWidth;
      const next = w >= 1024 ? 'leaderboard728x90' : w >= 640 ? 'banner468x60' : 'mobile320x50';
      setUnitKey((prev) => (prev === next ? prev : next));
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (dismissed || !adEligibility?.canShowBannerUnits) return null;

  return (
    <AdsterraUnit key={unitKey} unitKey={unitKey} closeable={closeable} onClose={() => setDismissed(true)}
      placement={placement} className={`my-6 ${className}`} />
  );
}

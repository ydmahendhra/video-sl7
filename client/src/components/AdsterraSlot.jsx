import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AD_FRAME_ORIGIN, getIsolatedAdFrameUrl, mountAdFrame } from '../utils/adFrame';

const NATIVE_KEY = 'b8a84ae1763452a0441d7e38712c4297';
const NATIVE_TAG = `<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/${NATIVE_KEY}"></script><div id="container-${NATIVE_KEY}"></div>`;

// The provider tag lives in its own isolated document, so every placement
// has a unique frame and the provider's fixed container ID never collides.
function buildNativeSrcDoc(token) {
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>:root{color-scheme:light dark}html,body{margin:0;overflow:hidden;background:transparent!important}img{max-width:100%}iframe{border:0}</style>
    <body><script>
      const token = ${JSON.stringify(token)};
      const loaded = new WeakSet();
      const report = (type, height) => parent.postMessage({type,token,height}, '*');
      let lastHeight = 0;
      function inspect(){
        const root = document.getElementById('container-${NATIVE_KEY}');
        if (!root) return;
        const media = [...root.querySelectorAll('img,iframe')].filter(el => {
          const box = el.getBoundingClientRect();
          if (box.width < 2 || box.height < 2) return false;
          if (el.tagName === 'IMG') return el.complete && el.naturalWidth > 1 && el.naturalHeight > 1;
          try {
            const body = el.contentDocument?.body;
            if (body) return Boolean(body.innerText.trim() || body.querySelector('img,video,canvas,svg,iframe,a[href]'));
          } catch {}
          const src = el.getAttribute('src');
          return loaded.has(el) && Boolean(src && !/^about:blank(?:#.*)?$/i.test(src));
        });
        if (!media.length) return;
        const height = Math.ceil(Math.max(root.getBoundingClientRect().bottom,
          ...media.map(el => el.getBoundingClientRect().bottom)));
        if (height !== lastHeight) { lastHeight = height; report('dt-native-size', height); }
      }
      document.addEventListener('load', event => {
        if (event.target?.tagName === 'IFRAME') loaded.add(event.target);
        inspect();
      }, true);
      document.addEventListener('error', event => {
        if (event.target?.tagName === 'SCRIPT') report('dt-native-failed');
      }, true);
      new MutationObserver(inspect).observe(document.body,{childList:true,subtree:true,attributes:true});
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(inspect).observe(document.body);
      const timer = setInterval(inspect, 500);
      setTimeout(() => clearInterval(timer), 20000);
    </script>${NATIVE_TAG}</body>`;
}

export function NativeBanner({
  className = '', label = 'Sponsored', immediate = false, placement = 'banner',
  closeable = false, onClose, onLoad, onUnavailable,
}) {
  const { adEligibility } = useAuth();
  const allowed = Boolean(adEligibility?.canShowBannerUnits && (
    placement === 'preroll' ? adEligibility.canShowPreRoll :
    placement === 'native-player' ? adEligibility.canShowNativeBelowPlayer : true
  ));
  const container = useRef(null);
  const frame = useRef(null);
  const token = useId();
  const [visible, setVisible] = useState(immediate);
  const [height, setHeight] = useState(0);
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState(false);
  const callbacks = useRef({});
  callbacks.current = { onLoad, onUnavailable };

  useEffect(() => {
    if (!allowed) {
      setVisible(immediate);
      setHeight(0);
      setFailed(false);
      setClosed(false);
    }
  }, [allowed, immediate]);

  useEffect(() => {
    if (!allowed || visible || failed || closed) return;
    if (immediate || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const el = container.current;
    if (!el) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '100px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [allowed, visible, failed, closed, immediate]);

  useEffect(() => {
    if (!allowed || !visible || closed || failed || !frame.current) return;
    const el = frame.current;
    const isolatedUrl = getIsolatedAdFrameUrl('native', token);
    let ready = false;
    let done = false;
    const fail = () => {
      if (done || ready) return;
      done = true;
      clearTimeout(timer);
      setFailed(true);
      callbacks.current.onUnavailable?.();
    };
    const receive = event => {
      if (event.source !== el.contentWindow ||
          event.origin !== (isolatedUrl ? AD_FRAME_ORIGIN : 'null') ||
          event.data?.token !== token) return;
      if (event.data.type === 'dt-native-failed') { fail(); return; }
      if (event.data.type !== 'dt-native-size') return;
      const h = event.data.height;
      if (!Number.isFinite(h) || h < 2) return;
      setHeight(Math.min(1200, Math.ceil(h)));
      if (!ready) {
        ready = true;
        clearTimeout(timer);
        callbacks.current.onLoad?.();
      }
    };
    const timer = setTimeout(fail, 18000);
    window.addEventListener('message', receive);
    mountAdFrame(el, isolatedUrl, buildNativeSrcDoc(token));
    return () => {
      done = true;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [allowed, visible, closed, failed, token]);

  if (!allowed || failed || closed) return null;
  return <div ref={container} className={`relative flex w-full min-w-0 flex-col items-center justify-center ${className}`}
      data-ad-state={height > 0 ? 'ready' : 'pending'} aria-label="Sponsored recommendations">
    {(height > 0 || closeable) && <div className="mb-1.5 flex w-full items-center justify-center gap-3">
      {label && <span className="text-[10px] font-semibold uppercase tracking-widest text-[#6E7FA3]">{label}</span>}
      {closeable && <button type="button" aria-label="Close advertisement" onClick={() => { setClosed(true); onClose?.(); }}
        className="ml-auto min-h-[44px] rounded-md border border-slate-500/40 px-3 text-xs font-semibold">Close ×</button>}
    </div>}
    <div className="w-full min-w-0 overflow-hidden" style={{minHeight: height || 120}}>
      {visible && <iframe ref={frame} title="Native sponsored recommendations"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        className="block w-full border-0" style={{height: height || 120, background:'transparent', colorScheme:'light dark'}} />}
    </div>
  </div>;
}

// Compatibility names preserve all existing page locations. No legacy
// unitKey, fixed-size banner tag, or display-ad fallback is used.
export function AdsterraUnit({ unitKey: _legacyUnit, ...props }) {
  return <NativeBanner {...props} />;
}
export function ResponsiveAdBanner({ className = '', ...props }) {
  return <NativeBanner {...props} className={`my-6 ${className}`} />;
}

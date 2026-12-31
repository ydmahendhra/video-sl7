import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getNativeAdFrame, mountNativeAdFrame, nativePlacementGroup, resolveNativeUnit } from '../utils/adFrame';

function createFrameToken() {
  return globalThis.crypto?.randomUUID?.() ?? `native-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function NativeBanner(props) {
  const { pathname } = useLocation();
  const group = nativePlacementGroup(pathname, props.placement);
  const unit = resolveNativeUnit(group, import.meta.env.VITE_NATIVE_AD_UNITS || '');
  // A genuine client-side navigation gets a fresh slot. No timer-driven ad
  // refresh, simulated view, repeated request, or impression counter.
  return <NativeBannerSlot key={`${pathname}:${unit}:${group}`} unit={unit} group={group} {...props} />;
}

function NativeBannerSlot({
  unit, group, className = '', label = 'Sponsored', immediate = false, placement = 'banner',
  closeable = false, onClose, onLoad, onUnavailable,
}) {
  const { adEligibility } = useAuth();
  const allowed = Boolean(adEligibility?.canShowBannerUnits && (
    placement === 'preroll' ? adEligibility.canShowPreRoll :
    placement === 'native-player' ? adEligibility.canShowNativeBelowPlayer : true
  ));
  const container = useRef(null);
  const frame = useRef(null);
  const [token] = useState(createFrameToken);
  const [visible, setVisible] = useState(false);
  const [height, setHeight] = useState(0);
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState(false);
  const callbacks = useRef({});
  callbacks.current = { onLoad, onUnavailable };

  useEffect(() => {
    if (!allowed) {
      setVisible(false);
      setHeight(0);
      setFailed(false);
      setClosed(false);
    }
  }, [allowed]);

  useEffect(() => {
    if (!allowed || visible || failed || closed) return;
    const el = container.current;
    if (!el) return;
    let intersects = false;
    const activate = () => {
      if (document.visibilityState !== 'visible') return;
      if (intersects) setVisible(true);
    };
    // An immediate pre-roll still has to be in an actual user-visible tab.
    // Request other banner slots only as they approach the viewport.
    if (typeof IntersectionObserver === 'undefined') {
      const update = () => {
        const rect = el.getBoundingClientRect();
        intersects = rect.bottom > 0 && rect.top < window.innerHeight && rect.width > 0 && rect.height > 0;
        activate();
      };
      update();
      window.addEventListener('scroll', update, {passive:true});
      window.addEventListener('resize', update);
      document.addEventListener('visibilitychange', update);
      return () => {
        window.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
        document.removeEventListener('visibilitychange', update);
      };
    }
    const observer = new IntersectionObserver(entries => {
      intersects = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= (immediate ? 0.01 : 0.2));
      activate();
    }, {rootMargin: '0px', threshold: immediate ? 0.01 : 0.2});
    observer.observe(el);
    document.addEventListener('visibilitychange', activate);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', activate);
    };
  }, [allowed, visible, failed, closed, immediate]);

  useEffect(() => {
    if (!allowed || !visible || closed || failed || !frame.current) return;
    const el = frame.current;
    const config = getNativeAdFrame(unit, token);
    if (!config) {
      setFailed(true);
      callbacks.current.onUnavailable?.();
      return;
    }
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
      if (done || event.source !== el.contentWindow ||
          event.origin !== config.expectedOrigin || event.data?.token !== token) return;
      if (event.data.type === 'dt-native-failed') { fail(); return; }
      if (event.data.type !== 'dt-native-size') return;
      const h = event.data.height;
      if (!Number.isFinite(h) || h < 2) return;
      setHeight(Math.min(2400, Math.ceil(h)));
      if (!ready) {
        ready = true;
        clearTimeout(timer);
        callbacks.current.onLoad?.();
      }
    };
    const timer = setTimeout(fail, 32000);
    window.addEventListener('message', receive);
    mountNativeAdFrame(el, config);
    return () => {
      done = true;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [allowed, visible, closed, failed, token, unit]);

  if (!allowed || failed || closed) return null;
  return <div ref={container} className={`relative flex w-full min-w-0 flex-col items-center justify-center ${className}`}
      data-ad-placement={group} data-ad-state={height > 0 ? 'ready' : 'pending'} aria-label="Sponsored recommendations">
    {(height > 0 || closeable) && <div className="mb-1.5 flex w-full items-center justify-center gap-3">
      {label && <span className="text-[10px] font-semibold uppercase tracking-widest text-[#6E7FA3]">{label}</span>}
      {closeable && <button type="button" aria-label="Close advertisement" onClick={() => { setClosed(true); onClose?.(); }}
        className="ml-auto min-h-[44px] rounded-md border border-slate-500/40 px-3 text-xs font-semibold">Close ×</button>}
    </div>}
    {/* Reserve native creative space before loading, rather than clipping a
        multi-card advertisement inside the old 120px preview viewport. */}
    <div className={`w-full min-w-0 overflow-hidden ${height ? '' : 'h-[380px] sm:h-[280px]'}`}
         style={height ? {height} : undefined}>
      {visible && <iframe ref={frame} title="Native sponsored recommendations"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        className="block h-full w-full border-0" style={{background:'transparent', colorScheme:'light dark'}} />}
    </div>
  </div>;
}

export function AdsterraUnit({ unitKey: _legacyUnit, ...props }) {
  return <NativeBanner {...props} />;
}
export function ResponsiveAdBanner({ className = '', ...props }) {
  return <NativeBanner {...props} className={`my-6 ${className}`} />;
}

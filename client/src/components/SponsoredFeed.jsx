import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isPublicAdRoute, installPageAds, requiresCleanPage } from '../utils/adManager';
import { ResponsiveAdBanner } from './AdsterraSlot';
import { AD_FRAME_ORIGIN, getIsolatedAdFrameUrl, mountAdFrame } from '../utils/adFrame';

const nativeKey = 'b8a84ae1763452a0441d7e38712c4297';
const native = `<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/${nativeKey}"></script>
<div id="container-${nativeKey}"></div>`;
function AdFrame({ title, tags }) {
  const frame = useRef(null);
  const token = useId();
  const [height, setHeight] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const isolatedUrl = getIsolatedAdFrameUrl('native', token);
    let ready = false;
    const timer = setTimeout(() => {
      if (!ready) setFailed(true);
    }, 18000);
    const resize = event => {
      if (event.source !== el.contentWindow || event.origin !== (isolatedUrl ? AD_FRAME_ORIGIN : 'null') || (isolatedUrl && event.data?.token !== token)) return;
      if (event.data?.type === 'dt-native-failed') {
        clearTimeout(timer);
        setFailed(true);
        return;
      }
      if (event.data?.type !== 'dt-native-size') return;
      const h = event.data.height;
      if (Number.isFinite(h) && h > 1) {
        ready = true;
        clearTimeout(timer);
        setHeight(Math.min(900, Math.ceil(h)));
      }
    };
    window.addEventListener('message', resize);
    // Native scripts requiring first-party cookies cannot run in this
    // opaque sandbox. Collapse their slot instead of weakening isolation.
    const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>:root{color-scheme:light dark}html,body{background:transparent!important}
      body{margin:0;overflow:hidden}img{max-width:100%}</style>
      <body><script>
        const loadedFrames = new WeakSet();
        function measure(){
          const container = document.getElementById('container-${nativeKey}');
          if (!container) return;
          const media = [...container.querySelectorAll('img,iframe')].filter(el => {
            const box = el.getBoundingClientRect();
            return box.width > 2 && box.height > 2 && (el.tagName === 'IMG'
              ? el.complete && el.naturalWidth > 1 && el.naturalHeight > 1
              : loadedFrames.has(el));
          });
          if (!media.length) return;
          const height = Math.max(container.getBoundingClientRect().bottom,
            ...media.map(el => el.getBoundingClientRect().bottom));
          parent.postMessage({type:'dt-native-size', height}, '*');
        }
        function contentLoaded(el) {
          if (el?.tagName === 'IFRAME' && (el.getAttribute('srcdoc') ||
            (el.getAttribute('src') && !el.getAttribute('src').startsWith('about:blank')))) loadedFrames.add(el);
          measure();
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
        new MutationObserver(watchContent).observe(document.body,{childList:true,subtree:true});
        addEventListener('error', event => {
          if (event.target?.tagName === 'SCRIPT' ||
            (/cookie|sandbox|securityerror|script error/i.test(String(event.error || event.message)))) {
            parent.postMessage({type:'dt-native-failed'}, '*');
          }
        }, true);
        new ResizeObserver(measure).observe(document.body);
        new MutationObserver(measure).observe(document.body,{childList:true,subtree:true,attributes:true});
      </script>${tags}</body>`;
    mountAdFrame(el, isolatedUrl, html);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', resize);
    };
  }, [tags, token]);
  if (failed) return <ResponsiveAdBanner className="my-4" />;
  return <div className="w-full min-w-0 text-center" aria-label="Sponsored recommendations">
    {height > 0 && <span className="text-[10px] uppercase tracking-widest text-[#8595b0]">Sponsored</span>}
    <iframe ref={frame} title={title} className="block w-full border-0"
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      style={{ height: height || 120, colorScheme: 'light dark', background: 'transparent' }} />
  </div>;
}

// The provider's global formats run only on public browsing routes.
 // A clean document is required before rendering login, wallet or other
 // protected screens because removing script tags does not remove listeners.
export function PageAdBoundary({ children }) {
  const { pathname } = useLocation();
  const { adEligibility: ads, adConfig } = useAuth();
  const enabled = Boolean(adConfig && isPublicAdRoute(pathname) && ads.canShowGeneralAds);
  const social = enabled && ads.canShowSocialBar;
  const popunder = enabled && ads.canShowPopunder;
  const reset = requiresCleanPage(social, popunder);
  useEffect(() => {
    if (reset) {
      window.location.reload();
      return;
    }
    // Retry a failed network load on focus or a subsequent navigation;
    // installed scripts are never injected twice into one document.
    const install = () => installPageAds(social, popunder);
    install();
    window.addEventListener('focus', install);
    return () => window.removeEventListener('focus', install);
  }, [pathname, social, popunder, adConfig, reset]);
  return reset ? null : children;
}

export default function SponsoredFeed() {
  const { pathname } = useLocation();
  const { adEligibility: ads, adConfig } = useAuth();
  if (!adConfig || !isPublicAdRoute(pathname) || !ads.canShowGeneralAds) return null;
  const show = pathname.startsWith('/watch/') ? ads.canShowNativeBelowPlayer : ads.canShowBannerUnits;
  return show ? <AdFrame title="Sponsored recommendations" tags={native} /> : null;
}


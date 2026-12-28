import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isPublicAdRoute, installPageAds, requiresCleanPage } from '../utils/adManager';

const nativeKey = '56702c2024f3fe46113ca17d956a9f8f';
const native = `<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/${nativeKey}"></script>
<div id="container-${nativeKey}"></div>`;
function AdFrame({ title, tags }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = frame.current;
    const resize = event => {
      if (event.source !== el.contentWindow || event.data?.type !== 'dt-ad-size') return;
      const h = event.data.height;
      if (Number.isFinite(h)) setHeight(Math.min(900, Math.max(0, Math.ceil(h))));
    };
    window.addEventListener('message', resize);
    // Opaque origin isolates ad scripts from login cookies and the app DOM.
    const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{margin:0;overflow-x:hidden}img{max-width:100%}</style>
      <body><script>
        function measure(){
          let height = document.body.offsetHeight;
          for (const el of document.body.children) {
            const box = el.getBoundingClientRect();
            if (box.width && box.height) height = Math.max(height,
              getComputedStyle(el).position === 'fixed' ? box.height : box.bottom);
          }
          parent.postMessage({type:'dt-ad-size', height}, '*');
        }
        new ResizeObserver(measure).observe(document.body);
        new MutationObserver(measure).observe(document.body,{childList:true,subtree:true,attributes:true});
        addEventListener('load',measure);
      </script>${tags}</body>`;
    if (el.srcdoc !== html) el.srcdoc = html;
    return () => window.removeEventListener('message', resize);
  }, [tags]);
  return <div className="w-full min-w-0 text-center">
    {height > 0 && <span className="text-[10px] uppercase tracking-widest text-[#8595b0]">Sponsored</span>}
    <iframe ref={frame} title={title} className="block w-full border-0"
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      style={{ height: height || 1, visibility: height ? 'visible' : 'hidden' }} />
  </div>;
}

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
    installPageAds(social, popunder, adConfig?.popunderIntervalHours);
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

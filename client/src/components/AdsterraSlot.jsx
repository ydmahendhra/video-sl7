import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';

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

function buildAdSrcDoc(unit) {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
      }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '${unit.key}',
        'format' : 'iframe',
        'height' : ${unit.height},
        'width' : ${unit.width},
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="${unit.src}"></script>
  </body>
</html>`;
}

export function AdsterraUnit({
  unitKey,
  className = '',
  label = 'Sponsored',
  immediate = false,
  placement = 'banner',
  onLoad,
}) {
  const { adEligibility } = useAuth();
  const isAllowed =
    placement === 'preroll'
      ? adEligibility?.canShowPreRoll
      : placement === 'native-player'
        ? adEligibility?.canShowNativeBelowPlayer
        : adEligibility?.canShowBannerUnits;

  const unit = ADSTERRA_UNITS[unitKey];
  const containerRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [visible, setVisible] = useState(immediate);

  useEffect(() => {
    if (!isAllowed || !unit || !containerRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width > 0) setScale(Math.min(1, width / unit.width));
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [isAllowed, unit]);

  useEffect(() => {
    if (!isAllowed) return undefined;
    if (immediate) {
      setVisible(true);
      return undefined;
    }
    const el = containerRef.current;
    if (!el || visible) return undefined;

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, isAllowed, immediate]);

  const srcDoc = useMemo(() => (unit && visible && isAllowed ? buildAdSrcDoc(unit) : ''), [unit, visible, isAllowed]);

  if (!unit || !isAllowed) return null;

  return (
    <div
      ref={containerRef}
      className={`flex w-full flex-col items-center justify-center ${className}`}
    >
      {label && (
        <span className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#6E7FA3]">
          {label}
        </span>
      )}
      <div
        className="flex items-center justify-center overflow-hidden rounded-xl ring-1 ring-[#1C2640]/80 bg-[#0B0E17]/80 shadow-cardBlue"
        style={{ width: '100%', maxWidth: unit.width, height: unit.height * scale }}
      >
        {visible ? (
          <iframe
            title={`Advertisement ${unit.width}x${unit.height}`}
            srcDoc={srcDoc}
            width={unit.width}
            height={unit.height}
            scrolling="no"
            loading={immediate ? 'eager' : 'lazy'}
            onLoad={() => onLoad?.()}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            style={{ transform: `scale(${scale})`, width: unit.width, height: unit.height, maxWidth: 'none' }}
            className="block shrink-0 border-0 bg-transparent"
          />
        ) : (
          <div
            className="h-full w-full bg-[#0B0E17]"
            aria-hidden="true"
          />
        )}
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
export function ResponsiveAdBanner({ className = '' }) {
  const { adEligibility } = useAuth();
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

  if (!adEligibility?.canShowBannerUnits) return null;

  return (
    <div className={`my-6 flex w-full justify-center overflow-hidden ${className}`}>
      <AdsterraUnit key={unitKey} unitKey={unitKey} />
    </div>
  );
}

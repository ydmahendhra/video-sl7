import { DEFAULT_BRAND_NAME, DEFAULT_LOGO_URL } from '../config/branding';
import { useAuth } from '../context/AuthContext';

/**
 * Compact branding badge aligned neatly into the bottom-right player control
 * area below the video timeline/progress bar. Blocks all click/touch events
 * so tapping the logo never triggers external redirects.
 */
export default function PlayerBrandOverlay({
  logoUrl,
  brandName = DEFAULT_BRAND_NAME,
  className = '',
}) {
  const { brandLogo } = useAuth();
  const resolvedLogo = logoUrl || brandLogo || DEFAULT_LOGO_URL;

  function blockEvent(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <div
      role="presentation"
      onClick={blockEvent}
      onMouseDown={blockEvent}
      onPointerDown={blockEvent}
      onTouchStart={blockEvent}
      onTouchEnd={blockEvent}
      className={`pointer-events-auto absolute bottom-0 right-0 z-[1000] flex h-[33px] min-w-[84px] cursor-default select-none items-center justify-center rounded-tl-lg border-l border-t border-white/[0.08] bg-gradient-to-t from-[#0D0E12] to-[#15171D] px-1.5 shadow-sm sm:h-[32px] sm:min-w-[144px] sm:px-3 ${className}`}
    >
      <img
        src={resolvedLogo}
        alt={brandName}
        draggable={false}
        onError={(e) => {
          if (!e.currentTarget.src.endsWith('/logo.png')) {
            e.currentTarget.src = '/logo.png';
          }
        }}
        className="pointer-events-none h-2.5 w-auto object-contain opacity-95 mix-blend-screen sm:h-3.5"
      />
    </div>
  );
}

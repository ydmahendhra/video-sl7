import { Maximize, Minimize } from 'lucide-react';
import { DEFAULT_BRAND_NAME, DEFAULT_LOGO_URL } from '../config/branding';
import { useAuth } from '../context/AuthContext';

/**
 * Reusable top-right website branding pill (custom Donghua Tamil logo) +
 * interactive Theater Fullscreen toggle. Positioned cleanly away from bottom
 * playback controls and third-party provider logos.
 */
export default function PlayerBrandOverlay({
  logoUrl,
  brandName = DEFAULT_BRAND_NAME,
  isFullscreen = false,
  onToggleFullscreen,
  className = '',
}) {
  const { brandLogo } = useAuth();
  const resolvedLogo = logoUrl || brandLogo || DEFAULT_LOGO_URL;

  return (
    <div
      className={`pointer-events-none absolute right-2 top-2 z-20 flex select-none items-center gap-1.5 sm:right-4 sm:top-3.5 sm:gap-2 ${className}`}
    >
      {/* Sleek Pill Badge with Custom Donghua Tamil Logo */}
      <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#050507]/85 px-2.5 py-1 shadow-[0_4px_20px_rgba(0,0,0,0.75)] backdrop-blur-md sm:gap-2 sm:px-3.5 sm:py-1.5">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5B942] shadow-[0_0_8px_#F5B942] sm:h-2 sm:w-2" />
        <img
          src={resolvedLogo}
          alt={brandName}
          onError={(e) => {
            if (!e.currentTarget.src.endsWith('/logo.png')) {
              e.currentTarget.src = '/logo.png';
            }
          }}
          className="h-3.5 w-auto object-contain opacity-95 sm:h-4 md:h-5"
        />
      </div>

      {/* Interactive Theater Fullscreen Button */}
      {typeof onToggleFullscreen === 'function' && (
        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen' : 'Theater Fullscreen'}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Theater Fullscreen'}
          className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-[#050507]/85 text-[#F5B942] shadow-[0_4px_20px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-[#F5B942] hover:bg-[#0E1016] sm:h-8 sm:w-8"
        >
          {isFullscreen ? (
            <Minimize className="h-3 w-3 sm:h-4 sm:w-4" />
          ) : (
            <Maximize className="h-3 w-3 sm:h-4 sm:w-4" />
          )}
        </button>
      )}
    </div>
  );
}

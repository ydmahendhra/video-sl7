import { Maximize, Minimize } from 'lucide-react';
import { DEFAULT_BRAND_NAME } from '../config/branding';

/**
 * Reusable top-right website branding pill + optional theater fullscreen button.
 * Sits cleanly in the top-right corner of the video canvas without blocking
 * bottom controls or provider attribution (e.g. Rumble/YouTube logos).
 */
export default function PlayerBrandOverlay({
  brandName = DEFAULT_BRAND_NAME,
  isFullscreen = false,
  onToggleFullscreen,
  className = '',
}) {
  return (
    <div
      className={`pointer-events-none absolute right-2 top-2 z-20 flex select-none items-center gap-1.5 sm:right-4 sm:top-3.5 sm:gap-2 ${className}`}
    >
      {/* Sleek Pill Badge: [ • DONGHUA TAMIL ] */}
      <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#050507]/85 px-2.5 py-1 shadow-[0_4px_20px_rgba(0,0,0,0.75)] backdrop-blur-md sm:gap-2 sm:px-3.5 sm:py-1.5">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5B942] shadow-[0_0_8px_#F5B942] sm:h-2 sm:w-2" />
        <span className="font-display text-[10px] font-bold uppercase tracking-wider text-white sm:text-xs">
          {brandName}
        </span>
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

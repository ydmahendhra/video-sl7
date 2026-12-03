import { DEFAULT_BRAND_NAME, DEFAULT_LOGO_URL } from '../config/branding';
import { useAuth } from '../context/AuthContext';

const POSITION_CLASSES = {
  'top-right': 'top-2 right-2 sm:top-3.5 sm:right-3.5',
  'top-left': 'top-2 left-2 sm:top-3.5 sm:left-3.5',
};

/**
 * Reusable non-intrusive website branding overlay for all video providers
 * (Rumble, YouTube, Direct). Positioned cleanly away from player controls
 * and third-party provider attribution.
 */
export default function PlayerBrandOverlay({
  logoUrl,
  brandName = DEFAULT_BRAND_NAME,
  position = 'top-right',
  compact = false,
  className = '',
}) {
  const { brandLogo } = useAuth();
  const resolvedLogo = logoUrl || brandLogo || DEFAULT_LOGO_URL;
  const posClass = POSITION_CLASSES[position] || POSITION_CLASSES['top-right'];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute z-20 select-none ${posClass} ${className}`}
    >
      <div
        className={`flex items-center gap-1.5 rounded-full border border-white/15 bg-[#050507]/80 shadow-[0_4px_20px_rgba(0,0,0,0.75)] backdrop-blur-md ${
          compact ? 'px-2.5 py-1' : 'px-2.5 py-1 sm:px-3.5 sm:py-1.5'
        }`}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5B942] shadow-[0_0_8px_#F5B942]" />
        <img
          src={resolvedLogo}
          alt={brandName}
          onError={(e) => {
            if (!e.currentTarget.src.endsWith('/logo.png')) {
              e.currentTarget.src = '/logo.png';
            }
          }}
          className="h-3.5 w-auto object-contain opacity-95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] sm:h-4 md:h-5"
        />
      </div>
    </div>
  );
}

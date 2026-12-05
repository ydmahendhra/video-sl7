import { DEFAULT_BRAND_NAME, DEFAULT_LOGO_URL } from '../config/branding';
import { useAuth } from '../context/AuthContext';

/**
 * Website branding badge placed at the bottom-right corner of the video player
 * container matching the requested corner placement.
 */
export default function PlayerBrandOverlay({
  logoUrl,
  brandName = DEFAULT_BRAND_NAME,
  className = '',
}) {
  const { brandLogo } = useAuth();
  const resolvedLogo = logoUrl || brandLogo || DEFAULT_LOGO_URL;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`pointer-events-auto absolute bottom-0 right-0 z-[1000] flex h-[38px] min-w-[156px] cursor-default select-none items-center justify-center rounded-tl-xl border-l border-t border-white/10 bg-[#08090D] px-2.5 shadow-[-4px_-2px_16px_rgba(0,0,0,0.8)] sm:h-[44px] sm:min-w-[192px] sm:px-3.5 ${className}`}
    >
      <img
        src={resolvedLogo}
        alt={brandName}
        onError={(e) => {
          if (!e.currentTarget.src.endsWith('/logo.png')) {
            e.currentTarget.src = '/logo.png';
          }
        }}
        className="h-4 w-auto object-contain mix-blend-screen sm:h-5"
      />
    </div>
  );
}

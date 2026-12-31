import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isPublicAdRoute, installPageAds, requiresCleanPage } from '../utils/adManager';
import { NativeBanner } from './AdsterraSlot';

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
  return show ? <NativeBanner placement={pathname.startsWith('/watch/') ? 'native-player' : 'banner'} /> : null;
}


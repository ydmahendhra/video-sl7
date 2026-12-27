export function computeHasAdFreeAccess(account) {
  if (!account) return false;
  if (account.hasAdFreeAccess) return true;
  const sub = account.adFreeSubscription;
  if (!sub || sub.status !== 'active' || !sub.expiresAt) return false;
  return new Date(sub.expiresAt).getTime() > Date.now();
}

export function computeAdEligibility({ account, authLoading, adConfig }) {
  const subscriptionStatusResolved = !authLoading;
  const hasAdFreeAccess = computeHasAdFreeAccess(account);
  const canShowGeneralAds = subscriptionStatusResolved && !hasAdFreeAccess;
  const bannersDisabled = adConfig?.bannersDisabled !== undefined ? Boolean(adConfig.bannersDisabled) : true;
  const socialBarEnabled = adConfig?.socialBarEnabled !== undefined ? Boolean(adConfig.socialBarEnabled) : false;
  const popunderEnabled = adConfig?.popunderEnabled !== undefined ? Boolean(adConfig.popunderEnabled) : true;
  const nativeBannerBelowPlayer =
    adConfig?.nativeBannerBelowPlayer !== undefined ? Boolean(adConfig.nativeBannerBelowPlayer) : true;

  return {
    subscriptionStatusResolved,
    hasAdFreeAccess,
    canShowGeneralAds,
    canShowPreRoll: canShowGeneralAds,
    canShowBannerUnits: canShowGeneralAds && !bannersDisabled,
    canShowSocialBar: canShowGeneralAds && socialBarEnabled,
    canShowPopunder: canShowGeneralAds && popunderEnabled,
    canShowNativeBelowPlayer: canShowGeneralAds && nativeBannerBelowPlayer,
    canShowRewardShortener: Boolean(account?.id),
  };
}

export function computeHasAdFreeAccess(account) {
  if (!account) return false;
  if (account.hasAdFreeAccess === true) return true;
  const sub = account.adFreeSubscription;
  if (!sub || sub.status !== 'active' || !sub.expiresAt) return false;
  if (sub.planId && !['base_combo', 'plus_combo'].includes(sub.planId)) return false;
  return new Date(sub.expiresAt).getTime() > Date.now();
}

export function computeAdEligibility({ account, authLoading, adConfig }) {
  const subscriptionStatusResolved = !authLoading;
  const hasAdFreeAccess = computeHasAdFreeAccess(account);
  const canShowGeneralAds = subscriptionStatusResolved && !hasAdFreeAccess;
  const popunderEnabled =
    adConfig?.popunderEnabled !== undefined ? Boolean(adConfig.popunderEnabled) : true;
  const nativeBannerBelowPlayer =
    adConfig?.nativeBannerBelowPlayer !== undefined
      ? Boolean(adConfig.nativeBannerBelowPlayer)
      : true;

  return {
    subscriptionStatusResolved,
    hasAdFreeAccess,
    canShowGeneralAds,
    canShowPreRoll: canShowGeneralAds,
    canShowBannerUnits: canShowGeneralAds && !adConfig?.bannersDisabled,
    canShowSocialBar: canShowGeneralAds && adConfig?.socialBarEnabled !== false,
    canShowPopunder: canShowGeneralAds && popunderEnabled,
    canShowNativeBelowPlayer: canShowGeneralAds && nativeBannerBelowPlayer,
    canShowRewardShortener: Boolean(account?.id),
  };
}

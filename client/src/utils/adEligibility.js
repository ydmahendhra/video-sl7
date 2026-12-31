export function computeHasAdFreeAccess(account) {
  if (!account) return false;
  const sub = account.adFreeSubscription;
  // The server stores the actual package ObjectId, not the UI plan key.
  // A stale true flag must never outlive the subscription expiry.
  if (sub) return sub.status === 'active' && Boolean(sub.expiresAt) &&
    new Date(sub.expiresAt).getTime() > Date.now();
  return account.hasAdFreeAccess === true;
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
    // Opt-in Silver Coin rewards are separate from automatic advertising.
    canShowRewardShortener: subscriptionStatusResolved && Boolean(account?.id),
  };
}



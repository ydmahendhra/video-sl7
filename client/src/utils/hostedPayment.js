// Canonical Razorpay Payment Pages; the backend reserves a unique reference
// before redirecting so direct links cannot bypass payment verification.
const HOSTED_PLANS = Object.freeze({
  gold_pack: { page: 'pl_UHuBupX74Aonba', prefix: 'LIVE29P-' },
  base_combo: { page: 'pl_UI6bkpAwt5UtNM', prefix: 'LIVE69P-' },
  // Merchant-provided short link: https://rzp.io/rzp/u1LeRTdf
  plus_combo: { page: 'pl_UIVZ4CHFOVAlCA', prefix: 'LIVE99P-' },
});

export function isHostedPlus(pkg) {
  return Number(pkg?.priceInr) === 99 &&
    Number(pkg?.goldCoins ?? pkg?.coins) === 100 &&
    Number(pkg?.silverCoins) === 220 &&
    pkg?.adFree === true && Number(pkg?.adFreeDays) === 30;
}

export function verifiedHostedCheckoutUrl(planKey, order) {
  const plan = Object.hasOwn(HOSTED_PLANS, planKey) ? HOSTED_PLANS[planKey] : null;
  if (!plan || order?.demo || !order?.page || !order?.orderId || !order?.checkoutUrl ||
      !order.orderId.startsWith(plan.prefix) || !/^[a-f0-9]{48}$/.test(order.orderId.slice(plan.prefix.length))) {
    throw Error('Verified checkout is not available yet.');
  }
  const url = new URL(order.checkoutUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'pages.razorpay.com' ||
      url.pathname !== '/' + plan.page + '/view' ||
      url.searchParams.getAll('order_reference').length !== 1 ||
      url.searchParams.get('order_reference') !== order.orderId ||
      url.username || url.password || url.port || url.hash) throw Error('Invalid checkout destination.');
  return url.href;
}

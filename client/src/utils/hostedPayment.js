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

// The reservation is only a lookup hint for the authenticated server.
// Never interpret redirect parameters, storage, or elapsed time as payment proof.
const returnKey = id => 'donghua:hosted-checkout:' + id;
const validRef = value => /^LIVE(?:29|69|99)P-[a-f0-9]{48}$/.test(value || '');
const validPayment = value => /^pay_[A-Za-z0-9]+$/.test(value || '');
export function rememberHostedCheckout(accountId, order) {
  if (!accountId || !validRef(order?.orderId)) return;
  try { localStorage.setItem(returnKey(accountId), JSON.stringify({ orderId: order.orderId, savedAt: Date.now() })); } catch { /* gateway webhooks remain authoritative */ }
}
export function hostedPaymentReturn(accountId, search = window.location.search) {
  const query = new URLSearchParams(search);
  const paymentId = ['razorpay_payment_id', 'payment_id', 'paymentId'].map(k => query.get(k)).find(validPayment) || '';
  const explicitRef = ['order_reference', 'order_id', 'razorpay_payment_link_reference_id'].map(k => query.get(k)).find(validRef) || '';
  let storedRef = '';
  try {
    const saved = JSON.parse(localStorage.getItem(returnKey(accountId)) || 'null');
    if (validRef(saved?.orderId) && Date.now() - saved.savedAt < 7 * 86400000) storedRef = saved.orderId;
  } catch { /* storage can be disabled */ }
  return { orderId: explicitRef || storedRef, returnPaymentId: paymentId };
}
export function clearHostedCheckout(accountId, orderId) {
  try {
    const saved = JSON.parse(localStorage.getItem(returnKey(accountId)) || 'null');
    if (saved?.orderId === orderId) localStorage.removeItem(returnKey(accountId));
  } catch { /* ignore */ }
}

// Standard Checkout also needs a recoverable, account-scoped order hint if
// the user leaves the checkout before the webhook/verification response.
const regularKey = id => 'donghua:checkout:' + id;
const validRegularRef = value => /^(?:DTRZ-[A-Z0-9]+-[A-F0-9]+|order_[A-Za-z0-9]+)$/.test(value || '');
export function rememberRegularCheckout(accountId, order) {
  if (!accountId || !validRegularRef(order?.orderId)) return;
  try { localStorage.setItem(regularKey(accountId), JSON.stringify({ orderId: order.orderId, savedAt: Date.now() })); } catch {}
}
export function regularPaymentReturn(accountId, search = window.location.search) {
  if (!accountId) return '';
  const query = new URLSearchParams(search);
  const explicit = ['order_id', 'razorpay_order_id', 'razorpay_payment_link_reference_id'].map(k => query.get(k)).find(validRegularRef);
  if (explicit) return explicit;
  try {
    const saved = JSON.parse(localStorage.getItem(regularKey(accountId)) || 'null');
    if (validRegularRef(saved?.orderId) && Date.now() - saved.savedAt < 86400000) return saved.orderId;
  } catch {}
  return '';
}
export function clearRegularCheckout(accountId, orderId) {
  try {
    const saved = JSON.parse(localStorage.getItem(regularKey(accountId)) || 'null');
    if (saved?.orderId === orderId) localStorage.removeItem(regularKey(accountId));
  } catch {}
}

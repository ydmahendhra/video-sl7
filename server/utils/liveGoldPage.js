// Reusable hosted Payment Page. A unique server-side reference, NOT a phone,
// email, redirect query, or a payment screenshot, binds capture to a wallet.
const crypto = require('crypto');
const { getUserModels } = require('../models/userModels');
const { creditUserCoins } = require('./coinService');
const { connectDatabases } = require('../config/db');
const PAGE_ID = 'pl_UHuBupX74Aonba';
const PAGE_URL = 'https://pages.razorpay.com/' + PAGE_ID + '/view';
const PROVIDER = 'razorpay_live_test'; // same existing wallet/payment safeguards
const PREFIX = 'LIVE29P-';
const FIELD = 'order_reference';
const AMOUNT = 2900;
const GOLD = 50;
const isRef = v => typeof v === 'string' && /^LIVE29P-[a-f0-9]{48}$/.test(v);
const isPaymentId = v => typeof v === 'string' && /^pay_[A-Za-z0-9]+$/.test(v);
const isOrderId = v => typeof v === 'string' && /^order_[A-Za-z0-9]+$/.test(v);
const isUser = a => a?.role === 'user' && /^[a-f0-9]{24}$/i.test(String(a.id));
const active = (c, a, env = process.env) => Boolean(c?.enabled && c.access === 'page' &&
  String(env.RAZORPAY_LIVE_PAGE_READY || '').trim().toLowerCase() === 'true' && isUser(a));
function checkoutUrl(ref) {
  if (!isRef(ref)) throw Error('Invalid reference');
  const url = new URL(PAGE_URL);
  url.searchParams.set(FIELD, ref);
  return url.href;
}
function matchesOrder(o) {
  return Boolean(o && isUser({ role: 'user', id: o.userId }) && isRef(o.orderId) &&
    o.gatewayProvider === PROVIDER && o.paymentMethod === PROVIDER &&
    o.transactionRef === o.orderId && o.paymentSessionId === o.orderId &&
    o.amount === 29 && o.currency === 'INR' && o.goldCoins === GOLD &&
    o.silverCoins === 0 && o.adFree === false);
}
// Only use the designated field, never infer user identity from contact details.
function reference(p, order) {
  const values = [p?.notes?.[FIELD], order?.notes?.[FIELD]].filter(v => v !== undefined && v !== null && v !== '');
  return values.length && values.every(v => isRef(v) && v === values[0]) ? values[0] : '';
}
function captureMatches(p, gatewayOrder, purchase, eventPaymentId) {
  // Page identity must be supplied as a provider-owned field in the actual API
  // response, not as an editable note. Missing/ambiguous metadata fails closed.
  const pages = [p?.payment_page_id, gatewayOrder?.payment_page_id].filter(v => v !== undefined && v !== null && v !== '');
  return Boolean(matchesOrder(purchase) && pages.length && pages.every(v => v === PAGE_ID) &&
    reference(p, gatewayOrder) === purchase.orderId && isPaymentId(p?.id) && p.id === eventPaymentId &&
    isOrderId(p.order_id) && gatewayOrder?.id === p.order_id &&
    (!purchase.gatewayOrderId || purchase.gatewayOrderId === gatewayOrder.id) &&
    p.status === 'captured' && p.captured === true && p.amount === AMOUNT &&
    p.currency === 'INR' && p.amount_refunded === 0 &&
    gatewayOrder.status === 'paid' && gatewayOrder.amount === AMOUNT &&
    gatewayOrder.amount_paid === AMOUNT && gatewayOrder.amount_due === 0 && gatewayOrder.currency === 'INR' &&
    Number.isSafeInteger(p.created_at) && p.created_at >= Math.floor(new Date(purchase.createdAt).getTime() / 1000));
}
async function status(req, res, c) {
  res.set('Cache-Control', 'private, no-store');
  if (!active(c, req.account)) return res.json({ eligible: false });
  try {
    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findOne({ userId: String(req.account.id), gatewayProvider: PROVIDER,
      orderId: /^LIVE29P-/ }).sort({ createdAt: -1, _id: -1 }).lean();
    return res.json({ eligible: true, page: true, repeatable: true, status: order?.status || 'available' });
  } catch { return res.status(503).json({ error: 'Unable to check payment.' }); }
}
async function start(req, res, c) {
  res.set('Cache-Control', 'private, no-store');
  if (!active(c, req.account)) return res.status(403).json({ error: 'Verified Payment Page is not enabled. Please do not pay yet.' });
  const ref = PREFIX + crypto.randomBytes(24).toString('hex');
  try {
    const { CoinPurchase } = getUserModels();
    const url = checkoutUrl(ref);
    await CoinPurchase.create({ userId: String(req.account.id), orderId: ref, transactionRef: ref,
      paymentSessionId: ref, packageName: '50 Gold Coins', gatewayProvider: PROVIDER,
      paymentMethod: PROVIDER, amount: 29, currency: 'INR', coins: GOLD, goldCoins: GOLD,
      silverCoins: 0, bonusGold: 2, adFree: false, adFreeDays: 0, status: 'pending',
      expiresAt: new Date(Date.now() + 86400000), checkoutUrl: url });
    return res.json({ checkoutUrl: url, orderId: ref, page: true, status: 'pending', repeatable: true });
  } catch { return res.status(503).json({ error: 'Unable to prepare payment. Please retry.' }); }
}
async function complete(purchase, p) {
  const { CoinPurchase } = getUserModels();
  return CoinPurchase.db.transaction(async session => {
    const updated = await CoinPurchase.findOneAndUpdate({
      _id: purchase._id, userId: purchase.userId, orderId: purchase.orderId,
      transactionRef: purchase.orderId, paymentSessionId: purchase.orderId,
      gatewayProvider: PROVIDER, paymentMethod: PROVIDER, amount: 29, currency: 'INR',
      goldCoins: GOLD, silverCoins: 0, adFree: false, gatewayPaymentId: '',
      gatewayOrderId: { $in: ['', p.order_id] }, status: { $in: ['pending', 'processing', 'expired'] },
      'refunds.paymentId': { $ne: p.id },
    }, { $set: { status: 'completed', gatewayOrderId: p.order_id, gatewayPaymentId: p.id, completedAt: new Date() } },
    { new: true, session });
    if (!updated) return false;
    const result = await creditUserCoins({ session, userId: updated.userId, coinType: 'gold', coins: GOLD,
      type: 'purchase', description: 'Purchased 50 Gold Coins (₹29)', purchaseId: updated._id });
    if (!result?.user) throw Error('Gold credit failed');
    return true;
  });
}
// Called only after the parent verifies raw-byte signature and merchant account.
async function handleVerifiedEvent(event, res, c, gateway) {
  const p = event.payload?.payment?.entity;
  const order = event.payload?.order?.entity;
  const ref = reference(p, order);
  // The original direct-link purchases had no reference. Never guess the owner.
  if (!ref) {
    if ([p?.payment_page_id, order?.payment_page_id].includes(PAGE_ID)) {
      return res.status(409).json({ error: 'Payment Page purchase has no matching website reference.' });
    }
    return res.json({ received: true, ignored: true });
  }
  if (!isPaymentId(p?.id) || !isOrderId(p.order_id) || p.amount !== AMOUNT ||
      p.currency !== 'INR' || p.status !== 'captured' || p.captured !== true) {
    return res.status(409).json({ error: 'Payment capture mismatch.' });
  }
  await connectDatabases();
  const { CoinPurchase } = getUserModels();
  const purchase = await CoinPurchase.findOne({ orderId: ref, gatewayProvider: PROVIDER }).lean();
  if (!matchesOrder(purchase)) return res.status(409).json({ error: 'No matching website order.' });
  if (purchase.status === 'completed') return purchase.gatewayPaymentId === p.id
    ? res.json({ received: true, completed: true }) : res.status(409).json({ error: 'Reference already credited.' });
  const signal = AbortSignal.timeout(2500);
  const [actual, actualOrder] = await Promise.all([
    gateway('payments/' + p.id, c, null, signal),
    gateway('orders/' + p.order_id, c, null, signal),
  ]);
  if (actual?.order_id !== p.order_id || !captureMatches(actual, actualOrder, purchase, p.id)) {
    return res.status(409).json({ error: 'Verified payment page, reference or capture mismatch.' });
  }
  const applied = await complete(purchase, actual);
  if (!applied) {
    const fresh = await CoinPurchase.findById(purchase._id).lean();
    if (fresh?.status !== 'completed' || fresh.gatewayPaymentId !== p.id) {
      return res.status(503).json({ error: 'Coin credit not confirmed; retry delivery.' });
    }
  }
  return res.json({ received: true, completed: true });
}
module.exports = { PAGE_ID, FIELD, active, checkoutUrl, matchesOrder, captureMatches, reference, status, start, handleVerifiedEvent };

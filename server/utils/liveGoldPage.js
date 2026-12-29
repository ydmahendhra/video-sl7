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
  // Standard Payments/Orders APIs may omit payment_page_id. An explicit
  // different page is still rejected. When absent, bind the merchant's
  // captured payment to the high-entropy reference in the immutable local
  // checkout reservation, including its canonical hosted-page URL.
  const pages = [p?.payment_page_id, gatewayOrder?.payment_page_id].filter(v => v !== undefined && v !== null && v !== '');
  return Boolean(matchesOrder(purchase) && purchase.checkoutUrl === checkoutUrl(purchase.orderId) &&
    pages.every(v => v === PAGE_ID) &&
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
// A single merchant-wide, bounded reconciliation scan is shared by all Vercel
// instances. Only a logged-in user with a pending checkout can trigger it.
// No client-supplied payment ID, user ID, amount, or order reference is used.
const RECOVERY_PAGE_SIZE = 20;
const RECOVERY_WINDOW_MS = 7 * 86400000;
const pendingFilter = () => ({
  gatewayProvider: PROVIDER, orderId: /^LIVE29P-/, status: { $in: ['pending', 'processing', 'expired'] },
  gatewayPaymentId: '', createdAt: { $gte: new Date(Date.now() - RECOVERY_WINDOW_MS) },
});
function possibleCapture(p) {
  return Boolean(isPaymentId(p?.id) && isOrderId(p.order_id) && p.status === 'captured' &&
    p.captured === true && p.amount === AMOUNT && p.currency === 'INR' &&
    p.amount_refunded === 0 && Number.isSafeInteger(p.created_at) &&
    (!p.payment_page_id || p.payment_page_id === PAGE_ID));
}
async function recoverCandidate(p, c, gateway, CoinPurchase, signal) {
  if (!possibleCapture(p)) return;
  let ref = reference(p, null), purchase;
  if (p.notes?.[FIELD] && !ref) return;
  if (ref) {
    purchase = await CoinPurchase.findOne({ ...pendingFilter(), orderId: ref }).lean();
    if (!matchesOrder(purchase)) return;
  }
  const o = await gateway('orders/' + p.order_id, c, null, signal);
  if (!ref) {
    ref = reference(p, o);
    if (!ref) return;
    purchase = await CoinPurchase.findOne({ ...pendingFilter(), orderId: ref }).lean();
  }
  if (captureMatches(p, o, purchase, p.id)) {
    try { await complete(purchase, p); }
    catch (err) { if (err?.code !== 11000) throw err; }
  }
}
async function recoverPending(req, res, c, gateway) {
  res.set('Cache-Control', 'private, no-store');
  if (!isUser(req.account) || c?.access !== 'page') return res.status(403).json({ error: 'Payment recovery unavailable.' });
  const { CoinPurchase } = getUserModels();
  const userId = String(req.account.id);
  const own = () => CoinPurchase.findOne({ ...pendingFilter(), userId }).sort({ createdAt: -1 }).lean();
  try {
    if (!await own()) return res.json({ pending: false });
    const state = CoinPurchase.db.collection('livePaymentRecovery');
    const key = 'merchant:' + c.accountId;
    const lease = crypto.randomUUID();
    const now = new Date();
    // MongoDB's unique _id provides a cross-instance lock. A locked upsert
    // races on that key and is safely skipped rather than scanning twice.
    try {
      const lock = await state.updateOne({ _id: key, nextAt: { $lte: now } },
        { $set: { lease, nextAt: new Date(now.getTime() + 30000) } }, { upsert: true });
      if (!lock.matchedCount && !lock.upsertedCount) return res.json({ pending: true });
    } catch (err) {
      if (err?.code === 11000) return res.json({ pending: true });
      throw err;
    }
    let cursor = {};
    try {
      const saved = await state.findOne({ _id: key, lease });
      if (!saved) return res.json({ pending: true });
      const oldest = await CoinPurchase.findOne(pendingFilter()).sort({ createdAt: 1 }).lean();
      if (oldest) {
        const oldestTime = Math.floor(new Date(oldest.createdAt).getTime() / 1000);
        const nowSeconds = Math.floor(Date.now() / 1000);
        const continuing = Number.isSafeInteger(saved.from) && Number.isSafeInteger(saved.to) &&
          Number.isSafeInteger(saved.skip) && saved.skip > 0 && saved.from <= oldestTime &&
          saved.to >= oldestTime && saved.to <= nowSeconds && saved.to > nowSeconds - 600;
        const from = continuing ? saved.from : oldestTime;
        const to = continuing ? saved.to : nowSeconds;
        const skip = continuing ? saved.skip : 0;
        cursor = { from, to, skip };
        const signal = AbortSignal.timeout(8000);
        const listing = await gateway('payments?from=' + from + '&to=' + to + '&count=' + RECOVERY_PAGE_SIZE + '&skip=' + skip, c, null, signal);
        if (!Array.isArray(listing?.items) || listing.items.length > RECOVERY_PAGE_SIZE) throw Error('Unexpected payment list response');
        for (let i = 0; i < listing.items.length; i += 5) {
          await Promise.all(listing.items.slice(i, i + 5).map(p => recoverCandidate(p, c, gateway, CoinPurchase, signal)));
        }
        // Use a fixed time range until all pages have been checked; then begin
        // a fresh pass for recently captured or late-arriving transactions.
        cursor = listing.items.length === RECOVERY_PAGE_SIZE ? { from, to, skip: skip + RECOVERY_PAGE_SIZE } : { from: 0, to: 0, skip: 0 };
      } else cursor = { from: 0, to: 0, skip: 0 };
    } finally {
      await state.updateOne({ _id: key, lease }, { $set: { ...cursor, nextAt: new Date(Date.now() + 10000) }, $unset: { lease: '' } });
    }
    return res.json({ pending: Boolean(await own()) });
  } catch {
    // Never report success if verification was unavailable. The next automatic
    // poll or webhook can retry without creating or charging another payment.
    return res.status(503).json({ error: 'Payment verification is temporarily unavailable. Do not pay again.' });
  }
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
async function settleVerifiedCapture(actual, actualOrder, ref, paymentId, res) {
  await connectDatabases();
  const { CoinPurchase } = getUserModels();
  const purchase = await CoinPurchase.findOne({ orderId: ref, gatewayProvider: PROVIDER }).lean();
  if (!matchesOrder(purchase)) return res.status(409).json({ error: 'No matching website order.' });
  if (!captureMatches(actual, actualOrder, purchase, paymentId)) {
    return res.status(409).json({ error: 'Verified payment, website reference or capture mismatch.' });
  }
  if (purchase.status === 'completed') return purchase.gatewayPaymentId === paymentId
    ? res.json({ received: true, completed: true }) : res.status(409).json({ error: 'Reference already credited.' });
  const applied = await complete(purchase, actual);
  if (!applied) {
    const fresh = await CoinPurchase.findById(purchase._id).lean();
    if (fresh?.status !== 'completed' || fresh.gatewayPaymentId !== paymentId) {
      return res.status(503).json({ error: 'Coin credit not confirmed; retry verification.' });
    }
  }
  return res.json({ received: true, completed: true });
}

// Called by the payments-permission-protected POST route only. The
// admin-supplied payment ID is a lookup key, never evidence of payment.
async function reconcile(req, res, c, gateway) {
  res.set('Cache-Control', 'private, no-store');
  const ref = req.params.orderId, id = req.body?.paymentId;
  if (!isRef(ref) || !isPaymentId(id)) return res.status(400).json({ error: 'Valid website order and Razorpay payment IDs required.' });
  try {
    const actual = await gateway('payments/' + id, c);
    if (actual?.id !== id || !isOrderId(actual.order_id)) return res.status(409).json({ error: 'Payment/order mismatch.' });
    const actualOrder = await gateway('orders/' + actual.order_id, c);
    return await settleVerifiedCapture(actual, actualOrder, ref, id, res);
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'Payment already linked to another purchase.' });
    return res.status(503).json({ error: 'Live payment verification failed. No new payment is needed.' });
  }
}

async function handleVerifiedEvent(event, res, c, gateway) {
  const p = event.payload?.payment?.entity;
  const order = event.payload?.order?.entity;
  const ref = reference(p, order);
  const claimedPages = [p?.payment_page_id, order?.payment_page_id].filter(v => v !== undefined && v !== null && v !== '');
  const relevant = Boolean(ref || claimedPages.includes(PAGE_ID));
  if (!isPaymentId(p?.id) || !isOrderId(p.order_id) || p.amount !== AMOUNT ||
      p.currency !== 'INR' || p.status !== 'captured' || p.captured !== true) {
    return relevant ? res.status(409).json({ error: 'Payment capture mismatch.' })
      : res.json({ received: true, ignored: true });
  }
  if (claimedPages.some(v => v !== PAGE_ID)) {
    return relevant ? res.status(409).json({ error: 'Payment page mismatch.' })
      : res.json({ received: true, ignored: true });
  }
  const signal = AbortSignal.timeout(2500);
  const [actual, actualOrder] = await Promise.all([
    gateway('payments/' + p.id, c, null, signal),
    gateway('orders/' + p.order_id, c, null, signal),
  ]);
  const actualRef = reference(actual, actualOrder);
  // Event notes may be omitted, so recover from the authenticated API;
  // never use a mismatched or conflicting reference.
  const eventNotes = [p?.notes?.[FIELD], order?.notes?.[FIELD]].filter(v => v !== undefined && v !== null && v !== '');
  if (!actualRef || (eventNotes.length && ref !== actualRef) || actual?.order_id !== p.order_id) {
    return relevant || actualRef ? res.status(409).json({ error: 'Payment Page purchase has no matching website reference.' })
      : res.json({ received: true, ignored: true });
  }
  return settleVerifiedCapture(actual, actualOrder, actualRef, p.id, res);
}
module.exports = { PAGE_ID, FIELD, active, checkoutUrl, matchesOrder, captureMatches, reference, status, start, handleVerifiedEvent, reconcile, recoverPending };

// Reusable hosted Payment Page. A unique server-side reference, NOT a phone,
// email, redirect query, or a payment screenshot, binds capture to a wallet.
const crypto = require('crypto');
const { PLUS_COMBO } = require('./packageBenefits');
const { getUserModels } = require('../models/userModels');
const { creditUserCoins, activateAdFreeSubscription } = require('./coinService');
const { connectDatabases } = require('../config/db');
const PAGE_ID = 'pl_UHuBupX74Aonba';
const PROVIDER = 'razorpay_live_test'; // same existing wallet/payment safeguards
const FIELD = 'order_reference';
const SETTLEABLE = ['pending', 'processing', 'expired', 'failed', 'cancelled'];
const PLANS = Object.freeze({
  gold_pack: Object.freeze({ pageId: PAGE_ID, prefix: 'LIVE29P-', amount: 29, gold: 50, silver: 0, bonusGold: 2, bonusSilver: 0, days: 0, name: '50 Gold Coins' }),
  base_combo: Object.freeze({ pageId: 'pl_UI6bkpAwt5UtNM', prefix: 'LIVE69P-', amount: 69, gold: 65, silver: 150, bonusGold: 0, bonusSilver: 0, days: 30, planId: 'base_combo', name: 'Base Combo' }),
  plus_combo: Object.freeze({ pageId: 'pl_UIVZ4CHFOVAlCA', prefix: 'LIVE99P-', ...PLUS_COMBO }),
});
const isRef = v => typeof v === 'string' && /^LIVE(?:29|69|99)P-[a-f0-9]{48}$/.test(v);
const planForRef = v => isRef(v) ? Object.values(PLANS).find(plan => v.startsWith(plan.prefix)) : null;
const planForAmount = v => Object.values(PLANS).find(plan => plan.amount * 100 === v);
const isPaymentId = v => typeof v === 'string' && /^pay_[A-Za-z0-9]+$/.test(v);
const isOrderId = v => typeof v === 'string' && /^order_[A-Za-z0-9]+$/.test(v);
const isUser = a => a?.role === 'user' && /^[a-f0-9]{24}$/i.test(String(a.id));
const active = (c, a, env = process.env) => Boolean(c?.enabled && c.access === 'page' &&
  String(env.RAZORPAY_LIVE_PAGE_READY || '').trim().toLowerCase() === 'true' && isUser(a));
function checkoutUrl(ref) {
  if (!isRef(ref)) throw Error('Invalid reference');
  const url = new URL('https://pages.razorpay.com/' + planForRef(ref).pageId + '/view');
  url.searchParams.set(FIELD, ref);
  return url.href;
}
function matchesOrder(o) {
  const plan = planForRef(o?.orderId);
  return Boolean(plan && isUser({ role: 'user', id: o.userId }) &&
    o.gatewayProvider === PROVIDER && o.paymentMethod === PROVIDER &&
    o.transactionRef === o.orderId && o.paymentSessionId === o.orderId &&
    o.amount === plan.amount && o.currency === 'INR' && o.goldCoins === plan.gold &&
    o.silverCoins === plan.silver && o.adFree === Boolean(plan.days) && (!plan.days || o.adFreeDays === plan.days));
}
// Payment Pages may expose their custom field label instead of its key.
// Only accept the designated reference field, never amount/email/phone.
function referenceValues(p, order) {
  return [p?.notes, order?.notes].flatMap(notes => Object.entries(notes || {})
    .filter(([key]) => key.trim().toLowerCase().replace(/[ -]+/g, '_') === FIELD)
    .map(([, value]) => value)).filter(v => v !== undefined && v !== null && v !== '');
}
function reference(p, order) {
  const values = referenceValues(p, order);
  return values.length && values.every(v => isRef(v) && v === values[0]) ? values[0] : '';
}
function captureMatches(p, gatewayOrder, purchase, eventPaymentId, signedReference = '') {
  // Standard Payments/Orders APIs may omit payment_page_id. An explicit
  // different page is still rejected. When absent, bind the merchant's
  // captured payment to the high-entropy reference in the immutable local
  // checkout reservation, including its canonical hosted-page URL.
  const pages = [p?.payment_page_id, gatewayOrder?.payment_page_id].filter(v => v !== undefined && v !== null && v !== '');
  const plan = planForRef(purchase?.orderId);
  return Boolean(matchesOrder(purchase) && purchase.checkoutUrl === checkoutUrl(purchase.orderId) &&
    pages.every(v => v === plan.pageId) &&
    (reference(p, gatewayOrder) === purchase.orderId ||
      (!referenceValues(p, gatewayOrder).length && signedReference === purchase.orderId)) &&
    isPaymentId(p?.id) && p.id === eventPaymentId &&
    isOrderId(p.order_id) && gatewayOrder?.id === p.order_id &&
    (!purchase.gatewayOrderId || purchase.gatewayOrderId === gatewayOrder.id) &&
    p.status === 'captured' && p.captured === true && p.amount === plan.amount * 100 &&
    p.currency === 'INR' && p.amount_refunded === 0 &&
    gatewayOrder.status === 'paid' && gatewayOrder.amount === plan.amount * 100 &&
    gatewayOrder.amount_paid === plan.amount * 100 && gatewayOrder.amount_due === 0 && gatewayOrder.currency === 'INR' &&
    Number.isSafeInteger(p.created_at) && p.created_at >= Math.floor(new Date(purchase.createdAt).getTime() / 1000));
}
async function status(req, res, c) {
  res.set('Cache-Control', 'private, no-store');
  if (!active(c, req.account)) return res.json({ eligible: false });
  try {
    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findOne({ userId: String(req.account.id), gatewayProvider: PROVIDER,
      orderId: /^LIVE(?:29|69|99)P-/ }).sort({ createdAt: -1, _id: -1 }).lean();
    return res.json({ eligible: true, page: true, repeatable: true, status: order?.status || 'available' });
  } catch { return res.status(503).json({ error: 'Unable to check payment.' }); }
}
// A single merchant-wide, bounded reconciliation scan is shared by all Vercel
// instances. Only a logged-in user with a pending checkout can trigger it.
// No client-supplied payment ID, user ID, amount, or order reference is used.
const RECOVERY_PAGE_SIZE = 40;
const RECOVERY_WINDOW_MS = 7 * 86400000;
const pendingFilter = () => ({
  gatewayProvider: PROVIDER, orderId: /^LIVE(?:29|69|99)P-/, status: { $in: SETTLEABLE },
  gatewayPaymentId: '', createdAt: { $gte: new Date(Date.now() - RECOVERY_WINDOW_MS) },
});
function possibleCapture(p) {
  const plan = planForAmount(p?.amount);
  return Boolean(plan && isPaymentId(p?.id) && isOrderId(p.order_id) && p.status === 'captured' &&
    p.captured === true && p.amount === plan.amount * 100 && p.currency === 'INR' &&
    p.amount_refunded === 0 && Number.isSafeInteger(p.created_at) &&
    (!p.payment_page_id || p.payment_page_id === plan.pageId));
}
async function recoverCandidate(p, c, gateway, CoinPurchase, signal) {
  if (!possibleCapture(p)) return;
  let ref = reference(p, null), purchase;
  if (referenceValues(p, null).length && !ref) return;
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
// An ID from a return URL is an untrusted lookup hint. A captured merchant
// payment must carry the exact website order reference and belong to this user.
async function recoverReturnPayment(CoinPurchase, userId, paymentId, requestedRef, c, gateway) {
  const selected = requestedRef ? await CoinPurchase.findOne({ userId, orderId: requestedRef, gatewayProvider: PROVIDER }).lean() : null;
  if (requestedRef && !matchesOrder(selected)) return null;
  if (selected?.status === 'completed') return selected.gatewayPaymentId === paymentId ? selected : null;
  const already = await CoinPurchase.findOne({ userId, gatewayProvider: PROVIDER, gatewayPaymentId: paymentId, status: 'completed' }).lean();
  if (matchesOrder(already) && (!requestedRef || already.orderId === requestedRef)) return already;
  // Do not issue arbitrary merchant API lookups for accounts without a reservation.
  if (!selected && !await CoinPurchase.findOne({ ...pendingFilter(), userId }).lean()) return null;
  const signal = AbortSignal.timeout(6000);
  const actual = await gateway('payments/' + paymentId, c, null, signal);
  if (actual?.id !== paymentId || !isOrderId(actual.order_id)) return null;
  const actualOrder = await gateway('orders/' + actual.order_id, c, null, signal);
  const ref = reference(actual, actualOrder);
  if (!ref || (requestedRef && requestedRef !== ref)) return null;
  const purchase = selected || await CoinPurchase.findOne({ orderId: ref, userId, gatewayProvider: PROVIDER }).lean();
  if (!captureMatches(actual, actualOrder, purchase, paymentId)) return null;
  try { await complete(purchase, actual); } catch (err) { if (err?.code !== 11000) throw err; }
  const fresh = await CoinPurchase.findById(purchase._id).lean();
  return fresh?.status === 'completed' && fresh.gatewayPaymentId === paymentId ? fresh : null;
}
async function recoverPending(req, res, c, gateway) {
  res.set('Cache-Control', 'private, no-store');
  if (!isUser(req.account) || !c) return res.status(403).json({ error: 'Payment recovery unavailable.' });
  const { CoinPurchase } = getUserModels();
  const userId = String(req.account.id);
  const requestedRef = isRef(req.body?.orderId) ? req.body.orderId : '';
  const paymentId = isPaymentId(req.body?.returnPaymentId) ? req.body.returnPaymentId : '';
  const own = () => CoinPurchase.findOne({ ...pendingFilter(), userId, status: { $in: ['pending', 'processing'] } }).sort({ createdAt: -1 }).lean();
  const selected = () => requestedRef ? CoinPurchase.findOne({ userId, orderId: requestedRef, gatewayProvider: PROVIDER }).lean() : Promise.resolve(null);
  try {
    const local = await selected();
    if (local?.status === 'completed' && matchesOrder(local) && (!paymentId || local.gatewayPaymentId === paymentId)) return res.json({ pending: false, completed: true, orderId: local.orderId });
    // This path bypasses the shared scan lease; callback verification is exact
    // and is not delayed behind other customers' pending transactions.
    if (paymentId) {
      try {
        const verified = await recoverReturnPayment(CoinPurchase, userId, paymentId, requestedRef, c, gateway);
        if (verified) return res.json({ pending: false, completed: true, orderId: verified.orderId });
      } catch { /* transient errors fall through to merchant recovery and retry */ }
    }
    if (!await own() && !(matchesOrder(local) && SETTLEABLE.includes(local.status) && local.createdAt >= new Date(Date.now() - RECOVERY_WINDOW_MS))) return res.json({ pending: false });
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
        const recentStart = Math.max(oldestTime, nowSeconds - 900);
        // Scan recent captures first. Alternate a bounded historical pass so
        // abandoned older reservations cannot stall newer successful payments.
        const recent = saved.recent !== false;
        const continuing = Number.isSafeInteger(saved.from) && Number.isSafeInteger(saved.to) &&
          Number.isSafeInteger(saved.skip) && saved.skip > 0 && saved.from >= oldestTime &&
          saved.to >= saved.from && saved.to <= nowSeconds && saved.to > nowSeconds - 600;
        const from = continuing ? saved.from : (recent ? recentStart : oldestTime);
        const to = continuing ? saved.to : (recent ? nowSeconds : Math.max(oldestTime, recentStart));
        const skip = continuing ? saved.skip : 0;
        cursor = { from, to, skip, recent };
        const signal = AbortSignal.timeout(8000);
        const listing = await gateway('payments?from=' + from + '&to=' + to + '&count=' + RECOVERY_PAGE_SIZE + '&skip=' + skip, c, null, signal);
        if (!Array.isArray(listing?.items) || listing.items.length > RECOVERY_PAGE_SIZE) throw Error('Unexpected payment list response');
        for (let i = 0; i < listing.items.length; i += 5) {
          await Promise.all(listing.items.slice(i, i + 5).map(p => recoverCandidate(p, c, gateway, CoinPurchase, signal)));
        }
        // Use a fixed time range until all pages have been checked; then begin
        // a fresh pass for recently captured or late-arriving transactions.
        cursor = listing.items.length === RECOVERY_PAGE_SIZE
          ? { from, to, skip: skip + RECOVERY_PAGE_SIZE, recent }
          : { from: 0, to: 0, skip: 0, recent: !recent };
      } else cursor = { from: 0, to: 0, skip: 0 };
    } finally {
      await state.updateOne({ _id: key, lease }, { $set: { ...cursor, nextAt: new Date(Date.now() + 10000) }, $unset: { lease: '' } });
    }
    const updated = await selected();
    if (matchesOrder(updated) && updated.status === 'completed' && (!paymentId || updated.gatewayPaymentId === paymentId)) return res.json({ pending: false, completed: true, orderId: updated.orderId });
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
  const key = req.body?.planKey ?? 'gold_pack';
  const plan = Object.hasOwn(PLANS, key) ? PLANS[key] : null;
  if (!plan) return res.status(400).json({ error: 'Invalid hosted payment plan.' });
  const ref = plan.prefix + crypto.randomBytes(24).toString('hex');
  try {
    const { CoinPurchase } = getUserModels();
    const url = checkoutUrl(ref);
    await CoinPurchase.create({ userId: String(req.account.id), orderId: ref, transactionRef: ref,
      paymentSessionId: ref, packageName: plan.name, gatewayProvider: PROVIDER,
      paymentMethod: PROVIDER, amount: plan.amount, currency: 'INR', coins: plan.gold, goldCoins: plan.gold,
      silverCoins: plan.silver, bonusGold: plan.bonusGold, bonusSilver: plan.bonusSilver, adFree: Boolean(plan.days), adFreeDays: plan.days, status: 'pending',
      expiresAt: new Date(Date.now() + 86400000), checkoutUrl: url });
    return res.json({ checkoutUrl: url, orderId: ref, page: true, status: 'pending', repeatable: true });
  } catch { return res.status(503).json({ error: 'Unable to prepare payment. Please retry.' }); }
}
async function complete(purchase, p) {
  const plan = planForRef(purchase.orderId);
  if (!plan || !matchesOrder(purchase)) return false;
  const { CoinPurchase } = getUserModels();
  return CoinPurchase.db.transaction(async session => {
    const updated = await CoinPurchase.findOneAndUpdate({
      _id: purchase._id, userId: purchase.userId, orderId: purchase.orderId,
      transactionRef: purchase.orderId, paymentSessionId: purchase.orderId,
      gatewayProvider: PROVIDER, paymentMethod: PROVIDER, amount: plan.amount, currency: 'INR',
      goldCoins: plan.gold, silverCoins: plan.silver, adFree: Boolean(plan.days), adFreeDays: plan.days, gatewayPaymentId: '',
      gatewayOrderId: { $in: ['', p.order_id] }, status: { $in: SETTLEABLE },
      'refunds.paymentId': { $ne: p.id },
    }, { $set: { status: 'completed', gatewayOrderId: p.order_id, gatewayPaymentId: p.id, completedAt: new Date(), failureReason: '' } },
    { new: true, session });
    if (!updated) return false;
    const result = await creditUserCoins({ session, userId: updated.userId, coinType: 'gold', coins: plan.gold,
      type: 'purchase', description: 'Purchased ' + plan.name + ' (₹' + plan.amount + ')', purchaseId: updated._id });
    if (!result?.user) throw Error('Gold credit failed');
    if (plan.silver) {
      const silver = await creditUserCoins({ session, userId: updated.userId, coinType: 'silver', coins: plan.silver,
        type: 'purchase', description: 'Purchased ' + plan.name + ' (Silver Coins)', purchaseId: updated._id });
      if (!silver?.user) throw Error('Silver credit failed');
    }
    if (plan.days) {
      const subscription = await activateAdFreeSubscription({ session, userId: updated.userId, planId: plan.planId,
        planName: plan.name, amount: plan.amount, goldCoins: plan.gold, silverCoins: plan.silver,
        bonusGold: plan.bonusGold, bonusSilver: plan.bonusSilver, adFreeDays: plan.days, purchaseId: updated._id });
      if (!subscription?.user) throw Error('Ad-Free activation failed');
    }
    return true;
  });
}
// Called only after the parent verifies raw-byte signature and merchant account.
async function settleVerifiedCapture(actual, actualOrder, ref, paymentId, res, signedReference = '') {
  await connectDatabases();
  const { CoinPurchase } = getUserModels();
  const purchase = await CoinPurchase.findOne({ orderId: ref, gatewayProvider: PROVIDER }).lean();
  if (!matchesOrder(purchase)) return res.status(409).json({ error: 'No matching website order.' });
  if (!captureMatches(actual, actualOrder, purchase, paymentId, signedReference)) {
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

async function handleVerifiedFailure(event, res, c, gateway) {
  const p = event.payload?.payment?.entity;
  const o = event.payload?.order?.entity;
  const plan = planForAmount(p?.amount);
  if (!plan || !isPaymentId(p?.id) || !isOrderId(p?.order_id) || p.status !== 'failed' || p.currency !== 'INR') return res.json({ received: true, ignored: true });
  const signal = AbortSignal.timeout(4500);
  const [actual, actualOrder] = await Promise.all([gateway('payments/' + p.id, c, null, signal), gateway('orders/' + p.order_id, c, null, signal)]);
  const eventRef = reference(p, o), apiRef = reference(actual, actualOrder);
  const ref = apiRef || (!referenceValues(actual, actualOrder).length ? eventRef : '');
  if (!ref || (referenceValues(p, o).length && eventRef !== ref)) return res.json({ received: true, ignored: true });
  const pages = [p.payment_page_id, o?.payment_page_id, actual?.payment_page_id, actualOrder?.payment_page_id].filter(Boolean);
  if (actual?.id !== p.id || actual.order_id !== p.order_id || actualOrder?.id !== p.order_id ||
      actual.status !== 'failed' || actual.captured === true || actual.currency !== 'INR' || actual.amount !== plan.amount * 100 ||
      actualOrder.currency !== 'INR' || actualOrder.amount !== actual.amount || pages.some(v => v !== plan.pageId)) return res.json({ received: true, ignored: true });
  await connectDatabases();
  const { CoinPurchase } = getUserModels();
  const purchase = await CoinPurchase.findOne({ orderId: ref, gatewayProvider: PROVIDER }).lean();
  if (!matchesOrder(purchase) || planForRef(ref) !== plan || !Number.isSafeInteger(actual.created_at) ||
      actual.created_at < Math.floor(new Date(purchase.createdAt).getTime() / 1000)) return res.json({ received: true, ignored: true });
  // A later captured attempt may still settle the very same reservation.
  await CoinPurchase.updateOne({ _id: purchase._id, gatewayPaymentId: '', status: { $in: ['pending', 'processing'] } },
    { $set: { status: 'failed', failureReason: 'Razorpay confirmed a failed payment attempt.' } });
  return res.json({ received: true });
}

async function handleVerifiedEvent(event, res, c, gateway) {
  if (event.event === 'payment.failed') return handleVerifiedFailure(event, res, c, gateway);
  const p = event.payload?.payment?.entity;
  const order = event.payload?.order?.entity;
  const ref = reference(p, order);
  const claimedPages = [p?.payment_page_id, order?.payment_page_id].filter(v => v !== undefined && v !== null && v !== '');
  const relevant = Boolean(ref || claimedPages.some(id => Object.values(PLANS).some(plan => plan.pageId === id)));
  const plan = planForAmount(p?.amount);
  if (!isPaymentId(p?.id) || !isOrderId(p.order_id) || !plan ||
      p.currency !== 'INR' || p.status !== 'captured' || p.captured !== true) {
    return relevant ? res.status(409).json({ error: 'Payment capture mismatch.' })
      : res.json({ received: true, ignored: true });
  }
  if (claimedPages.some(v => v !== plan.pageId)) {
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
  const eventNotes = referenceValues(p, order);
  const actualNotes = referenceValues(actual, actualOrder);
  // A signed merchant webhook can supply the exact reference when the fetch
  // API omits the custom field. Any conflicting field still fails closed.
  const matchedRef = actualRef || (!actualNotes.length ? ref : '');
  if (!matchedRef || (eventNotes.length && ref !== matchedRef) ||
      (actualNotes.length && actualRef !== matchedRef) || actual?.order_id !== p.order_id) {
    return relevant || actualRef ? res.status(409).json({ error: 'Payment Page purchase has no matching website reference.' })
      : res.json({ received: true, ignored: true });
  }
  return settleVerifiedCapture(actual, actualOrder, matchedRef, p.id, res, ref);
}
module.exports = { PAGE_ID, PLANS, planForAmount, FIELD, active, checkoutUrl, matchesOrder, captureMatches, reference, status, start, handleVerifiedEvent, reconcile, recoverPending };


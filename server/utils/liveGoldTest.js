// One explicitly authorized, dashboard-created live Payment Link. Not a general
// checkout method: never expose the fixed URL in the public client bundle.
const crypto = require('crypto');
const { getUserModels } = require('../models/userModels');
const { creditUserCoins } = require('./coinService');
const { connectDatabases } = require('../config/db');

const URL = 'https://rzp.io/rzp/HPXFjdQj';
const AMOUNT = 2900;
const GOLD = 50;
const PROVIDER = 'razorpay_live_test';
const ORDER = 'LIVE29-HPXFjdQj';
const ID = crypto.createHash('sha256').update(ORDER).digest('hex').slice(0, 24);

function configuration(env = process.env) {
  const c = {
    userId: String(env.RAZORPAY_LIVE_TEST_USER_ID || '').trim(),
    linkId: String(env.RAZORPAY_LIVE_TEST_LINK_ID || '').trim(),
    accountId: String(env.RAZORPAY_LIVE_TEST_ACCOUNT_ID || '').trim(),
    keyId: String(env.RAZORPAY_LIVE_TEST_KEY_ID || '').trim(),
    keySecret: String(env.RAZORPAY_LIVE_TEST_KEY_SECRET || '').trim(),
    webhookSecret: String(env.RAZORPAY_LIVE_TEST_WEBHOOK_SECRET || '').trim(),
  };
  return env.RAZORPAY_LIVE_TEST_ENABLED === 'true' && env.VERCEL_ENV === 'production' &&
    /^[a-f0-9]{24}$/i.test(c.userId) && /^plink_[A-Za-z0-9]+$/.test(c.linkId) &&
    /^acc_[A-Za-z0-9]+$/.test(c.accountId) && /^rzp_live_[A-Za-z0-9]+$/.test(c.keyId) &&
    c.keySecret && c.webhookSecret && c.webhookSecret !== env.RAZORPAY_WEBHOOK_SECRET ? c : null;
}

function authorized(c, account) {
  return Boolean(c && account?.role === 'user' && String(account.id) === c.userId);
}

function matchesLink(link, c) {
  return link?.id === c.linkId && link.short_url === URL && link.amount === AMOUNT &&
    link.currency === 'INR' && link.accept_partial === false && link.upi_link === false;
}

function unusedLink(link, c, now = Date.now()) {
  return matchesLink(link, c) && link.status === 'created' && link.amount_paid === 0 &&
    (!link.payments || (Array.isArray(link.payments) && link.payments.length === 0)) &&
    (!link.expire_by || link.expire_by * 1000 > now);
}

function matchesOrder(order, c) {
  return order && String(order._id) === ID && String(order.userId) === c.userId &&
    order.orderId === ORDER && order.gatewayProvider === PROVIDER && order.gatewayOrderId === c.linkId &&
    order.amount === 29 && order.currency === 'INR' && order.goldCoins === GOLD &&
    order.silverCoins === 0 && order.adFree === false;
}

function validCapture(link, payment, order, c) {
  return matchesOrder(order, c) && matchesLink(link, c) &&
    String(link.reference_id || '') === String(order.paymentSessionId || '') &&
    link.status === 'paid' && link.amount_paid === AMOUNT &&
    /^order_[A-Za-z0-9]+$/.test(link.order_id) &&
    Array.isArray(link.payments) && link.payments.filter(p => p.status === 'captured').length === 1 &&
    link.payments.some(p => p.payment_id === payment?.id && p.status === 'captured' && p.amount === AMOUNT) &&
    /^pay_[A-Za-z0-9]+$/.test(payment?.id) && payment.order_id === link.order_id &&
    payment.currency === 'INR' && payment.amount === AMOUNT && payment.status === 'captured' &&
    payment.captured === true && payment.amount_refunded === 0 &&
    Number.isSafeInteger(payment.created_at) && payment.created_at >= Math.floor(new Date(order.createdAt).getTime() / 1000);
}

async function fetchEntity(path, c, signal) {
  const auth = Buffer.from(c.keyId + ':' + c.keySecret).toString('base64');
  const resp = await fetch('https://api.razorpay.com/v1/' + path, {
    headers: { Authorization: 'Basic ' + auth }, redirect: 'error', signal,
  });
  if (!resp.ok) throw new Error('Razorpay API unavailable');
  return resp.json();
}

function validSignature(raw, signature, secret) {
  if (!Buffer.isBuffer(raw) || !/^[a-f0-9]{64}$/i.test(signature || '')) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

async function status(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const c = configuration();
  if (!authorized(c, req.account)) return res.json({ eligible: false });
  try {
    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findById(ID).lean();
    if (order && !matchesOrder(order, c)) return res.json({ eligible: false });
    return res.json({ eligible: true, status: order?.status || 'available' });
  } catch { return res.status(503).json({ error: 'Unable to check live test.' }); }
}

async function start(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const c = configuration();
  if (!authorized(c, req.account)) return res.status(403).json({ error: 'This live test is not enabled for your account.' });
  try {
    const { CoinPurchase } = getUserModels();
    const existing = await CoinPurchase.findById(ID).lean();
    if (existing && (!matchesOrder(existing, c) || existing.status !== 'pending')) {
      return res.status(409).json({ error: 'This one-time live test is unavailable or already completed.' });
    }
    const link = await fetchEntity('payment_links/' + c.linkId, c, AbortSignal.timeout(3000));
    // Never reuse a paid, partially paid, expired, or incorrectly priced link.
    if (!unusedLink(link, c)) return res.status(409).json({ error: 'Razorpay link must be unused, active, and exactly ₹29 INR.' });
    const now = new Date();
    const order = await CoinPurchase.findOneAndUpdate({ _id: ID }, { $setOnInsert: {
      userId: c.userId, orderId: ORDER, transactionRef: ORDER, packageName: '50 Gold Coins',
      gatewayProvider: PROVIDER, gatewayOrderId: c.linkId, paymentMethod: PROVIDER,
      paymentSessionId: String(link.reference_id || ''), amount: 29, currency: 'INR',
      coins: GOLD, goldCoins: GOLD, silverCoins: 0, bonusGold: 2, bonusSilver: 0,
      adFree: false, adFreeDays: 0, status: 'pending',
      expiresAt: link.expire_by ? new Date(link.expire_by * 1000) : new Date(now.getTime() + 86400000),
    } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    if (!matchesOrder(order, c) || order.status !== 'pending' ||
        String(order.paymentSessionId || '') !== String(link.reference_id || '')) {
      return res.status(409).json({ error: 'The live test has already been assigned or completed.' });
    }
    return res.json({ checkoutUrl: URL, status: 'pending' });
  } catch (err) {
    // A concurrent upsert cannot allocate a second test order (fixed Mongo _id).
    return res.status(err.code === 11000 ? 409 : 503).json({ error: 'Unable to prepare the one-time live test. Check configuration.' });
  }
}

async function complete(order, c, paymentId) {
  const { CoinPurchase } = getUserModels();
  return CoinPurchase.db.transaction(async session => {
    const completed = await CoinPurchase.findOneAndUpdate({
      _id: ID, userId: c.userId, orderId: ORDER, gatewayOrderId: c.linkId,
      gatewayProvider: PROVIDER, amount: 29, currency: 'INR', goldCoins: GOLD,
      silverCoins: 0, adFree: false, status: 'pending', gatewayPaymentId: '',
      'refunds.paymentId': { $ne: paymentId },
    }, { $set: { status: 'completed', gatewayPaymentId: paymentId, completedAt: new Date() } }, { new: true, session });
    if (!completed) return false;
    const result = await creditUserCoins({
      session, userId: completed.userId, coinType: 'gold', coins: GOLD, type: 'purchase',
      description: 'Purchased 50 Gold Coins (₹29 live test)', purchaseId: completed._id,
    });
    if (!result?.user) throw new Error('Atomic gold credit failed');
    return true;
  });
}

async function webhook(req, res) {
  const c = configuration();
  if (!c) return res.status(503).json({ error: 'Live test is disabled or not configured.' });
  if (!validSignature(req.body, req.headers['x-razorpay-signature'], c.webhookSecret)) {
    return res.status(401).json({ error: 'Invalid live webhook signature.' });
  }
  try {
    const event = JSON.parse(req.body.toString('utf8'));
    if (event.account_id !== c.accountId) return res.status(403).json({ error: 'Merchant mismatch.' });
    const link = event.payload?.payment_link?.entity;
    const p = event.payload?.payment?.entity;
    if (event.event !== 'payment_link.paid' || link?.id !== c.linkId) return res.json({ received: true, ignored: true });
    if (!matchesLink(link, c) || link.status !== 'paid' || link.amount_paid !== AMOUNT ||
        !/^pay_[A-Za-z0-9]+$/.test(p?.id) || p.amount !== AMOUNT || p.currency !== 'INR' ||
        p.status !== 'captured' || p.captured !== true || p.order_id !== link.order_id) {
      return res.status(409).json({ error: 'Live capture details mismatch.' });
    }
    await connectDatabases();
    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findById(ID).lean();
    if (!matchesOrder(order, c)) return res.status(409).json({ error: 'No matching authenticated test order.' });
    if (order.status === 'completed') return order.gatewayPaymentId === p.id
      ? res.json({ received: true, completed: true })
      : res.status(409).json({ error: 'Different payment already credited.' });
    if (order.status !== 'pending') return res.status(409).json({ error: 'Test order is not pending.' });
    const signal = AbortSignal.timeout(2500);
    const [actualLink, actualPayment] = await Promise.all([
      fetchEntity('payment_links/' + c.linkId, c, signal),
      fetchEntity('payments/' + p.id, c, signal),
    ]);
    if (actualPayment?.id !== p.id || !validCapture(actualLink, actualPayment, order, c)) {
      return res.status(409).json({ error: 'Live Razorpay capture could not be verified.' });
    }
    const credited = await complete(order, c, p.id);
    if (!credited) {
      const current = await CoinPurchase.findById(ID).lean();
      if (current?.status !== 'completed' || current.gatewayPaymentId !== p.id) {
        return res.status(503).json({ error: 'Wallet credit not confirmed; retry delivery.' });
      }
    }
    return res.json({ received: true, completed: true });
  } catch {
    return res.status(503).json({ error: 'Live webhook processing failed; retry delivery.' });
  }
}

module.exports = { configuration, authorized, matchesLink, unusedLink, validCapture, validSignature,
  status, start, webhook, PROVIDER, ORDER, ID, URL };

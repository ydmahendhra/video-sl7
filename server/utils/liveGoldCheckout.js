// Shared production-capable ₹29 checkout. Access is configuration, not code.
// Keep the previous fixed-link implementation for already-issued legacy orders.
const crypto = require('crypto');
const legacy = require('./liveGoldTest');
const page = require('./liveGoldPage');
const { getUserModels } = require('../models/userModels');
const { creditUserCoins } = require('./coinService');
const { connectDatabases } = require('../config/db');

const PROVIDER = legacy.PROVIDER;
const PREFIX = 'LIVE29D-';
const AMOUNT = 2900;
const GOLD = 50;
const isRef = value => /^LIVE29D-[a-f0-9]{24}$/.test(value || '');
const isLinkId = v => /^plink_[A-Za-z0-9]+$/.test(v || '');
const isPaymentId = v => /^pay_[A-Za-z0-9]+$/.test(v || '');
const isUserId = v => /^[a-f0-9]{24}$/i.test(v || '');

// Accept only the existing, audited ₹29 page aliases. Never accept arbitrary URLs.
const PAGE_ACCESS_VALUES = new Set([
  'page',
  'https://rzp.io/rzp/donghuatamil-50-gold-coins',
  'https://pages.razorpay.com/donghuatamil-50-gold-coins',
  'https://pages.razorpay.com/' + page.PAGE_ID + '/view',
]);
function accessMode(env = process.env) {
  const raw = String(env.RAZORPAY_LIVE_TEST_ACCESS || '').trim().replace(/\/$/, '');
  return PAGE_ACCESS_VALUES.has(raw) ? 'page' : raw;
}
function enabledFlag(env, key) {
  return String(env[key] || '').trim().toLowerCase() === 'true';
}
function pageReadiness(env = process.env, account) {
  if (accessMode(env) !== 'page') return 'access-mode';
  if (env.VERCEL_ENV !== 'production') return 'production-only';
  if (!enabledFlag(env, 'RAZORPAY_LIVE_TEST_ENABLED')) return 'not-enabled';
  if (!enabledFlag(env, 'RAZORPAY_LIVE_PAGE_READY')) return 'page-not-ready';
  const credentialIssue = liveCredentialIssue(env);
  if (credentialIssue) return credentialIssue;
  if (account?.role !== 'user' || !isUserId(String(account.id))) return 'user-required';
  return '';
}
function liveCredentialIssue(env = process.env) {
  const value = key => String(env[key] || '').trim();
  if (!/^acc_[A-Za-z0-9]+$/.test(value('RAZORPAY_LIVE_TEST_ACCOUNT_ID'))) return 'merchant-account-id';
  if (!/^rzp_live_[A-Za-z0-9]+$/.test(value('RAZORPAY_LIVE_TEST_KEY_ID'))) return 'live-key-id';
  if (!value('RAZORPAY_LIVE_TEST_KEY_SECRET')) return 'live-key-secret-missing';
  const hook = value('RAZORPAY_LIVE_TEST_WEBHOOK_SECRET');
  if (!hook) return 'live-webhook-secret-missing';
  if (hook === value('RAZORPAY_WEBHOOK_SECRET')) return 'webhook-secrets-identical';
  return '';
}
function configuration(env = process.env) {
  const c = {
    access: accessMode(env),
    users: new Set(String(env.RAZORPAY_LIVE_TEST_USER_IDS || env.RAZORPAY_LIVE_TEST_USER_ID || '')
      .split(',').map(v => v.trim()).filter(isUserId)),
    accountId: String(env.RAZORPAY_LIVE_TEST_ACCOUNT_ID || '').trim(),
    keyId: String(env.RAZORPAY_LIVE_TEST_KEY_ID || '').trim(),
    keySecret: String(env.RAZORPAY_LIVE_TEST_KEY_SECRET || '').trim(),
    webhookSecret: String(env.RAZORPAY_LIVE_TEST_WEBHOOK_SECRET || '').trim(),
    enabled: enabledFlag(env, 'RAZORPAY_LIVE_TEST_ENABLED'),
  };
  // Credentials remain usable for settling orders already issued if access is paused.
  return env.VERCEL_ENV === 'production' && !liveCredentialIssue(env) ? c : null;
}
function authorized(c, account) {
  return Boolean(c?.enabled && account?.role === 'user' && isUserId(String(account.id)) &&
    (c.access === 'authenticated' || (c.access === 'allowlist' && c.users.has(String(account.id)))));
}
function pageDemoMode(env = process.env) {
  return String(env.RAZORPAY_LIVE_TEST_ACCESS || '').trim() === 'page-demo';
}
function usesDynamic(env = process.env) { return Boolean(env.RAZORPAY_LIVE_TEST_ACCESS?.trim()); }
function safeCheckoutUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      ['rzp.io', 'rzp.in', 'razorpay.com'].includes(u.hostname) ? u.href : '';
  } catch { return ''; }
}
function matchesOrder(order) {
  return Boolean(order && isUserId(String(order.userId)) && isRef(order.orderId) &&
    order.gatewayProvider === PROVIDER && order.paymentMethod === PROVIDER &&
    order.paymentSessionId === order.orderId && order.amount === 29 && order.currency === 'INR' &&
    order.goldCoins === GOLD && order.silverCoins === 0 && order.adFree === false);
}
function matchesLink(link, order) {
  return matchesOrder(order) && isLinkId(link?.id) &&
    (!order.gatewayOrderId || order.gatewayOrderId === link.id) && link.reference_id === order.orderId &&
    Boolean(safeCheckoutUrl(link.short_url)) && link.amount === AMOUNT && link.currency === 'INR' &&
    link.accept_partial === false && link.upi_link === false;
}
function unusedLink(link, order) {
  return matchesLink(link, order) && link.status === 'created' && link.amount_paid === 0 &&
    (!link.payments || (Array.isArray(link.payments) && !link.payments.length)) &&
    Number.isSafeInteger(link.expire_by) && link.expire_by * 1000 > Date.now();
}
function validCapture(link, p, order) {
  return matchesLink(link, order) && link.status === 'paid' && link.amount_paid === AMOUNT &&
    /^order_[A-Za-z0-9]+$/.test(link.order_id || '') &&
    Array.isArray(link.payments) && link.payments.filter(row => row.status === 'captured').length === 1 &&
    link.payments.some(row => row.payment_id === p?.id && row.status === 'captured' && row.amount === AMOUNT) &&
    isPaymentId(p?.id) && p.order_id === link.order_id && p.currency === 'INR' && p.amount === AMOUNT &&
    p.status === 'captured' && p.captured === true && p.amount_refunded === 0 &&
    Number.isSafeInteger(p.created_at) && p.created_at >= Math.floor(new Date(order.createdAt).getTime() / 1000);
}
async function gateway(path, c, body, signal = AbortSignal.timeout(4500)) {
  const auth = Buffer.from(c.keyId + ':' + c.keySecret).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET', headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    redirect: 'error', signal, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error('Razorpay request unavailable');
  return res.json();
}
const latest = (CoinPurchase, userId) => CoinPurchase.findOne({
  userId, gatewayProvider: PROVIDER, orderId: /^LIVE29D-/,
}).sort({ createdAt: -1, _id: -1 }).lean();

async function status(req, res) {
  if (accessMode() === 'page') {
    const reason = pageReadiness(process.env, req.account);
    if (reason) {
      res.set('Cache-Control', 'private, no-store');
      return res.json({ eligible: false, reason });
    }
    return page.status(req, res, configuration());
  }
  if (pageDemoMode()) {
    res.set('Cache-Control', 'private, no-store');
    return res.json({ eligible: false });
  }
  if (!usesDynamic()) return legacy.status(req, res);
  res.set('Cache-Control', 'private, no-store');
  const c = configuration();
  if (!authorized(c, req.account)) return res.json({ eligible: false, reason: ['authenticated', 'allowlist', 'paused'].includes(accessMode()) ? 'live-checkout-unavailable' : 'access-mode' });
  try {
    const { CoinPurchase } = getUserModels();
    const order = await latest(CoinPurchase, String(req.account.id));
    return res.json({ eligible: true, repeatable: true, orderId: order?.orderId || '',
      status: order?.status === 'processing' ? 'pending' : ['pending', 'completed'].includes(order?.status) ? order.status : 'available' });
  } catch { return res.status(503).json({ error: 'Unable to check payment status.' }); }
}

async function complete(order, link, p) {
  const { CoinPurchase } = getUserModels();
  return CoinPurchase.db.transaction(async session => {
    const updated = await CoinPurchase.findOneAndUpdate({
      _id: order._id, userId: order.userId, orderId: order.orderId, gatewayProvider: PROVIDER,
      paymentMethod: PROVIDER, amount: 29, currency: 'INR', goldCoins: GOLD, silverCoins: 0, adFree: false,
      gatewayPaymentId: '', gatewayOrderId: { $in: ['', link.id] },
      status: { $in: ['pending', 'processing', 'failed'] }, 'refunds.paymentId': { $ne: p.id },
    }, { $set: { status: 'completed', gatewayOrderId: link.id, gatewayPaymentId: p.id, completedAt: new Date() } },
    { new: true, session });
    if (!updated) return false;
    const credited = await creditUserCoins({ session, userId: updated.userId, coinType: 'gold',
      coins: GOLD, type: 'purchase', description: 'Purchased 50 Gold Coins (₹29)', purchaseId: updated._id });
    if (!credited?.user) throw Error('Gold credit failed');
    return true;
  });
}

async function start(req, res) {
  if (req.body?.planKey && req.body.planKey !== 'gold_pack' && accessMode() !== 'page') return res.status(403).json({ error: 'Verified hosted checkout unavailable.' });
  if (accessMode() === 'page') {
    const reason = pageReadiness(process.env, req.account);
    if (reason) {
      res.set('Cache-Control', 'private, no-store');
      return res.status(403).json({ error: 'Verified checkout unavailable.', reason });
    }
    return page.start(req, res, configuration());
  }
  if (pageDemoMode()) {
    res.set('Cache-Control', 'private, no-store');
    return res.status(403).json({ error: 'Redirect-only payments are disabled; verified checkout must be configured.' });
  }
  if (!usesDynamic()) return legacy.start(req, res);
  res.set('Cache-Control', 'private, no-store');
  const c = configuration();
  if (!authorized(c, req.account)) return res.status(403).json({ error: 'Live payment is not enabled for this account.' });
  const userId = String(req.account.id);
  let CoinPurchase, reservation;
  try {
    ({ CoinPurchase } = getUserModels());
    let prev = await latest(CoinPurchase, userId);
    if (prev && !matchesOrder(prev)) return res.status(409).json({ error: 'Invalid existing payment order.' });
    if (prev?.status === 'pending') {
      if (!isLinkId(prev.gatewayOrderId)) return res.status(409).json({ error: 'Payment link is not ready.' });
      const link = await gateway('payment_links/' + prev.gatewayOrderId, c);
      if (!matchesLink(link, prev)) return res.status(409).json({ error: 'Payment link mismatch.' });
      if (unusedLink(link, prev)) return res.json({ checkoutUrl: safeCheckoutUrl(link.short_url), status: 'pending', orderId: prev.orderId, repeatable: true });
      if (link.status === 'paid') {
        const paymentId = link.payments?.find(p => p.status === 'captured' && p.amount === AMOUNT)?.payment_id;
        if (isPaymentId(paymentId)) {
          const p = await gateway('payments/' + paymentId, c);
          if (validCapture(link, p, prev)) {
            await complete(prev, link, p);
            return res.status(409).json({ error: 'Previous payment verified. Refresh your wallet before starting another purchase.' });
          }
        }
        return res.status(409).json({ error: 'Payment is awaiting verified capture.' });
      }
      if (!['expired', 'cancelled'].includes(link.status) || link.amount_paid !== 0) {
        return res.status(409).json({ error: 'Previous payment is still being processed.' });
      }
      await CoinPurchase.updateOne({ _id: prev._id, status: 'pending' }, { $set: { status: 'expired' } });
    }
    if (prev?.status === 'processing') {
      // No checkout URL was returned. A stale gateway creation may be abandoned;
      // any eventual signed paid event is still linked by its unique reference.
      if (Date.now() - new Date(prev.createdAt).getTime() < 60000) return res.status(409).json({ error: 'Preparing payment link. Try again shortly.' });
      await CoinPurchase.updateOne({ _id: prev._id, status: 'processing' }, { $set: { status: 'failed' } });
    }
    // Deterministic next ID per user/order chain: simultaneous requests race on
    // MongoDB's built-in unique _id, never create two links for the same attempt.
    const id = crypto.createHash('sha256').update(PREFIX + userId + ':' + (prev?._id || 'first')).digest('hex').slice(0, 24);
    const orderId = PREFIX + id;
    const expiry = Math.floor(Date.now() / 1000) + 1800;
    reservation = await CoinPurchase.create({
      _id: id, userId, orderId, transactionRef: orderId, paymentSessionId: orderId,
      packageName: '50 Gold Coins', gatewayProvider: PROVIDER, paymentMethod: PROVIDER,
      amount: 29, currency: 'INR', coins: GOLD, goldCoins: GOLD, silverCoins: 0, bonusGold: 2,
      adFree: false, adFreeDays: 0, status: 'processing', expiresAt: new Date(expiry * 1000),
    });
    const link = await gateway('payment_links', c, {
      amount: AMOUNT, currency: 'INR', accept_partial: false, upi_link: false,
      description: 'Donghua Tamil - 50 Gold Coins', reference_id: orderId, expire_by: expiry,
      notify: { sms: false, email: false }, reminder_enable: false,
      callback_url: 'https://www.donghuatamil.site/user?coin=gold', callback_method: 'get',
    });
    if (!unusedLink(link, reservation)) throw Error('Created link did not match the order');
    const saved = await CoinPurchase.findOneAndUpdate({ _id: id, status: 'processing', gatewayOrderId: '' },
      { $set: { gatewayOrderId: link.id, checkoutUrl: safeCheckoutUrl(link.short_url), status: 'pending' } }, { new: true });
    if (!saved) throw Error('Could not save payment link');
    return res.json({ checkoutUrl: safeCheckoutUrl(link.short_url), status: 'pending', orderId, repeatable: true });
  } catch (err) {
    if (reservation) await CoinPurchase.updateOne({ _id: reservation._id, status: 'processing' }, { $set: { status: 'failed' } }).catch(() => {});
    return res.status(err.code === 11000 ? 409 : 503).json({ error: 'Unable to prepare payment link. Please retry shortly or contact support.' });
  }
}

function isLiveWebhook(rawBody, signature) {
  const c = configuration();
  return Boolean(c && Buffer.isBuffer(rawBody) && legacy.validSignature(rawBody, signature, c.webhookSecret));
}

async function webhook(req, res) {
  // Dispatch only by the signed reference; the legacy handler verifies its own signature.
  const c = configuration();
  if (!c) return legacy.webhook(req, res);
  if (!legacy.validSignature(req.body, req.headers['x-razorpay-signature'], c.webhookSecret)) {
    return res.status(401).json({ error: 'Invalid live webhook signature.' });
  }
  try {
    const event = JSON.parse(req.body.toString('utf8'));
    if (event.account_id !== c.accountId) return res.status(403).json({ error: 'Merchant mismatch.' });
    if (['payment.captured', 'order.paid', 'payment.failed'].includes(event.event)) return await page.handleVerifiedEvent(event, res, c, gateway);
    const link = event.payload?.payment_link?.entity;
    if (!isRef(link?.reference_id)) return legacy.webhook(req, res);
    if (event.event !== 'payment_link.paid') return res.json({ received: true, ignored: true });
    const p = event.payload?.payment?.entity;
    if (!isLinkId(link.id) || !isPaymentId(p?.id) || link.status !== 'paid' || link.amount !== AMOUNT ||
        link.amount_paid !== AMOUNT || link.currency !== 'INR' || p.amount !== AMOUNT || p.currency !== 'INR' ||
        p.status !== 'captured' || p.captured !== true || p.order_id !== link.order_id) {
      return res.status(409).json({ error: 'Capture mismatch.' });
    }
    await connectDatabases();
    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findOne({ orderId: link.reference_id, gatewayProvider: PROVIDER }).lean();
    if (!matchesOrder(order) || !matchesLink(link, order)) return res.status(409).json({ error: 'No matching payment order.' });
    if (order.status === 'completed') return order.gatewayPaymentId === p.id
      ? res.json({ received: true, completed: true }) : res.status(409).json({ error: 'Different payment already credited.' });
    const signal = AbortSignal.timeout(2500);
    const [actualLink, actualPayment] = await Promise.all([
      gateway('payment_links/' + link.id, c, null, signal),
      gateway('payments/' + p.id, c, null, signal),
    ]);
    if (actualLink?.id !== link.id || actualPayment?.id !== p.id || !validCapture(actualLink, actualPayment, order)) {
      return res.status(409).json({ error: 'Capture not verified.' });
    }
    const applied = await complete(order, actualLink, actualPayment);
    if (!applied) {
      const fresh = await CoinPurchase.findById(order._id).lean();
      if (fresh?.status !== 'completed' || fresh.gatewayPaymentId !== p.id) return res.status(503).json({ error: 'Credit not confirmed. Retry.' });
    }
    return res.json({ received: true, completed: true });
  } catch { return res.status(503).json({ error: 'Payment verification failed; retry delivery.' }); }
}

// Read-only operator diagnostics. No payment creation, capture, credit or PII.
async function inspectPagePayment(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const c = configuration();
  const id = req.params.paymentId;
  if (!c) return res.status(503).json({ error: 'Live verification credentials are not configured.' });
  if (!isPaymentId(id)) return res.status(400).json({ error: 'Invalid payment ID.' });
  try {
    const p = await gateway('payments/' + id, c);
    if (p.id !== id || !/^order_[A-Za-z0-9]+$/.test(p.order_id || '')) {
      return res.status(409).json({ error: 'Payment/order mismatch.' });
    }
    const o = await gateway('orders/' + p.order_id, c);
    if (o.id !== p.order_id) return res.status(409).json({ error: 'Payment/order mismatch.' });
    const plan = page.planForAmount(p.amount);
    return res.json({
      exactCapturedAmount: Boolean(plan) && p.status === 'captured' && p.captured === true &&
        p.currency === 'INR' && p.amount_refunded === 0 &&
        o.status === 'paid' && o.amount === p.amount && o.amount_paid === p.amount &&
        o.amount_due === 0 && o.currency === 'INR',
      paymentPageIdPresent: Boolean(p.payment_page_id),
      orderPageIdPresent: Boolean(o.payment_page_id),
      expectedPageIdMatched: [p.payment_page_id, o.payment_page_id].some(v => v === plan?.pageId) &&
        [p.payment_page_id, o.payment_page_id].filter(Boolean).every(v => v === plan?.pageId),
      validWebsiteReferencePresent: Boolean(page.reference(p, o)),
    });
  } catch { return res.status(503).json({ error: 'Razorpay live payment lookup failed.' }); }
}

async function recoverPagePayment(req, res) {
  const c = configuration();
  if (!c) return res.status(503).json({ error: 'Live verification credentials are not configured.' });
  return page.recoverPending(req, res, c, gateway);
}

async function reconcilePagePayment(req, res) {
  const c = configuration();
  if (!c) return res.status(503).json({ error: 'Live verification credentials are not configured.' });
  return page.reconcile(req, res, c, gateway);
}

module.exports = { isLiveWebhook, recoverPagePayment, reconcilePagePayment, PROVIDER, accessMode, pageReadiness, configuration, authorized, matchesOrder, matchesLink, validCapture, safeCheckoutUrl, status, start, webhook, inspectPagePayment };


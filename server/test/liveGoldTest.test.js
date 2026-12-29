const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('one designated user, unused exact ₹29 link, signed capture, atomic 50 Gold and duplicate protection', async t => {
  const original = process.env;
  const userId = '123456789012345678901234';
  process.env = { ...original, VERCEL_ENV: 'production', RAZORPAY_LIVE_TEST_ENABLED: 'true',
    RAZORPAY_LIVE_TEST_USER_ID: userId, RAZORPAY_LIVE_TEST_LINK_ID: 'plink_mock',
    RAZORPAY_LIVE_TEST_ACCOUNT_ID: 'acc_mock', RAZORPAY_LIVE_TEST_KEY_ID: 'rzp_live_mock',
    RAZORPAY_LIVE_TEST_KEY_SECRET: 'mock-secret', RAZORPAY_LIVE_TEST_WEBHOOK_SECRET: 'live-test-hook',
    RAZORPAY_WEBHOOK_SECRET: 'ordinary-hook' };
  t.after(() => { process.env = original; });
  let order = null;
  const user = { goldBalance: 10, coinBalance: 10, totalGoldPurchased: 10 };
  const ledger = [];
  const session = {};
  let failLedger = false;
  const tx = async fn => {
    const snapshot = order && { ...order }, balance = { ...user }, count = ledger.length;
    try { return await fn(session); }
    catch (err) { order = snapshot; Object.assign(user, balance); ledger.length = count; throw err; }
  };
  const CoinPurchase = {
    db: { transaction: tx },
    findById: () => ({ lean: async () => order && { ...order } }),
    findOneAndUpdate: async (q, op, opts) => {
      if (opts.upsert) {
        if (!order) order = { _id: q._id, ...op.$setOnInsert, createdAt: new Date(), gatewayPaymentId: '' };
        return { ...order };
      }
      assert.equal(opts.session, session);
      if (!order || order.status !== q.status || order.gatewayPaymentId !== q.gatewayPaymentId ||
          order.userId !== q.userId || order.gatewayProvider !== q.gatewayProvider) return null;
      return Object.assign(order, op.$set);
    }
  };
  const User = {
    findById: () => ({ select() { return this; }, session(s) { assert.equal(s, session); return this; }, lean: async () => user }),
    findByIdAndUpdate: async (id, { $inc }, opts) => {
      assert.equal(id, userId); assert.equal(opts.session, session);
      for (const [k, v] of Object.entries($inc)) user[k] = (user[k] || 0) + v;
      return user;
    },
  };
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    CoinPurchase, User, CoinTransaction: { create: async (rows, opts) => {
      assert.equal(opts.session, session);
      if (failLedger) throw Error('ledger unavailable');
      ledger.push(...rows); return rows;
    } },
  }));
  const dbConnect = t.mock.method(require('../config/db'), 'connectDatabases', async () => {});
  const live = require('../utils/liveGoldTest');
  const link = { id: 'plink_mock', short_url: live.URL, amount: 2900, currency: 'INR',
    status: 'created', amount_paid: 0, payments: null, accept_partial: false, upi_link: false,
    reference_id: 'test-29' };
  const payment = { id: 'pay_mock', order_id: 'order_mock', amount: 2900, currency: 'INR', status: 'captured',
    captured: true, amount_refunded: 0, created_at: Math.floor(Date.now() / 1000) };
  const api = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('rzp_live_mock:mock-secret').toString('base64'));
    assert.equal(options.redirect, 'error');
    assert.ok(url.startsWith('https://api.razorpay.com/v1/'));
    return { ok: true, json: async () => url.includes('payment_links') ? { ...link } : { ...payment } };
  });
  const account = { id: userId, role: 'user' };
  const response = () => ({ code: 200, set() {}, status(n) { this.code = n; return this; }, json(body) { this.body = body; return this; } });
  const call = async (handler, acc = account, body = {}) => {
    const res = response(); await handler({ account: acc, body }, res); return res;
  };
  assert.equal((await call(live.status, { id: 'other', role: 'user' })).body.eligible, false);
  assert.equal((await call(live.start, { id: 'other', role: 'user' })).code, 403);
  assert.equal(api.mock.callCount(), 0);
  assert.equal(live.configuration({ ...process.env, VERCEL_ENV: 'preview' }), null);
  assert.equal(live.configuration({ ...process.env, RAZORPAY_LIVE_TEST_KEY_ID: 'rzp_test_mock' }), null);
  assert.equal(live.configuration({ ...process.env, RAZORPAY_LIVE_TEST_ENABLED: 'false' }), null);
  assert.equal((await call(live.status)).body.status, 'available');
  for (const mismatch of [{ amount: 100 }, { currency: 'USD' }, { status: 'paid' },
    { amount_paid: 100 }, { accept_partial: true }, { short_url: 'https://rzp.io/rzp/wrong' }]) {
    const originalLink = { ...link }; Object.assign(link, mismatch);
    assert.equal((await call(live.start)).code, 409); assert.equal(order, null);
    Object.assign(link, originalLink);
  }
  const opened = await call(live.start, account, { amount: 1, userId: 'attacker', coins: 10000 });
  assert.equal(opened.body.checkoutUrl, live.URL);
  assert.equal(order.userId, userId);
  assert.equal(order.amount, 29);
  assert.equal(order.goldCoins, 50);
  assert.equal(order._id, live.ID);
  assert.equal((await call(live.start)).body.checkoutUrl, live.URL);
  assert.equal((await call(live.status)).body.status, 'pending');

  Object.assign(link, { status: 'paid', amount_paid: 2900, order_id: 'order_mock',
    payments: [{ payment_id: payment.id, amount: 2900, status: 'captured' }] });
  const event = { event: 'payment_link.paid', account_id: 'acc_mock',
    payload: { payment_link: { entity: { ...link } }, payment: { entity: { ...payment } } } };
  async function webhook(doc = event, secret = 'live-test-hook', mutate = false) {
    const signed = Buffer.from(JSON.stringify(doc, null, 2));
    const res = response();
    await live.webhook({ body: mutate ? Buffer.concat([signed, Buffer.from(' ')]) : signed,
      headers: { 'x-razorpay-signature': crypto.createHmac('sha256', secret).update(signed).digest('hex') } }, res);
    return res;
  }
  assert.equal((await webhook(event, 'ordinary-hook')).code, 401);
  assert.equal((await webhook(event, 'live-test-hook', true)).code, 401);
  assert.equal(dbConnect.mock.callCount(), 0);
  assert.equal((await webhook({ ...event, account_id: 'acc_other' })).code, 403);
  assert.equal((await webhook({ ...event, event: 'payment.captured' })).body.ignored, true);
  for (const mismatch of [{ amount: 100 }, { currency: 'USD' }, { captured: false },
    { status: 'authorized' }, { amount_refunded: 1 }, { id: 'pay_other' }, { order_id: 'order_other' },
    { created_at: payment.created_at - 3600 }]) {
    const originalPayment = { ...payment }; Object.assign(payment, mismatch);
    assert.equal((await webhook()).code, 409);
    assert.equal(order.status, 'pending'); assert.equal(ledger.length, 0);
    Object.assign(payment, originalPayment);
  }
  const saved = order; order = null;
  assert.equal((await webhook()).code, 409);
  order = saved;
  failLedger = true;
  assert.equal((await webhook()).code, 503);
  assert.equal(order.status, 'pending'); assert.equal(user.goldBalance, 10); assert.equal(ledger.length, 0);
  failLedger = false;
  assert.equal((await webhook()).body.completed, true);
  assert.equal((await webhook()).body.completed, true);
  assert.equal(order.status, 'completed');
  assert.equal(order.gatewayPaymentId, 'pay_mock');
  assert.equal(user.goldBalance, 60);
  assert.equal(user.coinBalance, 60);
  assert.deepEqual(ledger.map(r => [r.userId, r.coinType, r.coins, r.type]), [[userId, 'gold', 50, 'purchase']]);
  assert.equal(ledger[0].purchaseId, live.ID);
  assert.equal((await call(live.status)).body.status, 'completed');
  assert.equal((await call(live.start)).code, 409);
});

test('dedicated HTTP webhook checks original bytes and rejects ordinary sandbox secret', async t => {
  const original = process.env;
  process.env = { ...original, VERCEL: '1', VERCEL_ENV: 'production', RAZORPAY_LIVE_TEST_ENABLED: 'true',
    RAZORPAY_LIVE_TEST_USER_ID: '123456789012345678901234', RAZORPAY_LIVE_TEST_LINK_ID: 'plink_mock',
    RAZORPAY_LIVE_TEST_ACCOUNT_ID: 'acc_mock', RAZORPAY_LIVE_TEST_KEY_ID: 'rzp_live_mock',
    RAZORPAY_LIVE_TEST_KEY_SECRET: 'mock-secret', RAZORPAY_LIVE_TEST_WEBHOOK_SECRET: 'live-test-hook',
    RAZORPAY_WEBHOOK_SECRET: 'ordinary-hook' };
  t.after(() => { process.env = original; });
  const server = require('../../api/index').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await require('node:events').once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/coins/razorpay/live-test-webhook';
  const payload = JSON.stringify({ event: 'payment.captured', account_id: 'acc_mock' }, null, 2) + '\n';
  const send = (key, signed = payload) => fetch(url, { method: 'POST', body: payload, headers: {
    'content-type': 'application/json',
    'x-razorpay-signature': crypto.createHmac('sha256', key).update(signed).digest('hex'),
  } });
  assert.equal((await send('ordinary-hook')).status, 401);
  assert.equal((await send('live-test-hook', payload.trim())).status, 401);
  const res = await send('live-test-hook');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ignored, true);
});

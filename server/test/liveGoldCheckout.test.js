const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

test('multi-user checkout: unique per-user links, repeat purchases, verified mapping and replay protection', async t => {
  const env = process.env;
  const users = ['123456789012345678901234', '223456789012345678901234', '323456789012345678901234'];
  process.env = { ...env, VERCEL_ENV: 'production', RAZORPAY_LIVE_TEST_ENABLED: 'true',
    RAZORPAY_LIVE_TEST_ACCESS: 'allowlist', RAZORPAY_LIVE_TEST_USER_IDS: users.join(','),
    RAZORPAY_LIVE_TEST_ACCOUNT_ID: 'acc_mock', RAZORPAY_LIVE_TEST_KEY_ID: 'rzp_live_mock',
    RAZORPAY_LIVE_TEST_KEY_SECRET: 'key', RAZORPAY_LIVE_TEST_WEBHOOK_SECRET: 'hook',
    RAZORPAY_WEBHOOK_SECRET: 'other' };
  t.after(() => { process.env = env; });
  const orders = new Map(), links = new Map(), payments = new Map(), wallet = new Map(users.map(id => [id, { goldBalance: 0, coinBalance: 0, totalGoldPurchased: 0 }])), ledger = [];
  const session = {};
  const matches = (o, q) => Object.entries(q).every(([k, v]) => {
    if (k === 'refunds.paymentId') return true;
    if (v instanceof RegExp) return v.test(o[k]);
    if (v && typeof v === 'object' && v.$in) return v.$in.includes(o[k]);
    return o[k] === v;
  });
  const query = values => ({ sort() { return this; }, lean: async () => values.at(-1) ? { ...values.at(-1) } : null });
  const Purchase = {
    db: { transaction: fn => fn(session) },
    findOne: q => query([...orders.values()].filter(o => matches(o, q))),
    findById: id => query([orders.get(String(id))]),
    create: async doc => {
      if (orders.has(doc._id)) throw Object.assign(Error('duplicate'), { code: 11000 });
      const order = { gatewayOrderId: '', gatewayPaymentId: '', createdAt: new Date(), ...doc };
      orders.set(doc._id, order); return { ...order };
    },
    findOneAndUpdate: async (q, { $set }, opts) => {
      const order = [...orders.values()].find(o => matches(o, q));
      if (!order) return null;
      if (q.gatewayPaymentId === '') assert.equal(opts.session, session);
      return Object.assign(order, $set);
    },
    updateOne: async (q, { $set }) => {
      const order = [...orders.values()].find(o => matches(o, q));
      if (order) Object.assign(order, $set);
    },
  };
  const User = {
    findById: id => ({ select() { return this; }, session() { return this; }, lean: async () => wallet.get(id) }),
    findByIdAndUpdate: async (id, { $inc }, opts) => {
      assert.equal(opts.session, session);
      const u = wallet.get(id); for (const [k, v] of Object.entries($inc)) u[k] = (u[k] || 0) + v;
      return u;
    }
  };
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    CoinPurchase: Purchase, User, CoinTransaction: { create: async (rows, opts) => {
      assert.equal(opts.session, session); ledger.push(...rows); return rows;
    } },
  }));
  t.mock.method(require('../config/db'), 'connectDatabases', async () => {});
  let creates = 0;
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('rzp_live_mock:key').toString('base64'));
    if (options.method === 'POST') {
      assert.equal(url, 'https://api.razorpay.com/v1/payment_links');
      const doc = JSON.parse(options.body);
      assert.equal(doc.amount, 2900);
      assert.equal(doc.currency, 'INR');
      assert.equal(doc.accept_partial, false);
      assert.ok(doc.reference_id.startsWith('LIVE29D-'));
      const id = 'plink_mock' + (++creates);
      const link = { ...doc, id, short_url: 'https://rzp.io/rzp/test' + creates, amount_paid: 0, status: 'created' };
      links.set(id, link);
      return { ok: true, json: async () => ({ ...link }) };
    }
    const id = url.split('/').at(-1);
    const result = links.get(id) || payments.get(id);
    return { ok: Boolean(result), json: async () => ({ ...result }) };
  });
  const service = require('../utils/liveGoldCheckout');
  const response = () => ({ code: 200, set() {}, status(n) { this.code = n; return this; }, json(body) { this.body = body; return this; } });
  const call = async (handler, id) => { const res = response(); await handler({ account: { role: 'user', id }, body: { amount: 1, userId: users[2] } }, res); return res; };
  assert.equal((await call(service.start, '423456789012345678901234')).code, 403);
  assert.equal(creates, 0);
  // Concurrent requests for the same account must not generate two links.
  const two = await Promise.all([call(service.start, users[0]), call(service.start, users[0])]);
  assert.equal(creates, 1);
  assert.ok(two.some(r => r.code === 200));
  const first = await call(service.start, users[0]);
  const second = await call(service.start, users[1]);
  const third = await call(service.start, users[2]);
  assert.equal(creates, 3);
  assert.equal(new Set([first.body.checkoutUrl, second.body.checkoutUrl, third.body.checkoutUrl]).size, 3);
  assert.equal(orders.size, 3);
  assert.equal((await call(service.status, users[0])).body.status, 'pending');
  function paid(index) {
    const link = links.get('plink_mock'+index);
    const p = { id: 'pay_mock'+index, order_id: 'order_mock'+index, currency: 'INR', amount: 2900,
      status:'captured', captured: true, amount_refunded: 0, created_at: Math.floor(Date.now()/1000) };
    Object.assign(link, { order_id: p.order_id, status: 'paid', amount_paid: 2900,
      payments: [{ payment_id: p.id, amount: 2900, status: 'captured' }] });
    payments.set(p.id, p);
    return { event: 'payment_link.paid', account_id:'acc_mock',
      payload: { payment_link: { entity: { ...link } }, payment: { entity: { ...p } } } };
  }
  async function send(event, key = 'hook') {
    const body = Buffer.from(JSON.stringify(event));
    const res = response();
    await service.webhook({ body, headers: { 'x-razorpay-signature': crypto.createHmac('sha256', key).update(body).digest('hex') } }, res);
    return res;
  }
  const a = paid(1), b = paid(2), c = paid(3);
  assert.equal((await send(a, 'wrong')).code, 401);
  const forged = structuredClone(a);
  forged.payload.payment_link.entity.reference_id = b.payload.payment_link.entity.reference_id;
  assert.equal((await send(forged)).code, 409);
  payments.get('pay_mock2').amount = 100;
  assert.equal((await send(b)).code, 409);
  payments.get('pay_mock2').amount = 2900;
  assert.equal(ledger.length, 0);
  for (const event of [a, b, c, a]) assert.equal((await send(event)).body.completed, true);
  assert.deepEqual(users.map(id => wallet.get(id).goldBalance), [50,50,50]);
  assert.equal(ledger.length, 3);
  const again = await call(service.start, users[0]);
  assert.equal(again.code, 200);
  assert.equal(creates, 4);
  assert.equal((await send(paid(4))).body.completed, true);
  assert.deepEqual(users.map(id => wallet.get(id).goldBalance), [100,50,50]);
  process.env.RAZORPAY_LIVE_TEST_ACCESS = 'paused';
  assert.equal((await call(service.start, users[0])).code, 403);
  assert.equal((await send(a)).body.completed, true);
  assert.equal(ledger.length, 4);
  process.env.RAZORPAY_LIVE_TEST_ACCESS = 'authenticated';
  assert.equal(service.authorized(service.configuration(), {role:'user', id:'423456789012345678901234'}), true);
  process.env.RAZORPAY_LIVE_TEST_ACCESS = 'page-demo';
  assert.equal((await call(service.status, users[0])).body.demo, true);
  // The demo no longer requires manually configured user IDs. New accounts work too.
  delete process.env.RAZORPAY_LIVE_TEST_USER_IDS;
  delete process.env.RAZORPAY_LIVE_TEST_USER_ID;
  const newUser = '423456789012345678901234';
  assert.equal((await call(service.status, newUser)).body.eligible, true);
  for (const user of [...users, newUser]) {
    const nav = await call(service.start, user);
    assert.equal(nav.body.checkoutUrl, 'https://rzp.io/rzp/donghuatamil-50-gold-coins');
    assert.equal(nav.body.demo, true);
    assert.equal(nav.body.orderId, undefined);
  }
  const unauthenticated = response();
  await service.start({ account: undefined }, unauthenticated);
  assert.equal(unauthenticated.code, 403);
  const invalidId = response();
  await service.start({ account: { role:'user', id:'invalid' } }, invalidId);
  assert.equal(invalidId.code, 403);
  assert.equal(creates, 4);
  assert.equal(orders.size, 4);
  assert.equal(ledger.length, 4);
  process.env.VERCEL_ENV = 'preview';
  assert.equal((await call(service.start, users[0])).code, 403);
  process.env.VERCEL_ENV = 'production';
  process.env.RAZORPAY_LIVE_TEST_ENABLED = 'false';
  assert.equal((await call(service.start, users[0])).code, 403);
});

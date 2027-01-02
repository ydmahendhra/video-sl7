const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('capture, duplicate events, reversals and payment review', async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, RAZORPAY_KEY_ID: 'rzp_test_mock', RAZORPAY_KEY_SECRET: 'mock', RAZORPAY_WEBHOOK_SECRET: 'hook' };
  const order = {
    _id: '1', userId: 'u', orderId: 'local', gatewayOrderId: 'order_1', gatewayProvider: 'razorpay',
    status: 'pending', currency: 'INR', amount: 69, goldCoins: 65, silverCoins: 150,
    adFree: true, adFreeDays: 30, refunds: [],
  };
  const payment = { id: 'pay_1', order_id: 'order_1', amount: 6900, currency: 'INR', captured: true,
    status: 'captured', amount_refunded: 0 };
  const gateway = { ...payment };
  t.mock.method(require('../utils/razorpayClient'), 'getOrders', () => ({
    fetchPayments: async () => ({ items: [gateway] }),
  }));
  const { checkRazorpayOrderStatus } = require('../utils/razorpay');
  for (const mismatch of [{ amount: 690 }, { currency: 'USD' }, { id: 'pay_2' },
    { order_id: 'other' }, { captured: false }, { amount_refunded: 100 }, { status: 'authorized' }]) {
    Object.assign(gateway, payment, mismatch);
    assert.equal((await checkRazorpayOrderStatus(order, payment.id)).verified, false);
  }
  Object.assign(gateway, payment);
  const session = {};
  const user = { goldBalance: 0, silverBalance: 0 };
  const ledger = [];
  const plans = [];
  const verifySession = opts => assert.equal(opts.session, session);
  const CoinPurchase = {
    db: { transaction: fn => fn(session) },
    findOne: async () => order,
    findById: async () => order,
    findOneAndUpdate: async (q, op, opts) => {
      if (q.gatewayOrderId) {
        verifySession(opts);
        if (!q.status.$in.includes(order.status) ||
            order.refunds.some(r => r.paymentId === q['refunds.paymentId'].$ne)) return null;
      }
      return Object.assign(order, op.$set);
    },
    updateOne: async (q, op) => {
      if (op.$push) {
        if (!order.refunds.some(r => r.refundId === q['refunds.refundId'].$ne)) order.refunds.push(op.$push.refunds);
      } else Object.assign(order, op.$set);
    },
  };
  const User = {
    findById: () => ({
      select() { return this; },
      session(value) { assert.equal(value, session); return this; },
      lean: async () => user,
    }),
    findByIdAndUpdate: async (id, op, opts) => {
      verifySession(opts);
      for (const [k,v] of Object.entries(op.$inc || {})) user[k] = (user[k] || 0) + v;
      return Object.assign(user, op.$set);
    },
  };
  function model(rows) {
    return { create: async (docs, opts) => { verifySession(opts); rows.push(...docs); return docs; } };
  }
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    CoinPurchase, User, CoinTransaction: model(ledger), Subscription: model(plans),
  }));
  t.mock.method(require('../config/db'), 'connectDatabases', async () => {});
  const router = require('../routes/coinRoutes');
  const handler = path => router.stack.find(r => r.route?.path === path).route.stack.at(-1).handle;
  const res = { locals: {}, set() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  const sign = (key, data) => crypto.createHmac('sha256', key).update(data).digest('hex');
  const verify = async signature => handler('/orders/:orderId/verify')({
    params: { orderId: 'local' }, account: { id: 'u' },
    body: { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: signature },
  }, res);
  await verify('invalid');
  assert.equal(res.code, 400);
  assert.equal(order.status, 'pending');
  gateway.captured = false;
  await verify(sign('mock', 'order_1|pay_1'));
  assert.equal(res.code, 202);
  assert.equal(order.status, 'processing');
  assert.equal(ledger.length, 0);
  gateway.captured = true;
  async function webhook(event, refund, secret = 'hook') {
    const body = { event, payload: { payment: { entity: payment }, refund: { entity: refund } } };
    const rawBody = JSON.stringify(body, null, 2);
    await router.razorpayWebhook({ body, rawBody, headers: { 'x-razorpay-signature': sign(secret, rawBody) } }, res);
  }
  await webhook('payment.captured', null, 'wrong');
  assert.equal(res.code, 401);
  assert.equal(ledger.length, 0);
  await webhook('payment.captured');
  await webhook('order.paid');
  assert.equal(order.status, 'completed');
  assert.deepEqual(ledger.map(x => x.coins), [65, 150]);
  assert.equal(plans.length, 1);
  await verify('invalid');
  assert.equal(res.code, 400);
  await router.verifyPayment.at(-1)({
    params: {}, account: { id: 'u' },
    body: { razorpay_order_id: order.gatewayOrderId, razorpay_payment_id: payment.id,
      razorpay_signature: sign(process.env.RAZORPAY_KEY_SECRET, 'order_1|pay_1') },
  }, res);
  assert.equal(res.body.verified, true);
  assert.equal(ledger.length, 2);
  const refund = { id: 'rfnd_1', payment_id: 'pay_1', amount: 100, currency: 'INR', status: 'processed' };
  await webhook('refund.processed', { ...refund, currency: 'USD' });
  assert.equal(res.code, 400);
  assert.equal(order.refunds.length, 0);
  await webhook('refund.processed', refund);
  await webhook('refund.processed', refund);
  await webhook('refund.processed', { ...refund, id: 'rfnd_2', amount: 6800 });
  assert.deepEqual(order.refunds.map(r => r.amountPaise), [100, 6800]);
  order.status = 'cancelled';
  await webhook('payment.captured');
  assert.equal(ledger.length, 2);
  assert.equal(plans.length, 1);

  // A signed Payment Link delivery uses the link ID, not the underlying order ID.
  process.env.RAZORPAY_PAYMENT_LINKS = 'test';
  Object.assign(order, { status: 'pending', refunds: [], gatewayOrderId: 'plink_2',
    gatewayPaymentId: '', paymentMethod: 'razorpay_link_test', orderId: 'local2' });
  const check = t.mock.method(require('../utils/paymentLinks'), 'check', async (db, row, id) => {
    assert.equal(row.gatewayOrderId, 'plink_2');
    assert.equal(id, 'pay_2');
    return { verified: true, gatewayPaymentId: id };
  });
  const body = { event: 'payment_link.paid', payload: {
    payment: { entity: { ...payment, id: 'pay_2' } },
    payment_link: { entity: { id: 'plink_2', reference_id: 'local2', status: 'paid' } },
  } };
  const rawBody = JSON.stringify(body);
  for (let i = 0; i < 2; i++) {
    await router.razorpayWebhook({ body, rawBody, headers: { 'x-razorpay-signature': sign('hook', rawBody) } }, res);
    assert.equal(res.body.received, true);
  }
  assert.equal(check.mock.callCount(), 1);
  assert.equal(order.status, 'completed');
  assert.deepEqual(ledger.map(x => x.coins), [65, 150, 65, 150]);
  assert.equal(plans.length, 2);

  // Late capture: an earlier cancellation/failed attempt does not prevent
  // the authenticated normal-order status endpoint crediting a real payment.
  Object.assign(order, { status: 'cancelled', refunds: [], gatewayOrderId: 'order_3',
    gatewayPaymentId: '', paymentMethod: 'razorpay_checkout', orderId: 'local3' });
  Object.assign(gateway, { ...payment, id: 'pay_3', order_id: 'order_3', status: 'captured', captured: true });
  await router.orderStatus.at(-1)({ params: { order_id: 'local3' }, account: { id: 'u' } }, res);
  assert.equal(res.body.order.status, 'completed');
  assert.equal(order.gatewayPaymentId, 'pay_3');
  assert.deepEqual(ledger.map(x => x.coins), [65, 150, 65, 150, 65, 150]);
  await router.orderStatus.at(-1)({ params: { order_id: 'local3' }, account: { id: 'u' } }, res);
  assert.equal(ledger.length, 6);
  Object.assign(order, { status: 'pending', gatewayOrderId: 'order_4', gatewayPaymentId: '', orderId: 'local4' });
  Object.assign(gateway, { ...payment, id: 'pay_4', order_id: 'order_4', status: 'failed', captured: false });
  await router.orderStatus.at(-1)({ params: { order_id: 'local4' }, account: { id: 'u' } }, res);
  assert.equal(res.body.order.status, 'failed');
  assert.equal(ledger.length, 6);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const links = require('../utils/paymentLinks');

test('sandbox links bind a single complete, captured INR payment to a server order', async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, VERCEL_ENV: 'preview', RAZORPAY_PAYMENT_LINKS: 'test',
    RAZORPAY_KEY_ID: 'rzp_test_mock', RAZORPAY_KEY_SECRET: 'mock', RAZORPAY_WEBHOOK_SECRET: 'hook',
    RAZORPAY_RETURN_ORIGIN: 'https://preview.example.org' };
  const db = { name: 'wallet_test' };
  assert.equal(links.sandboxReady({ name: 'donghua_user' }), false);
  process.env.RAZORPAY_KEY_ID = 'rzp_live_mock';
  assert.equal(links.sandboxReady(db), false);
  process.env.RAZORPAY_KEY_ID = 'rzp_test_mock';
  process.env.VERCEL_ENV = 'production';
  assert.equal(links.sandboxReady(db), false);
  process.env.VERCEL_ENV = 'preview';
  const order = { orderId: 'local1', amount: 29, currency: 'INR', expiresAt: new Date(Date.now() + 1200000) };
  const link = { id: 'plink_1', reference_id: order.orderId, amount: 2900, currency: 'INR',
    short_url: 'https://rzp.io/rzp/demo', status: 'created', order_id: 'order_1' };
  const payment = { id: 'pay_1', status: 'captured', captured: true, currency: 'INR',
    amount: 2900, amount_refunded: 0, order_id: 'order_1' };
  const calls = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => url.endsWith('payments/pay_1') ? payment : link };
  });
  const created = await links.create(db, order);
  assert.equal(created.checkoutUrl, link.short_url);
  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.amount, 2900);
  assert.equal(payload.accept_partial, false);
  assert.equal(payload.callback_url, 'https://preview.example.org/wallet?order_id=local1');
  order.gatewayOrderId = created.rzpOrderId;
  assert.equal((await links.check(db, order)).verified, false);
  Object.assign(link, { status: 'paid', amount_paid: 2900,
    payments: [{ amount: 2900, payment_id: 'pay_1', status: 'captured' }] });
  assert.equal((await links.check(db, order)).verified, true);
  assert.equal((await links.check(db, order, 'pay_wrong')).verified, false);
  assert.equal((await links.check(db, { ...order, orderId: 'other' })).httpStatus, 409);
  for (const patch of [{ amount: 1 }, { currency: 'USD' }, { captured: false },
    { amount_refunded: 100 }, { order_id: 'order_other' }]) {
    const original = { ...payment };
    Object.assign(payment, patch);
    assert.equal((await links.check(db, order)).verified, false);
    Object.assign(payment, original);
  }
  link.amount_paid = 100;
  assert.equal((await links.check(db, order)).verified, false);
});

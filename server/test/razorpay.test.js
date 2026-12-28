const test = require('node:test');
const assert = require('node:assert/strict');
const { getRazorpayEnvStatus } = require('../utils/razorpay');

test('Razorpay reports key mode without revealing credentials', (t) => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, RAZORPAY_KEY_ID: ' rzp_test_example ', RAZORPAY_KEY_SECRET: '  ' };
  assert.equal(getRazorpayEnvStatus().razorpayConfigured, false);
  assert.equal(getRazorpayEnvStatus().razorpayMode, 'Test');
  process.env.RAZORPAY_KEY_ID = 'rzp_live_example';
  process.env.RAZORPAY_KEY_SECRET = 'dummy-secret';
  const status = getRazorpayEnvStatus();
  assert.equal(status.razorpayMode, 'Live');
  assert.equal(status.razorpayConfigured, true);
  assert.doesNotMatch(JSON.stringify(status), /example|dummy-secret/);
});

test('coin checkout only persists an order after Razorpay accepts it', async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, RAZORPAY_KEY_ID: 'rzp_test_mock', RAZORPAY_KEY_SECRET: 'dummy-secret' };
  const id = '0123456789abcdef01234567';
  const pkg = { _id: id, priceInr: 69, coins: 65, name: 'Combo' };
  const rows = [];
  t.mock.method(require('../models/adminModels'), 'getAdminModels', () => ({
    CoinPackage: { findOne: () => ({ lean: () => pkg }) },
  }));
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    CoinPurchase: { create: row => { rows.push(row); return row; } },
  }));
  const config = { indiaEnabled: true, orderExpiryMinutes: 15, razorpayConfigured: false };
  t.mock.method(require('../utils/cache').publicApiCache, 'get', () => config);
  const router = require('../routes/coinRoutes');
  const post = router.stack.find(r => r.route?.path === '/orders' && r.route.methods.post);
  const handler = post.route.stack.at(-1).handle;
  const req = { body: { packageId: id, amount: 1 }, account: { id, role: 'user' } };
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  let accepted = false;
  const gateway = t.mock.fn(async payload => accepted
    ? { id: 'order_mock', amount: payload.amount, currency: payload.currency }
    : {});
  t.mock.method(require('../utils/razorpayClient'), 'getOrders', () => ({ create: gateway }));
  const key = process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_ID;
  await handler(req, res);
  assert.equal(res.code, 500);
  process.env.RAZORPAY_KEY_ID = key;
  assert.equal(gateway.mock.callCount(), 0);
  config.razorpayConfigured = true;
  await handler(req, res);
  assert.equal(res.code, 502);
  assert.equal(rows.length, 0);
  accepted = true;
  await handler(req, res);
  assert.equal(res.code, 201);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'pending');
  assert.equal(res.body.razorpayOrderId, 'order_mock');
  assert.equal(res.body.order_id, 'order_mock');
  assert.equal(res.body.amount, 6900);
  assert.equal(res.body.key_id, key);
  assert.equal(gateway.mock.calls[1].arguments[0].amount, 6900);
  assert.equal(gateway.mock.calls[1].arguments[0].notes.order_id, rows[0].orderId);
  assert.doesNotMatch(JSON.stringify(res.body), /dummy-secret/);
});

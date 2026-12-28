const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { once } = require('node:events');

test('webhook verifies exact HTTP bytes before DB and leaves transient errors retryable', async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, VERCEL: '1', RAZORPAY_KEY_ID: 'rzp_test_mock',
    RAZORPAY_KEY_SECRET: 'dummy-key', RAZORPAY_WEBHOOK_SECRET: 'dummy-hook' };
  const connect = t.mock.method(require('../config/db'), 'connectDatabases', async () => {});
  const seed = t.mock.method(require('../scripts/seed'), 'ensureSeedData', async () => {});
  const purchase = { gatewayOrderId: 'order_mock', status: 'pending', amount: 29, currency: 'INR' };
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    CoinPurchase: { findOne: async () => purchase },
  }));
  const fetchPayments = t.mock.fn(async () => { throw { statusCode: 504 }; });
  const sdk = t.mock.method(require('../utils/razorpayClient'), 'getOrders', () => ({ fetchPayments }));
  const server = require('../../api/index').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/coins/razorpay/webhook';
  const send = (body, signed = body) => fetch(url, {
    method: 'POST', body, headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-razorpay-signature': createHmac('sha256', 'dummy-hook').update(signed).digest('hex'),
    },
  });
  const body = JSON.stringify({ event: 'payment.captured', payload: {
    payment: { entity: { id: 'pay_mock', order_id: 'order_mock' } },
  } }, null, 2) + '\n';
  assert.equal((await send(body, body.trim())).status, 401);
  const ignored = await send(body.replace('payment.captured', 'payment.authorized'));
  assert.equal(ignored.status, 200);
  assert.equal((await ignored.json()).ignored, true);
  assert.equal(connect.mock.callCount(), 0);
  assert.equal((await send(body)).status, 503);
  assert.equal(sdk.mock.calls[0].arguments[0], 2000);
  assert.equal(fetchPayments.mock.callCount(), 1);
  assert.equal(purchase.status, 'pending');
  purchase.status = 'completed';
  assert.equal((await send(body)).status, 200);
  assert.equal(fetchPayments.mock.callCount(), 1);
  assert.equal(seed.mock.callCount(), 0);
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal((await send(body)).status, 503);
});

const test = require('node:test');
const assert = require('node:assert/strict');

test('transaction rows link to the correct wallet only for admins with users and coins permissions', async t => {
  const userId = '111111111111111111111111';
  const otherId = '222222222222222222222222';
  const order = {
    _id: '333333333333333333333333', orderId: 'TEST-CANCELLED', transactionRef: 'TEST-REF',
    userId, packageName: 'Test package', coins: 65, goldCoins: 65, silverCoins: 150,
    adFree: true, adFreeDays: 30, amount: 69, currency: 'INR', status: 'cancelled',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
  const missingUserOrder = {
    ...order, _id: '444444444444444444444444', orderId: 'TEST-FAILED', userId: otherId, status: 'failed',
  };
  const original = structuredClone(order);
  const rows = [order, missingUserOrder];
  const query = data => ({
    select() { return this; }, sort() { return this; }, limit() { return this; },
    lean: async () => data,
  });
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    User: { find: () => query([{ _id: userId, displayName: 'Test customer' }]) },
    CoinPurchase: {
      find: () => query(rows),
      aggregate: async () => [{ _id: 'cancelled', count: 1, amount: 69, coins: 65 }],
    },
  }));
  const router = require('../routes/adminRoutes');
  const handler = router.stack.find(layer => layer.route?.path === '/payments' && layer.route.methods.get).route.stack.at(-1).handle;
  const getRows = async account => {
    let result;
    const res = { status(code) { throw new Error('Unexpected HTTP status ' + code); }, json(body) { result = body; } };
    await handler({ account, query: {} }, res);
    assert.ok(result);
    return result.payments;
  };
  const full = await getRows({ role: 'admin', permissions: [] });
  assert.equal(full[0].userId, userId);
  assert.equal(full[0].status, 'cancelled');
  assert.equal(full[0].goldCoins, 65);
  assert.equal(full[0].silverCoins, 150);
  assert.equal(full[0].adFreeDays, 30);
  assert.equal(full[1].userId, '');
  for (const permissions of [['payments'], ['payments', 'users'], ['payments', 'coins']]) {
    const limited = await getRows({ role: 'sub_admin', permissions });
    assert.equal(limited[0].userId, '');
  }
  const authorized = await getRows({ role: 'sub_admin', permissions: ['payments', 'users', 'coins'] });
  assert.equal(authorized[0].userId, userId);
  assert.deepEqual(order, original, 'listing must never modify a payment or grant benefits');
});

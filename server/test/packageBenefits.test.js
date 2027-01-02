const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolvePackageBenefits } = require('../utils/packageBenefits');

const expected = { goldCoins: 100, baseGoldCoins: 95, bonusGoldCoins: 5,
  silverCoins: 220, baseSilverCoins: 210, bonusSilverCoins: 10, adFree: true, adFreeDays: 30 };

test('₹99 Plus Combo keeps all advertised benefits even with stale package totals', () => {
  assert.deepEqual(resolvePackageBenefits({ planKey: 'plus_combo', priceInr: 99, coins: 100, silverCoins: 0, adFree: false }), expected);
  assert.deepEqual(resolvePackageBenefits({ name: 'Plus Combo', priceInr: 99 }), expected);
  assert.deepEqual(resolvePackageBenefits({ planKey: 'plus_combo', priceInr: 99, coins: 100, silverCoins: 220, adFree: true, adFreeDays: 30 }), expected);
});

test('other packages are not treated as Plus Combo by price alone; legacy split totals are recovered', () => {
  const custom = resolvePackageBenefits({ planKey: 'custom', name: 'Custom', priceInr: 99, coins: 31, baseSilverCoins: 40, bonusSilverCoins: 2, silverCoins: 0, adFree: false });
  assert.equal(custom.goldCoins, 31);
  assert.equal(custom.silverCoins, 42);
  assert.equal(custom.adFree, false);
  const base = resolvePackageBenefits({ planKey: 'base_combo', priceInr: 69, coins: 65, silverCoins: 150, adFree: true, adFreeDays: 30 });
  assert.equal(base.goldCoins, 65);
  assert.equal(base.silverCoins, 150);
  assert.equal(base.adFreeDays, 30);
});

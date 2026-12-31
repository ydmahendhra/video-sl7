import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Profile ₹29 and ₹69 use verified hosted orders; ₹99 uses verified package checkout', () => {
  const profile = readFileSync(new URL('../src/pages/UserPage.jsx', import.meta.url), 'utf8');
  assert.match(profile, /onClick=\{\(\) => handleGoldPurchase\(isLive69 \? 'base_combo' : 'gold_pack'\)\}/);
  assert.match(profile, /api\.startLiveGoldTest\(planKey\)/);
  assert.match(profile, /order\.demo \|\| !order\.page \|\| !order\.orderId/);
  assert.match(profile, /url\.hostname !== 'pages\.razorpay\.com'/);
  assert.match(profile, /url\.searchParams\.get\('order_reference'\) !== order\.orderId/);
  assert.match(profile, /api\.createCoinOrder\(\{ packageId: pkg\.id, paymentCountry: 'IN' \}\)/);
  assert.match(profile, /onClick=\{\(\) => handleComboPurchase\(pkg\)\}/);
  assert.doesNotMatch(profile, /sABDzHpp|redirect check only|<a href=\{paymentLink\}/);
  assert.match(profile, /api\.getCoinWallet\(\)/);
  assert.match(profile, /visibilitychange/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getProfilePaymentLink } from '../src/utils/hostedLinkTest.js';

test('Profile ₹29 starts authenticated backend order, only other packages use static sandbox links', () => {
  assert.equal(getProfilePaymentLink(29), null);
  assert.equal(getProfilePaymentLink(69), 'https://rzp.io/rzp/LJZTL9Re');
  assert.equal(getProfilePaymentLink(99), 'https://rzp.io/rzp/LNjW9pKB');
  assert.equal(getProfilePaymentLink(100), null);
  const profile = readFileSync(new URL('../src/pages/UserPage.jsx', import.meta.url), 'utf8');
  assert.match(profile, /onClick=\{handleGoldPurchase\}/);
  assert.match(profile, /api.startLiveGoldTest\(\)/);
  assert.match(profile, /order.demo \|\| !order.page \|\| !order.orderId/);
  assert.match(profile, /<a href=\{paymentLink\}/);
  assert.doesNotMatch(profile, /sABDzHpp|redirect check only/);
  assert.match(profile, /api.getCoinWallet\(\)/);
  assert.match(profile, /visibilitychange/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getProfilePaymentLink } from '../src/utils/hostedLinkTest.js';

test('existing Profile Buy Now uses the new ₹29 destination and preserves both sandbox links', () => {
  assert.equal(getProfilePaymentLink(29), 'https://rzp.io/rzp/donghuatamil-50-gold-coins');
  assert.equal(getProfilePaymentLink('29'), 'https://rzp.io/rzp/donghuatamil-50-gold-coins');
  assert.equal(getProfilePaymentLink(69), 'https://rzp.io/rzp/LJZTL9Re');
  assert.equal(getProfilePaymentLink(99), 'https://rzp.io/rzp/LNjW9pKB');
  assert.equal(getProfilePaymentLink(100), null);
  const profile = readFileSync(new URL('../src/pages/UserPage.jsx', import.meta.url), 'utf8');
  assert.match(profile, /<a href=\{paymentLink\}/);
  assert.doesNotMatch(profile, /getLiveGoldTest|startLiveGoldTest|sABDzHpp|checking29/);
  assert.match(profile, /Do not pay: automatic coin credit is not configured/);
});

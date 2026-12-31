import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isHostedPlus, verifiedHostedCheckoutUrl } from '../src/utils/hostedPayment.js';

test('Profile and INR coin store route the official Plus Combo to verified hosted checkout', () => {
  const profile = readFileSync(new URL('../src/pages/UserPage.jsx', import.meta.url), 'utf8');
  const shop = readFileSync(new URL('../src/pages/CoinPurchasePage.jsx', import.meta.url), 'utf8');
  assert.match(profile, /handleGoldPurchase\(isLive99 \? 'plus_combo' : isLive69 \? 'base_combo' : 'gold_pack'\)/);
  assert.match(profile, /api\.startLiveGoldTest\(planKey\)/);
  assert.match(profile, /verifiedHostedCheckoutUrl\(planKey, order\)/);
  assert.match(shop, /paymentCountry === 'IN' && isHostedPlus\(pkg\)/);
  assert.match(shop, /api\.startLiveGoldTest\('plus_combo'\)/);
  assert.match(shop, /verifiedHostedCheckoutUrl\('plus_combo', order\)/);
  assert.match(shop, /api\.createCoinOrder\(\{ packageId: pkg\.id, paymentCountry \}\)/);
  assert.match(profile, /api\.getCoinWallet\(\)/);
  assert.match(profile, /visibilitychange/);
  const admin = readFileSync(new URL('../src/components/AdminPaymentsTab.jsx', import.meta.url), 'utf8');
  assert.ok(admin.includes('^LIVE(?:29|69|99)P-'));
});

test('only the exact Plus Combo benefits match the INR hosted page', () => {
  const pkg = { priceInr: 99, goldCoins: 100, silverCoins: 220, adFree: true, adFreeDays: 30 };
  assert.equal(isHostedPlus(pkg), true);
  for (const changes of [{priceInr:69},{goldCoins:95},{silverCoins:210},{adFree:false},{adFreeDays:29}]) {
    assert.equal(isHostedPlus({...pkg,...changes}), false);
  }
});

test('only the correct canonical page, unique matching reference and verified response may redirect', () => {
  const pages = [['gold_pack',29,'pl_UHuBupX74Aonba'],['base_combo',69,'pl_UI6bkpAwt5UtNM'],['plus_combo',99,'pl_UIVZ4CHFOVAlCA']];
  for (const [plan, amount, page] of pages) {
    const orderId = 'LIVE'+amount+'P-'+'a'.repeat(48);
    const checkoutUrl = 'https://pages.razorpay.com/'+page+'/view?order_reference='+orderId;
    const order = { page:true, orderId, checkoutUrl };
    assert.equal(verifiedHostedCheckoutUrl(plan, order), checkoutUrl);
    for (const changes of [
      {demo:true}, {page:false}, {orderId:'LIVE01P-'+'a'.repeat(48)}, {orderId:'invalid'},
      {checkoutUrl:checkoutUrl.replace('https:','http:')},
      {checkoutUrl:checkoutUrl.replace('pages.razorpay.com','other.example')},
      {checkoutUrl:checkoutUrl.replace(page,'pl_wrong')},
      {checkoutUrl:checkoutUrl+'x'},
      {checkoutUrl:checkoutUrl+'&order_reference='+orderId},
    ]) assert.throws(()=>verifiedHostedCheckoutUrl(plan,{...order,...changes}));
  }
});

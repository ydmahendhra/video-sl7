import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAdEligibility } from '../src/utils/adEligibility.js';

const general = ['canShowGeneralAds','canShowPreRoll','canShowBannerUnits','canShowSocialBar','canShowPopunder','canShowNativeBelowPlayer'];
for (const plan of ['base_combo','plus_combo']) {
  test(plan + ' blocks unsolicited ads but allows optional Silver Coin rewards', () => {
    const ads = computeAdEligibility({account:{id:'user',role:'user',adFreeSubscription:{status:'active',planId:plan,expiresAt:new Date(Date.now()+86400000).toISOString()}},authLoading:false,adConfig:{}});
    assert.equal(ads.hasAdFreeAccess,true);
    for(const key of general) assert.equal(ads[key],false,key);
    assert.equal(ads.canShowRewardShortener,true);
  });
}
test('free, guest, auth loading, and expired subscriptions remain distinct', () => {
  const eligibility = (account,authLoading=false) => computeAdEligibility({account,authLoading,adConfig:{}});
  for (const account of [{id:'free'}, {id:'expired',hasAdFreeAccess:true,adFreeSubscription:{status:'active',expiresAt:'2000-01-01'}}]) {
    const ads=eligibility(account);
    for(const key of general) assert.equal(ads[key],true,key);
    assert.equal(ads.canShowRewardShortener,true);
  }
  assert.equal(eligibility(null).canShowRewardShortener,false);
  for(const key of general) assert.equal(eligibility({id:'loading'},true)[key],false,key);
  assert.equal(eligibility({id:'loading'},true).canShowRewardShortener,false);
});

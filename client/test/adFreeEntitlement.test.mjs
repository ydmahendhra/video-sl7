import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdEligibility, computeHasAdFreeAccess } from '../src/utils/adEligibility.js';
const flags=['canShowGeneralAds','canShowPreRoll','canShowBannerUnits','canShowSocialBar','canShowPopunder','canShowNativeBelowPlayer','canShowRewardShortener'];
test('both combo subscriptions suppress every website-controlled ad until expiry, including reward launch',()=>{
  for (const planId of ['base_combo','plus_combo','65acbdef1234567890123456']) {
    const account={id:'member',hasAdFreeAccess:true,adFreeSubscription:{status:'active',planId,expiresAt:new Date(Date.now()+86400000).toISOString()}};
    const paid=computeAdEligibility({account,authLoading:false,adConfig:{}});
    assert.equal(paid.hasAdFreeAccess,true);
    for(const key of flags)assert.equal(paid[key],false,key);
    account.adFreeSubscription.expiresAt=new Date(Date.now()-1).toISOString();
    assert.equal(computeHasAdFreeAccess(account),false);
    const expired=computeAdEligibility({account,authLoading:false,adConfig:{}});
    for(const key of flags)assert.equal(expired[key],true,key);
  }
});
test('free account and unresolved auth are treated separately',()=>{
 const account={id:'free'};
 for(const key of flags)assert.equal(computeAdEligibility({account,authLoading:false,adConfig:{}})[key],true,key);
 for(const key of flags)assert.equal(computeAdEligibility({account,authLoading:true,adConfig:{}})[key],false,key);
});

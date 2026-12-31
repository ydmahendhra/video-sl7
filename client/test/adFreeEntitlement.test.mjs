import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdEligibility, computeHasAdFreeAccess } from '../src/utils/adEligibility.js';
const flags=['canShowGeneralAds','canShowPreRoll','canShowBannerUnits','canShowSocialBar','canShowPopunder','canShowNativeBelowPlayer'];
test('paid and manual admin grants suppress all automatic ads until expiry',()=>{
  for (const planId of ['base_combo','plus_combo','65acbdef1234567890123456','admin_grant']) {
    const account={id:'member',hasAdFreeAccess:true,adFreeSubscription:{status:'active',planId,expiresAt:new Date(Date.now()+86400000).toISOString()}};
    const paid=computeAdEligibility({account,authLoading:false,adConfig:{}});
    assert.equal(paid.hasAdFreeAccess,true);
    for(const key of flags)assert.equal(paid[key],false,key);
    // A voluntarily initiated Silver reward is separate from automatic ads.
    assert.equal(paid.canShowRewardShortener,true);
    account.adFreeSubscription.expiresAt=new Date(Date.now()-1).toISOString();
    assert.equal(computeHasAdFreeAccess(account),false);
    const expired=computeAdEligibility({account,authLoading:false,adConfig:{}});
    for(const key of flags)assert.equal(expired[key],true,key);
  }
});
test('all ordinary accounts, including coin-only admin grants, see ads; pending auth does not',()=>{
 for (const account of [null,{id:'free'},{id:'coin-grant',goldBalance:100},{id:'stale',hasAdFreeAccess:true,adFreeSubscription:{status:'none',expiresAt:null}}]) {
  for(const key of flags)assert.equal(computeAdEligibility({account,authLoading:false,adConfig:{}})[key],true,key);
  for(const key of flags)assert.equal(computeAdEligibility({account,authLoading:true,adConfig:{}})[key],false,key);
 }
});

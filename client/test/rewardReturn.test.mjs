import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rememberRewardReturn, getRewardReturn, clearRewardReturn} from '../src/utils/rewardReturn.js';
function tab() {
  const store = new Map();
  return { sessionStorage: {
    setItem: (k,v)=>store.set(k,v), getItem:k=>store.get(k), removeItem:k=>store.delete(k)
  } };
}
test('reward redirects retain the exact tab session without leaking token into another tab', () => {
  const a=tab(), b=tab();
  rememberRewardReturn(a,{sessionId:'AD-a',token:'signed-a'});
  rememberRewardReturn(b,{sessionId:'AD-b',token:'signed-b'});
  assert.deepEqual(getRewardReturn(a),{sessionId:'AD-a',token:'signed-a'});
  assert.deepEqual(getRewardReturn(b),{sessionId:'AD-b',token:'signed-b'});
  assert.deepEqual(getRewardReturn(a,'AD-b'),{sessionId:'AD-b',token:''});
  clearRewardReturn(a);
  assert.equal(getRewardReturn(a),null);
  assert.equal(getRewardReturn(b).sessionId,'AD-b');
});

import { rememberOpenedReward, forgetOpenedReward } from '../src/utils/rewardReturn.js';
test('new mobile tab recovers exact opened session without storing a signed token in localStorage', () => {
  const data = new Map();
  const shared = { setItem:(k,v)=>data.set(k,v), getItem:k=>data.get(k), removeItem:k=>data.delete(k) };
  const original = {...tab(),localStorage:shared}, returned = {...tab(),localStorage:shared};
  const expiresAt = new Date(Date.now()+60000).toISOString();
  rememberRewardReturn(original,{sessionId:'AD-6',token:'private-signature'});
  rememberOpenedReward(original,{sessionId:'AD-6',accountId:'customer',providerIndex:6,expiresAt,token:'private-signature'});
  assert.deepEqual(getRewardReturn(returned,'','customer'),{sessionId:'AD-6',token:''});
  assert.equal(getRewardReturn(returned,'','another-customer'),null);
  assert.ok(!JSON.stringify([...data.values()]).includes('private-signature'));
  rememberOpenedReward(original,{sessionId:'AD-7',accountId:'customer',providerIndex:7,expiresAt});
  assert.deepEqual(getRewardReturn(returned,'','customer'),{ambiguous:true});
  assert.deepEqual(getRewardReturn(returned,'AD-7','customer'),{sessionId:'AD-7',token:''});
  assert.deepEqual(getRewardReturn(original,'','customer'),{sessionId:'AD-6',token:'private-signature'});
  forgetOpenedReward(original,'AD-7');
  assert.deepEqual(getRewardReturn(returned,'','customer'),{sessionId:'AD-6',token:''});
  clearRewardReturn(returned,'AD-6');
  assert.equal(getRewardReturn(returned,'','customer'),null);
  rememberOpenedReward(original,{sessionId:'AD-stale',accountId:'customer',providerIndex:6,expiresAt:new Date(Date.now()-1)});
  assert.equal(getRewardReturn(returned,'','customer'),null);
});

import {rewardReturnProfileUrl} from '../src/utils/rewardReturn.js';
test('external callback redirects directly to the Silver Coin list with exact callback details', () => {
  const url = new URL(rewardReturnProfileUrl('destination-key','?sid=AD-6&token=not-forwarded'), 'https://example.test');
  assert.equal(url.pathname,'/user');
  assert.equal(url.searchParams.get('coin'),'silver');
  assert.equal(url.searchParams.get('rewardReturnKey'),'destination-key');
  assert.equal(url.searchParams.get('rewardReturnSid'),'AD-6');
  assert.equal(url.searchParams.has('token'),false);
});


import {completeRewardReturn} from '../src/utils/rewardReturn.js';
test('obsolete shortener callback uses the same exact timed visit, not administrator approval; valid or invalid-session returns retain their status', async () => {
  const binding = {sessionId:'AD-original',token:'signed-original'};
  const calls = [];
  let status = 'invalid_destination';
  const api = {
    verifyAdRewardReturn: async (key, value, options) => {
      calls.push(['verify',key,value,options]); return {status};
    },
    completeAdVisit: async value => {
      calls.push(['visit',value]); return {status:'claimed',coinsEarned:1.5,sessionId:value.sessionId};
    },
  };
  assert.deepEqual(await completeRewardReturn(api,'old-key',binding),{status:'claimed',coinsEarned:1.5,sessionId:binding.sessionId});
  assert.deepEqual(calls,[['verify','old-key',binding,{autoClaim:true}],['visit',binding]]);
  for (const next of ['claimed','no_session','invalid_session','too_fast','error']) {
    calls.length=0;status=next;
    assert.deepEqual(await completeRewardReturn(api,'current-key',binding),{status:next});
    assert.equal(calls.length,1);
  }
});

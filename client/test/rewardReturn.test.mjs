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

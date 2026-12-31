import test from 'node:test';
import assert from 'node:assert/strict';
import { retryPublicRead } from '../src/utils/retryPublicRead.js';

test('transient catalog error retries once with backoff and returns recovered response', async () => {
  let calls = 0;
  const delays = [];
  const result = await retryPublicRead(async () => {
    if (++calls === 1) throw Object.assign(Error('temporary'), { status: 503, retryAfterSec: 2 });
    return { heroItems: ['catalog'] };
  }, { delay: async ms => delays.push(ms), random: () => 0 });
  assert.deepEqual(result, { heroItems: ['catalog'] });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [2000]);
});

test('retry is limited to one attempt and does not retry permanent errors', async () => {
  let count = 0;
  const options = { delay: async () => {}, random: () => 0 };
  await assert.rejects(retryPublicRead(async () => {
    count++;
    throw Object.assign(Error('temporary'), { status: 500 });
  }, options), /temporary/);
  assert.equal(count, 2);
  count = 0;
  await assert.rejects(retryPublicRead(async () => {
    count++;
    throw Object.assign(Error('unauthorized'), { status: 401 });
  }, options), /unauthorized/);
  assert.equal(count, 1);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validAdUrl, resolveProviderKey, resolveLaunchMode, sessionMatchesProvider, launchVersion, defaultRewardCooldownMinutes, resolveRewardCooldownMinutes, validRewardCooldownMinutes } = require('../utils/rewardAds');

test('same provider name has independent direct URLs and slot API credentials', () => {
  const env = { AD_SLOT_1_API_KEY: 'first', AD_SLOT_2_API_KEY: 'second', AROLINKS_API_KEY: 'shared' };
  const p = { name: 'AroLinks', slug: 'old-gplinks', shortUrl: 'https://arolinks.example/third', enabled: true };
  assert.equal(resolveProviderKey(p, 1, env), 'first');
  assert.equal(resolveProviderKey(p, 2, env), 'second');
  assert.equal(resolveProviderKey(p, 3, env), 'shared');
  assert.equal(resolveLaunchMode(p, 1, 'first'), 'api');
  assert.equal(resolveLaunchMode(p, 3, 'shared'), 'direct');
  assert.equal(resolveLaunchMode({ ...p, launchMode: 'direct' }, 1, 'first'), 'direct');
  for (const url of ['javascript:alert(1)', 'https://', 'https:example.org', 'https://user:pass@example.org', 'not-a-url']) assert.equal(validAdUrl(url), false);
  assert.equal(validAdUrl(p.shortUrl), true);
  const direct = { ...p, launchMode: 'direct' };
  const started = { status: 'started', launchVersion: launchVersion(direct) };
  assert.equal(sessionMatchesProvider(started, direct), true);
  assert.equal(sessionMatchesProvider(started, { ...direct, shortUrl: 'https://arolinks.example/new' }), false);
  assert.equal(sessionMatchesProvider({ ...started, status: 'verified' }, { ...direct, shortUrl: '' }), true);
});

test('eight reward slots adopt the requested 12h/24h default schedule; a saved override remains authoritative', () => {
  const expected = [720,1440,1440,1440,1440,720,720,720];
  assert.deepEqual(expected.map((_,i)=>defaultRewardCooldownMinutes(i+1)),expected);
  assert.deepEqual(expected.map((_,i)=>resolveRewardCooldownMinutes({cooldownMinutes:720},i+1)),expected);
  assert.equal(resolveRewardCooldownMinutes({cooldownMinutes:180, cooldownScheduleVersion:1},2),180);
  assert.equal(resolveRewardCooldownMinutes({cooldownMinutes:0,cooldownScheduleVersion:1},2),0);
  for(const invalid of ['',null,undefined,'NaN',-1,10081,0.5,true]) assert.equal(validRewardCooldownMinutes(invalid),false);
});

test('admin updates Ad 3 by ID and the next start reads new Mongo configuration despite warm cache', async t => {
  // Use an ephemeral test signing secret; production requires a configured key.
  const prior = process.env.AD_REWARD_SECRET;
  process.env.AD_REWARD_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  t.after(() => { if (prior === undefined) delete process.env.AD_REWARD_SECRET; else process.env.AD_REWARD_SECRET = prior; });
  t.mock.method(require('../utils/cache'), 'invalidateCatalogCache', async () => {});
  const providers = [1,2,3].map(i => ({
    _id: String(i).padStart(24, '0'), name: i === 3 ? 'GPLinks' : 'AroLinks', slug: 'slot-'+i,
    shortUrl: 'https://arolinks.example/old-'+i, launchMode: 'direct', active: true,
    silverReward: i, cooldownMinutes: 720, displayOrder: i,
    async save() {},
  }));
  const sessions = [];
  const cooldownDocs = [];
  const query = value => ({ sort() { return this; }, lean: async () => value, then: (ok, fail) => Promise.resolve(value).then(ok, fail) });
  t.mock.method(require('../models/adminModels'), 'getAdminModels', () => ({
    RewardProvider: { find: () => query(providers), findById: async id => providers.find(p => p._id === id) },
    PaymentConfig: { findOne: () => query({ watchAdDestinationKey: 'destination-key', adDailyLimit: 6 }) },
  }));
  t.mock.method(require('../models/userModels'), 'getUserModels', () => ({
    CoinTransaction: { countDocuments: async () => 0 },
    AdLinkCooldown: { find: () => query(cooldownDocs) },
    AdRewardSession: {
      find: () => query(sessions.filter(s => ['started','verified'].includes(s.status)).slice().reverse()),
      findOne: filter => query(sessions.find(s => s.status === filter.status && s.providerIndex === filter.providerIndex)),
      updateMany: async (filter, update) => { if (filter.providerIndex) for (const s of sessions) if (s.providerIndex === filter.providerIndex && s.status === filter.status) Object.assign(s, update.$set); },
      create: async doc => { sessions.push(doc); return doc; },
    },
  }));
  const coins = require('../routes/coinRoutes');
  const admin = require('../routes/adminRoutes');
  const call = async (router, method, path, body = {}, params = {}, planKey = null) => {
    const route = router.stack.find(l => l.route?.path === path && l.route.methods[method]).route;
    const handler = route.stack.at(-1).handle;
    const res = { code: 200, status(n) { this.code=n; return this; }, json(v) { this.data=v; return this; }, set() {}, cookie() {} };
    await handler({ account: { role: 'user', id: '000000000000000000000009', hasAdFreeAccess: Boolean(planKey), ...(planKey ? {adFreeSubscription:{status:'active',planId:planKey,expiresAt:new Date(Date.now()+86400000)}} : {}) }, body, params, headers: {}, protocol: 'https', get: () => 'example.org' }, res);
    return res;
  };
  const start = (index, planKey) => call(coins, 'post', '/ads/start', { providerIndex: index }, {}, planKey);
  const existing = await start(3);
  assert.equal(existing.code, 201);
  assert.equal(existing.data.watchAdUrl, providers[2].shortUrl);
  // Invalidation intentionally mocked out: a new launch must not depend on it.
  const edited = await call(admin, 'put', '/reward-providers/:id', { name: 'AroLinks', shortUrl: 'https://arolinks.example/new-third', launchMode: 'direct' }, { id: providers[2]._id });
  assert.equal(edited.code, 200);
  const listing = await call(admin, 'get', '/reward-providers');
  assert.deepEqual(listing.data.map(p => p.name), ['AroLinks','AroLinks','AroLinks']);
  assert.deepEqual(listing.data.map(p => p.slot), [1,2,3]);
  assert.equal(listing.data[2].shortUrl, 'https://arolinks.example/new-third');
  assert.deepEqual(listing.data.map(p=>p.cooldownMinutes),[720,1440,1440]);
  const timingChange=await call(admin, 'put', '/reward-providers/:id', {cooldownMinutes: 360}, {id: providers[2]._id});
  assert.equal(timingChange.code,200);
  assert.equal(providers[2].cooldownScheduleVersion,1);
  assert.equal((await call(admin,'get','/reward-providers')).data[2].cooldownMinutes,360);
  assert.equal((await call(admin,'put','/reward-providers/:id',{cooldownMinutes:-1},{id:providers[2]._id})).code,400);
  assert.equal(providers[2].cooldownMinutes,360);
  cooldownDocs.push({providerIndex:3,lastClaimedAt:new Date(),cooldownUntil:new Date(Date.now()+600000)});
  assert.equal((await start(3)).code,429);
  const locked=await call(coins,'get','/ads/config');
  assert.equal(locked.data.links[2].available,false);
  assert.ok(locked.data.links[2].cooldownRemainingSec>0);
  cooldownDocs[0].cooldownUntil=new Date(Date.now()-10);
  const unlocked=await call(coins,'get','/ads/config');
  assert.equal(unlocked.data.links[2].available,true);
  assert.equal(unlocked.data.links[2].cooldownRemainingSec,0);
  const config = await call(coins, 'get', '/ads/config');
  assert.equal(config.data.links[2].activeSession, null);
  assert.equal(config.data.links[2].cooldownMinutes,360);
  const active = await call(coins, 'get', '/ads/active');
  assert.equal(active.data.sessionsByProvider[3], null);
  const updated = await start(3);
  assert.equal(updated.data.watchAdUrl, 'https://arolinks.example/new-third');
  assert.equal(updated.data.rewardCoins, 3);
  assert.equal(sessions[0].status, 'expired');
  assert.equal(sessions[1].tokenHash.length, 64);
  assert.equal(sessions[1].status, 'started');
  // Paid users may intentionally start a reward session, with the same
  // signed-session flow as a free user (not an automatic coin grant).
  const baseCombo = await start(1, 'base_combo');
  assert.equal(baseCombo.code, 201);
  assert.equal(baseCombo.data.watchAdUrl, 'https://arolinks.example/old-1');
  const plusCombo = await start(2, 'plus_combo');
  assert.equal(plusCombo.code, 201);
  assert.equal(plusCombo.data.watchAdUrl, 'https://arolinks.example/old-2');
  assert.equal(sessions.find(s=>s.sessionId===baseCombo.data.sessionId).status,'started');
  assert.equal(sessions.find(s=>s.sessionId===plusCombo.data.sessionId).status,'started');
  const poll = await call(coins, 'get', '/ads/active');
  assert.equal(poll.data.sessionsByProvider[3].activeStepUrl, 'https://arolinks.example/new-third');
  assert.equal(poll.data.sessionsByProvider[3].token, '');
  const invalid = await call(admin, 'put', '/reward-providers/:id', { shortUrl: 'javascript:alert(1)' }, { id: providers[2]._id });
  assert.equal(invalid.code, 400);
  assert.equal(providers[2].shortUrl, 'https://arolinks.example/new-third');

  // API generation remains available and polling must keep the generated URL.
  providers[0].launchMode = 'api';
  providers[0].apiKey = 'local-test-key';
  t.mock.method(global, 'fetch', async url => {
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('api'), 'local-test-key');
    const destination = new URL(parsed.searchParams.get('url'));
    assert.match(destination.pathname, /watch-ad-complete\/destination-key$/);
    assert.match(destination.searchParams.get('sid'), /^AD-/);
    return { ok: true, json: async () => ({ shortenedUrl: 'https://arolinks.example/generated' }) };
  });
  const generated = await start(1);
  assert.equal(generated.data.activeStepUrl, 'https://arolinks.example/generated');
  const generatedPoll = await call(coins, 'get', '/ads/active');
  assert.equal(generatedPoll.data.sessionsByProvider[1].activeStepUrl, generated.data.activeStepUrl);

  const pending = sessions.find(s => s.sessionId === updated.data.sessionId);
  pending.status = 'verified';
  pending.verificationMethod = 'destination_return';
  pending.verifiedAt = new Date();
  pending.steps[0].status = 'verified';
  pending.steps[0].verificationMethod = 'destination_return';
  providers[2].shortUrl = 'https://arolinks.example/another';
  const verified = await start(3);
  assert.equal(verified.code, 200);
  assert.equal(verified.data.sessionId, pending.sessionId);
  assert.equal(verified.data.verified, true);
  assert.equal(verified.data.rewardCoins, 3);
  assert.equal(verified.data.activeStepUrl, '');
});


test('destination initialization is stable across concurrent reads and settings saves; legacy URL validation is strict', async () => {
  const {ensureRewardDestination, parseLegacyReturnUrl, isKnownDestinationKey, destinationKeysEqual} = require('../utils/rewardAds');
  let doc = {key:'default',watchAdDestinationKey:''};
  const clone = () => structuredClone(doc);
  const model = {
    findOne: () => ({lean:async()=>clone()}),
    findOneAndUpdate: (filter,update,opts) => ({lean:async()=>{
      // Simulated atomic compare-and-set. Concurrent callers read stale empty
      // values, but only one can install the new key.
      if (filter.$or && doc.watchAdDestinationKey) return null;
      if (update.$set?.watchAdDestinationKey) doc.watchAdDestinationKey=update.$set.watchAdDestinationKey;
      return clone();
    }}),
  };
  const snapshots = Array.from({length:8},clone);
  const results = await Promise.all(snapshots.map(snapshot=>ensureRewardDestination(model,snapshot)));
  assert.match(doc.watchAdDestinationKey,/^[0-9a-f]{32}$/);
  assert.ok(results.every(result=>result.watchAdDestinationKey===doc.watchAdDestinationKey));
  const old = 'A'.repeat(32);
  assert.equal(parseLegacyReturnUrl('https://www.donghuatamil.site/watch-ad-complete/'+old),'a'.repeat(32));
  assert.equal(parseLegacyReturnUrl('https://nowshort.com/jbEY'),'');
  assert.equal(parseLegacyReturnUrl('https://www.donghuatamil.site.evil.test/watch-ad-complete/'+old),'');
  assert.equal(parseLegacyReturnUrl('https://www.donghuatamil.site/watch-ad-complete/any-string'),'');
  assert.equal(destinationKeysEqual(old,old.toLowerCase()),true);
  assert.equal(isKnownDestinationKey(old,{watchAdDestinationKey:doc.watchAdDestinationKey,watchAdPreviousDestinationKeys:[old.toLowerCase()]}),true);
  assert.equal(isKnownDestinationKey('z'.repeat(32),{watchAdDestinationKey:doc.watchAdDestinationKey,watchAdPreviousDestinationKeys:[old]}),false);
});

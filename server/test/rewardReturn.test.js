const {test} = require('node:test');
const assert = require('node:assert/strict');

test('free and Ad-Free users verify their exact ad tab and earn Silver once; failed credits remain claimable', async t => {
  const old = process.env.AD_REWARD_SECRET;
  process.env.AD_REWARD_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  t.after(() => { if (old === undefined) delete process.env.AD_REWARD_SECRET; else process.env.AD_REWARD_SECRET = old; });
  const query = value => ({ sort(){return this;}, limit(){return this;}, session(){return this;}, lean:async()=>value, then(ok,fail){return Promise.resolve(value).then(ok,fail);} });
  const sessions = [];
  const ledger = [];
  const wallet = new Map();
  const cooldowns = new Map();
  let failCredit = false;
  function match(obj, filter) {
    return obj && Object.entries(filter).every(([k,v]) => {
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        if (v.$gt !== undefined) return obj[k] > v.$gt;
        if (v.$in) return v.$in.includes(obj[k]);
      }
      return String(obj[k]) === String(v);
    });
  }
  function apply(obj, set) {
    for (const [key,value] of Object.entries(set || {})) {
      const parts = key.split('.');
      const tail = parts.pop();
      let node = obj;
      for (const p of parts) node = node[p];
      node[tail] = value;
    }
    return obj;
  }
  const dbSession = {mock:true};
  const db = { async transaction(fn) {
    const prior = structuredClone({sessions, ledger, wallet, cooldowns});
    try { return await fn(dbSession); } catch (err) {
      sessions.splice(0,sessions.length,...prior.sessions); ledger.splice(0, ledger.length,...prior.ledger);
      wallet.clear(); for (const [k,v] of prior.wallet) wallet.set(k,v);
      cooldowns.clear(); for (const [k,v] of prior.cooldowns) cooldowns.set(k,v);
      throw err;
    }
  }};
  const models = {
    AdRewardSession: {
      db,
      findOne: filter => query(sessions.find(s=>match(s, filter))),
      find: filter => query(sessions.filter(s=>match(s,filter))),
      findOneAndUpdate: async (filter, update, opts) => {
        const s = sessions.find(s=>match(s,filter));
        if (!s) return null;
        if (update.$set.status === 'claimed') assert.equal(opts.session,dbSession);
        return apply(s,update.$set);
      },
      updateOne: async (filter, update) => {
        const s = sessions.find(s=>match(s,filter));
        if (!s) return {modifiedCount:0};
        apply(s,update.$set); return {modifiedCount:1};
      },
    },
    CoinTransaction: {
      countDocuments: (filter)=>query(ledger.filter(x=>x.userId===filter.userId).length),
      create: async (docs,opts) => {
        assert.equal(opts.session,dbSession);
        if (failCredit) throw Error('simulated wallet log failure');
        const tx={...docs[0],_id:'tx-'+ledger.length}; ledger.push(tx); return [tx];
      },
    },
    User: { findByIdAndUpdate: async (id,update,opts) => {
      assert.equal(opts.session, dbSession);
      const w=wallet.get(id)||{silverBalance:0,totalSilverEarned:0};
      for(const [k,v] of Object.entries(update.$inc)) w[k]=(w[k]||0)+v;
      wallet.set(id,w);return w;
    }},
    AdLinkCooldown: {
      findOne: ({userId,providerIndex})=>query(cooldowns.get(userId+':'+providerIndex)),
      findOneAndUpdate: async ({userId,providerIndex},update,opts)=>{
        assert.equal(opts.session,dbSession);
        cooldowns.set(userId+':'+providerIndex,update.$set);return update.$set;
      },
    },
  };
  t.mock.method(require('../models/userModels'),'getUserModels',()=>models);
  const configDoc = {watchAdDestinationKey:'test-destination',adDailyLimit:6,watchAdShortUrl1:'https://example.test/a',watchAdShortUrl2:'https://example.test/b',watchAdPreviousDestinationKeys:[]};
  const providers = [];
  t.mock.method(require('../models/adminModels'),'getAdminModels',()=>({
    PaymentConfig:{findOne:()=>query(configDoc)},
    RewardProvider:{find:()=>query(providers)},
  }));
  t.mock.method(require('../middleware/auth'), 'resolveAccountFromReq', async req => req.account || null);
  const coinService = require('../utils/coinService');
  const router=require('../routes/coinRoutes');
  async function call(method,path,{account,body={},query={},cookies={}}={}){
    const route=router.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route;
    const res={code:200,status(n){this.code=n;return this;},json(v){this.data=v;return this;},set(){},clearCookie(name){this.cleared=name;}};
    await route.stack.at(-1).handle({method:method.toUpperCase(),account,body,query,cookies,headers:{}},res);
    return res;
  }
  function seed(userId,idx,elapsed=60000){
    const sessionId='AD-test-'+userId+'-'+idx;
    const token=coinService.signAdSessionToken(sessionId,userId);
    const start=new Date(Date.now()-elapsed);
    sessions.push({_id:sessionId,sessionId,userId,providerIndex:idx,tokenHash:coinService.hashValue(token),
      status:'started',rewardCoins:5,minWatchSeconds:15,startedAt:start,expiresAt:new Date(Date.now()+600000),
      steps:[{status:'active',providerIndex:idx,stepNumber:1,startedAt:start}]});
    return {sessionId,token};
  }
  for(const paid of [false,true]){
    const account={id:paid?'paid-test':'free-test',role:'user',hasAdFreeAccess:paid};
    const first=seed(account.id,1);
    const second=seed(account.id,2);
    const cookies={donghua_ad_session:second.sessionId+'.'+second.token};
    const verified=await call('post','/ads/verify-return',{account,body:first,query:{key:'test-destination',mode:'json'},cookies});
    assert.equal(verified.data.status,'verified');
    assert.equal(verified.data.providerIndex,1);
    assert.equal(verified.cleared,undefined);
    assert.equal(sessions.find(s=>s.sessionId===second.sessionId).status,'started');
    assert.equal(sessions.find(s=>s.sessionId===first.sessionId).steps[0].status,'verified');
    failCredit=paid;
    if(paid){
      const failure=await call('post','/ads/claim',{account,body:first});
      assert.equal(failure.code,500);
      assert.equal(sessions.find(s=>s.sessionId===first.sessionId).status,'verified');
      assert.equal(wallet.get(account.id),undefined);
      failCredit=false;
    }
    const claimed=await call('post','/ads/claim',{account,body:first});
    assert.equal(claimed.code,200);
    assert.equal(claimed.data.coinsEarned,5);
    assert.equal(wallet.get(account.id).silverBalance,5);
    const duplicate=await call('post','/ads/claim',{account,body:first});
    assert.equal(duplicate.code,409);
    assert.equal(wallet.get(account.id).silverBalance,5);
  }
  const early=seed('paid-test',3,0);
  const rejected=await call('post','/ads/verify-return',{body:early,query:{key:'test-destination',mode:'json'}});
  assert.equal(rejected.data.status,'too_fast');
  assert.equal((await call('post','/ads/claim',{account:{id:'paid-test',role:'user'},body:early})).code,403);
  // NowShort opens its final destination in a *new tab*. The browser can
  // supply the remembered session ID; only the authenticated owner may verify
  // it. A stale cookie from another provider must not choose that session.
  const mobile = {id:'mobile-owner', role:'user', hasAdFreeAccess:true};
  const mobileAd = seed(mobile.id,6);
  const wrongAd = seed(mobile.id,7);
  const foreignCookie = {donghua_ad_session:wrongAd.sessionId+'.'+wrongAd.token};
  const badKey = await call('post','/ads/verify-return',{account:mobile,body:{sessionId:mobileAd.sessionId},query:{key:'obsolete-key'},cookies:foreignCookie});
  assert.equal(badKey.data.status,'invalid_destination');
  assert.equal(badKey.data.returnProtocol,6);
  assert.equal(sessions.find(s=>s.sessionId===mobileAd.sessionId).status,'started');
  const foreign = await call('post','/ads/verify-return',{account:{id:'other',role:'user'},body:{sessionId:mobileAd.sessionId},query:{key:'test-destination'}});
  assert.equal(foreign.data.status,'no_session');
  const ambiguous = await call('get','/ads/verify-return',{account:mobile,query:{key:'test-destination',mode:'json'}});
  assert.equal(ambiguous.data.status,'ambiguous_session');
  const recovered = await call('post','/ads/verify-return',{account:mobile,body:{sessionId:mobileAd.sessionId},query:{key:'test-destination'},cookies:foreignCookie});
  assert.equal(recovered.data.status,'verified');
  assert.equal(recovered.data.providerIndex,6);
  assert.equal(sessions.find(s=>s.sessionId===wrongAd.sessionId).status,'started');
  assert.equal(recovered.cleared,undefined);
  // Retry a genuine callback after a lost response; idempotent, no duplicate.
  const retried = await call('post','/ads/verify-return',{account:mobile,body:{sessionId:mobileAd.sessionId},query:{key:'test-destination'},cookies:foreignCookie});
  assert.equal(retried.data.status,'verified');
  const claimToken = coinService.signVerifiedClaimToken(mobileAd.sessionId,mobile.id,sessions.find(s=>s.sessionId===mobileAd.sessionId).verifiedAt.getTime());
  const mobileClaim = await call('post','/ads/claim',{account:mobile,body:{sessionId:mobileAd.sessionId,token:claimToken}});
  assert.equal(mobileClaim.code,200);
  assert.equal(wallet.get(mobile.id).silverBalance,5);
  assert.equal((await call('post','/ads/claim',{account:mobile,body:{sessionId:mobileAd.sessionId,token:claimToken}})).code,409);
  assert.equal(wallet.get(mobile.id).silverBalance,5);
  assert.equal(ledger.length,3);

  // Automatic reward on the valid callback, no manual Claim click.
  // Reward amounts are the immutable values saved from the admin's offer
  // when the exact ad session was started (including fractional Silver).
  for (const paid of [false,true]) {
    const account = { id: paid ? 'auto-paid' : 'auto-free', role:'user', hasAdFreeAccess:paid };
    const exact = seed(account.id,6);
    const other = seed(account.id,7);
    sessions.find(s=>s.sessionId===exact.sessionId).rewardCoins=1.5;
    sessions.find(s=>s.sessionId===other.sessionId).rewardCoins=3;
    const query = {key:'test-destination', mode:'json'};
    const body = {sessionId:exact.sessionId, autoClaim:true};
    const wrongAccount = await call('post','/ads/verify-return',{account:{id:'wrong-account',role:'user'},body:{...exact,autoClaim:true},query});
    assert.equal(wrongAccount.data.status,'no_session');
    const anonymous = await call('post','/ads/verify-return',{body:{...exact,autoClaim:true},query});
    assert.equal(anonymous.data.status,'no_session');
    const invalid = await call('post','/ads/verify-return',{account,body,query:{key:'old-key'}});
    assert.equal(invalid.data.status,'invalid_destination');
    assert.equal(wallet.has(account.id),false);

    failCredit=paid;
    if (paid) {
      const failed = await call('post','/ads/verify-return',{account,body,query});
      assert.equal(failed.data.status,'error');
      assert.equal(failed.data.claimPending,true);
      assert.equal(sessions.find(s=>s.sessionId===exact.sessionId).status,'verified');
      assert.equal(wallet.has(account.id),false);
      failCredit=false;
    }
    const success = await call('post','/ads/verify-return',{account,body,query});
    assert.equal(success.data.status,'claimed');
    assert.equal(success.data.providerIndex,6);
    assert.equal(success.data.coinsEarned,1.5);
    assert.equal(success.data.silverBalance,1.5);
    assert.equal(wallet.get(account.id).silverBalance,1.5);
    assert.equal(sessions.find(s=>s.sessionId===other.sessionId).status,'started');
    assert.equal(sessions.find(s=>s.sessionId===exact.sessionId).steps[0].status,'claimed');
    assert.equal(cooldowns.get(account.id+':6').lastSessionId,exact.sessionId);
    const replay = await call('post','/ads/verify-return',{account,body,query});
    assert.equal(replay.data.status,'claimed');
    assert.equal(replay.data.alreadyClaimed,true);
    assert.equal(wallet.get(account.id).silverBalance,1.5);
    assert.equal(ledger.filter(x=>x.userId===account.id).length,1);
    const short = seed(account.id,8,0);
    const premature = await call('post','/ads/verify-return',{account,body:{...short,autoClaim:true},query});
    assert.equal(premature.data.status,'too_fast');
    assert.equal(wallet.get(account.id).silverBalance,1.5);
  }
  assert.equal(ledger.length,5);

  // A legacy URL is accepted only after the administrator approves that
  // exact destination for the existing direct provider. Unknown URLs cannot
  // auto-claim, even when the browser has a valid session.
  const oldKey = 'a'.repeat(32);
  const unknownKey = 'b'.repeat(32);
  providers.push(
    {_id:'provider-one',name:'NowShort',slug:'one',shortUrl:'https://example.test/nowshort',active:true,launchMode:'direct',legacyReturnKey:oldKey,silverReward:1.5},
    {_id:'provider-two',name:'Other',slug:'two',shortUrl:'https://example.test/other',active:true,launchMode:'direct',silverReward:3}
  );
  const {launchVersion} = require('../utils/rewardAds');
  const owner = {id:'legacy-owner',role:'user'};
  const intended = seed(owner.id,1);
  const unrelated = seed(owner.id,2);
  const ownSession = sessions.find(s=>s.sessionId===intended.sessionId);
  const otherSession = sessions.find(s=>s.sessionId===unrelated.sessionId);
  Object.assign(ownSession,{providerId:'provider-one',rewardCoins:1.5,launchVersion:launchVersion({id:'provider-one',shortUrl:providers[0].shortUrl,launchMode:'direct'})});
  Object.assign(otherSession,{providerId:'provider-two',rewardCoins:3,launchVersion:launchVersion({id:'provider-two',shortUrl:providers[1].shortUrl,launchMode:'direct'})});
  const cb = (item,key,account=owner)=>call('post','/ads/verify-return',{account,body:{sessionId:item.sessionId,autoClaim:true},query:{key,mode:'json'}});
  assert.equal((await cb(intended,unknownKey)).data.status,'invalid_destination');
  assert.equal(ownSession.status,'started');
  assert.match(ownSession.rejectionReason,/Unrecognized destination \(not verified\)/);
  assert.equal((await cb(unrelated,oldKey)).data.status,'invalid_destination');
  assert.equal(otherSession.status,'started');
  assert.equal(wallet.has(owner.id),false);
  const recovery = await cb(intended,oldKey.toUpperCase());
  assert.equal(recovery.data.status,'claimed');
  assert.equal(recovery.data.coinsEarned,1.5);
  assert.equal(wallet.get(owner.id).silverBalance,1.5);
  assert.equal(otherSession.status,'started');
  assert.equal(ownSession.rejectionReason,'');
  assert.equal((await cb(intended,oldKey)).data.alreadyClaimed,true);
  assert.equal(wallet.get(owner.id).silverBalance,1.5);
  // A deliberately regenerated destination retains only its actual
  // previously issued keys, while an arbitrary new key stays rejected.
  configDoc.watchAdPreviousDestinationKeys=['c'.repeat(32)];
  const previous = await cb(unrelated,'c'.repeat(32));
  assert.equal(previous.data.status,'claimed');
  assert.equal(previous.data.coinsEarned,3);
  assert.equal(wallet.get(owner.id).silverBalance,4.5);
  // No provider API, postback or approved legacy key is needed for the
  // site's own timed link visit reward. The strict provider callback route
  // still rejects unrecognized keys and does not mislabel these as views.
  const bindVisit = (account, idx, elapsed = 60_000) => {
    const binding = seed(account.id, idx, elapsed);
    const session = sessions.find(s => s.sessionId === binding.sessionId);
    const provider = providers[idx - 1];
    Object.assign(session, {
      providerId: provider._id, rewardCoins: provider.silverReward,
      launchVersion: launchVersion({id:provider._id, shortUrl:provider.shortUrl, launchMode:provider.launchMode}),
    });
    session.steps[0].shortUrl = provider.shortUrl;
    return { binding, session };
  };
  const visit = (account, body={}) => call('post','/ads/complete-visit',{account,body});
  for(const paid of [false,true]){
    const account={id:paid?'visit-paid':'visit-free',role:'user',hasAdFreeAccess:paid};
    const direct=bindVisit(account,1,0);
    const other=bindVisit(account,2);
    assert.equal((await visit(undefined,direct.binding)).data.status,'no_session');
    assert.equal((await visit({id:'stranger',role:'user'},direct.binding)).data.status,'no_session');
    assert.equal((await visit(account,{sessionId:direct.binding.sessionId,token:'forged'})).data.status,'invalid_session');
    assert.equal((await visit(account)).data.status,'ambiguous_session');
    assert.equal((await visit(account,direct.binding)).data.status,'waiting');
    assert.equal(direct.session.status,'started');
    assert.equal(wallet.has(account.id),false);
    // Simulate the admin's configured duration passing, not real ad traffic.
    direct.session.startedAt=new Date(Date.now()-60_000);
    direct.session.steps[0].startedAt=direct.session.startedAt;
    const invalid=await cb(direct.binding,unknownKey,account);
    assert.equal(invalid.data.status,'invalid_destination');
    assert.equal(wallet.has(account.id),false);
    if(paid){
      failCredit=true;
      const failed=await visit(account,direct.binding);
      assert.equal(failed.data.status,'error');
      assert.equal(failed.data.claimPending,true);
      assert.equal(sessions.find(s=>s.sessionId===direct.binding.sessionId).status,'verified');
      assert.equal(wallet.has(account.id),false);
      failCredit=false;
    }
    const credited=await visit(account,{sessionId:direct.binding.sessionId});
    assert.equal(credited.data.status,'claimed');
    assert.equal(credited.data.coinsEarned,1.5);
    assert.equal(credited.data.silverBalance,1.5);
    assert.equal(credited.data.cooldownMinutes,720);
    assert.equal(credited.data.cooldownRemainingSec,12*3600);
    const firstCooldown=cooldowns.get(account.id+':1');
    assert.equal(firstCooldown.cooldownUntil.getTime()-firstCooldown.lastClaimedAt.getTime(),12*3600*1000);
    assert.equal(sessions.find(s=>s.sessionId===direct.binding.sessionId).verificationMethod,'timed_visit');
    assert.equal(sessions.find(s=>s.sessionId===other.binding.sessionId).status,'started');
    assert.match(ledger.find(x=>x.userId===account.id).description,/timed visit/);
    assert.equal((await visit(account,direct.binding)).data.alreadyClaimed,true);
    assert.equal(wallet.get(account.id).silverBalance,1.5);
    // New tab / no callback data: one exact pending link, same authenticated user.
    const unique=await visit(account);
    assert.equal(unique.data.status,'claimed');
    assert.equal(unique.data.providerIndex,2);
    assert.equal(unique.data.cooldownMinutes,1440);
    assert.equal(unique.data.cooldownRemainingSec,24*3600);
    const secondCooldown=cooldowns.get(account.id+':2');
    assert.equal(secondCooldown.cooldownUntil.getTime()-secondCooldown.lastClaimedAt.getTime(),24*3600*1000);
    assert.equal(wallet.get(account.id).silverBalance,4.5);
  }
  const pausedAccount={id:'paused-visit',role:'user'};
  const paused=bindVisit(pausedAccount,1);
  providers[0].active=false;
  assert.equal((await visit(pausedAccount,paused.binding)).data.status,'visit_unavailable');
  providers[0].active=true;
  const originalUrl=providers[0].shortUrl;
  providers[0].shortUrl='https://example.test/replacement';
  assert.equal((await visit(pausedAccount,paused.binding)).data.status,'visit_unavailable');
  providers[0].shortUrl=originalUrl;
  configDoc.adsEnabled=false;
  assert.equal((await visit(pausedAccount,paused.binding)).data.status,'visit_unavailable');
  configDoc.adsEnabled=true;
  assert.equal(wallet.has(pausedAccount.id),false);
  paused.session.expiresAt=new Date(Date.now()-1000);
  assert.equal((await visit(pausedAccount,paused.binding)).data.status,'expired');
  assert.equal(wallet.has(pausedAccount.id),false);
  const limit={id:'limited-visit',role:'user'};
  const limited=bindVisit(limit,1);
  configDoc.adDailyLimit=1;
  ledger.push({userId:limit.id});
  const denied=await visit(limit,limited.binding);
  assert.equal(denied.data.status,'verified');
  assert.match(denied.data.claimError,/Daily ad reward limit/);
  assert.equal(wallet.has(limit.id),false);
  configDoc.adDailyLimit=6;
  const cd={id:'cooldown-visit',role:'user'};
  const cooling=bindVisit(cd,1);
  cooldowns.set(cd.id+':1',{cooldownUntil:new Date(Date.now()+60000)});
  const coolingResult=await visit(cd,cooling.binding);
  assert.equal(coolingResult.data.status,'verified');
  assert.match(coolingResult.data.claimError,/cooldown/);
  assert.equal(wallet.has(cd.id),false);
  // The no-session endpoint cannot grant a reward just for being signed in.
  assert.equal((await visit({id:'no-visit',role:'user'})).data.status,'no_session');

});

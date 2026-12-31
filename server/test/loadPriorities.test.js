const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

test('payment and auth retain reserved capacity before watch playback and optional Drive transfers', () => {
  const { classifyRequestPriority, priorityTrafficMiddleware, getTrafficStats } = require('../middleware/priorityTraffic');
  const priority = originalUrl => classifyRequestPriority({originalUrl});
  for(const route of ['/api/create-order','/api/verify-payment','/api/coins/live-gold-test/start','/api/coins/live-gold-test/recover','/api/coins/razorpay/live-test-webhook','/api/coins/wallet','/api/auth/login','/api/coins/ads/verify-return?provider=1']) assert.equal(priority(route),1,route);
  assert.equal(priority('/api/watch/movie/example'),2);
  assert.equal(priority('/api/watch/track'),3);
  assert.equal(priority('/api/media/stream/example'),3);
  assert.equal(priority('/api/episodes/id/drive?quality=720p'),3);
  const run = originalUrl => {
    const res=new EventEmitter();res.code=200;res.set=()=>res;res.status=n=>{res.code=n;return res;};res.json=body=>{res.body=body;return res;};
    priorityTrafficMiddleware({originalUrl},res,()=>{res.accepted=true;});return res;
  };
  const active=Array.from({length:90},()=>run('/api/media/stream/example'));
  assert.ok(active.every(r=>r.accepted));
  assert.equal(run('/api/media/stream/example').code,503);
  assert.equal(run('/api/admin/performance').code,503);
  assert.equal(run('/api/watch/track').code,202);
  const interactive=run('/api/watch/example'),payment=run('/api/coins/live-gold-test/start');
  assert.ok(interactive.accepted&&payment.accepted);
  for(const res of [...active,interactive,payment]){res.emit('finish');res.emit('close');}
  assert.equal(getTrafficStats().inflightTotal,0);
});

test('1000 identical Rumble embed requests are coalesced into one upstream call',async t=>{
  let calls=0;
  t.mock.method(global,'fetch',async()=>{
    calls++;return Response.json({html:'<iframe src="https://rumble.com/embed/vsample/?pub=test"></iframe>'});
  });
  const {resolveRumbleEmbed}=require('../utils/rumble');
  const url='https://rumble.com/vsample-mock-video.html';
  const results=await Promise.all(Array.from({length:1000},()=>resolveRumbleEmbed(url)));
  assert.equal(calls,1);assert.ok(results.every(r=>r.ok&&r.embedUrl==='https://rumble.com/embed/vsample/?pub=test'));
  assert.equal((await resolveRumbleEmbed(url)).embedUrl,results[0].embedUrl);assert.equal(calls,1);
  assert.equal((await resolveRumbleEmbed(url,'https://rumble.com/embed/vsample?pub=test')).embedUrl,'https://rumble.com/embed/vsample/?pub=test');
  assert.equal(calls,1);
});

test('initialized production skips repeated legacy setup and admin password hashing',async t=>{
  const env=process.env;process.env={...env,NODE_ENV:'production',ALLOW_SAMPLE_SEED:'false',BOOTSTRAP_ADMIN_ON_STARTUP:'false',ADMIN_MOBILE:'mock',ADMIN_PASSWORD:'mock'};
  t.after(()=>{process.env=env;});
  let markerChecks=0;
  t.mock.method(require('../models/adminModels'),'getAdminModels',()=>({CatalogMeta:{exists:async()=>{markerChecks++;return true;}},
    Admin:{exists:async()=>{throw Error('Unnecessary admin query');}}}));
  const {ensureSeedData}=require('../scripts/seed');
  await ensureSeedData();assert.equal(markerChecks,1);
});

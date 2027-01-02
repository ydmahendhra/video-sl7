const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

test('hosted page: orders uniquely mapped to authenticated users, fail closed, signed capture is atomic and idempotent', async t => {
  const env = process.env;
  process.env = { ...env, VERCEL_ENV: 'production', RAZORPAY_LIVE_TEST_ENABLED: 'true',
    RAZORPAY_LIVE_TEST_ACCESS: 'page', RAZORPAY_LIVE_PAGE_READY: 'true',
    RAZORPAY_LIVE_TEST_ACCOUNT_ID: 'acc_mock', RAZORPAY_LIVE_TEST_KEY_ID: 'rzp_live_mock',
    RAZORPAY_LIVE_TEST_KEY_SECRET: 'key', RAZORPAY_LIVE_TEST_WEBHOOK_SECRET: 'hook', RAZORPAY_WEBHOOK_SECRET: 'other' };
  t.after(() => { process.env = env; });
  const users = ['123456789012345678901234','223456789012345678901234','323456789012345678901234'];
  const orders = new Map(), actual = new Map(), balances = new Map(users.map(id=>[id,{ goldBalance:0, coinBalance:0, totalGoldPurchased:0 }])), ledger=[], subscriptions=[];
  const session = {};
  const matches = (o, q) => Object.entries(q).every(([k,v]) => k === 'refunds.paymentId' ? true :
    v instanceof RegExp ? v.test(o[k]) : v?.$in ? v.$in.includes(o[k]) : v?.$gte ? o[k] >= v.$gte : o[k] === v);
  const query = rows => ({sort(){return this;}, lean:async()=>rows.at(-1) ? {...rows.at(-1)} : null});
  let leaseDoc, listItems = [], listCalls = 0;
  const state = {
    async updateOne(q,u,o) {
      if (o?.upsert) {
        if (leaseDoc && leaseDoc.nextAt > q.nextAt.$lte) throw Object.assign(new Error('locked'),{code:11000});
        leaseDoc={...(leaseDoc||{_id:q._id}),...u.$set};
        return {matchedCount:1};
      }
      if (leaseDoc?.lease===q.lease) {Object.assign(leaseDoc,u.$set);delete leaseDoc.lease;}
      return {matchedCount:1};
    },
    async findOne(q) { return leaseDoc?.lease===q.lease ? {...leaseDoc} : null; }
  };
  const Purchase = {
    db:{transaction:fn=>fn(session),collection:name=>{assert.equal(name,'livePaymentRecovery');return state;}},
    create:async doc=>{const o={...doc,_id:doc.orderId,gatewayOrderId:'',gatewayPaymentId:'',createdAt:new Date()}; orders.set(o._id,o);return o;},
    findOne:q=>query([...orders.values()].filter(o=>matches(o,q))),
    findById:id=>query([orders.get(id)]),
    updateOne:async(q,{$set})=>{const row=[...orders.values()].find(o=>matches(o,q));if(row)Object.assign(row,$set);return {matchedCount:row?1:0};},
    findOneAndUpdate:async(q,{$set},opts)=>{assert.equal(opts.session,session);const o=[...orders.values()].find(o=>matches(o,q));if(!o)return null;return Object.assign(o,$set);}
  };
  t.mock.method(require('../models/userModels'),'getUserModels',()=>({CoinPurchase:Purchase,
    User:{findById:id=>({select(){return this;},session(){return this;},lean:async()=>balances.get(id)}),
      findByIdAndUpdate:async(id,{$inc,$set},opts)=>{assert.equal(opts.session,session);const u=balances.get(id);for(const [k,v] of Object.entries($inc||{}))u[k]=(u[k]||0)+v;Object.assign(u,$set||{});return u;}},
    Subscription:{create:async(rows,opts)=>{assert.equal(opts.session,session);subscriptions.push(...rows);return rows;}},
    CoinTransaction:{create:async(rows,opts)=>{assert.equal(opts.session,session);ledger.push(...rows);return rows;}}
  }));
  t.mock.method(require('../config/db'),'connectDatabases',async()=>{});
  t.mock.method(global,'fetch',async(url,opts)=>{assert.equal(opts.headers.Authorization,'Basic '+Buffer.from('rzp_live_mock:key').toString('base64'));const path=url.split('/').at(-1);if(path.startsWith('payments?')){listCalls++;return {ok:true,json:async()=>({items:structuredClone(listItems)})};}const v=actual.get(path);return {ok:!!v,json:async()=>structuredClone(v)};});
  const service=require('../utils/liveGoldCheckout');
  const page=require('../utils/liveGoldPage');
  const response=()=>({code:200,locals:{},set(){},status(n){this.code=n;return this;},json(body){this.body=body;return this;}});
  const start=async(id,planKey='gold_pack')=>{const res=response();await service.start({account:id?{id,role:'user'}:undefined,body:{userId:users[2],amount:1,planKey}},res);return res;};
  assert.equal((await start()).code,403);
  process.env.RAZORPAY_LIVE_PAGE_READY='false';
  assert.equal((await start(users[0])).code,403);
  process.env.RAZORPAY_LIVE_PAGE_READY='true';
  process.env.RAZORPAY_LIVE_TEST_ACCESS='https://rzp.io/rzp/donghuatamil-50-gold-coins';
  assert.equal(service.configuration().access,'page');
  assert.equal(service.pageReadiness(process.env,{id:users[0],role:'user'}),'');
  const status = response();
  await service.status({account:{id:users[0],role:'user'}}, status);
  assert.equal(status.body.page,true);
  assert.equal(status.body.eligible,true);
  assert.equal(service.accessMode({RAZORPAY_LIVE_TEST_ACCESS:'https://rzp.io/rzp/different'}),'https://rzp.io/rzp/different');
  assert.equal(service.pageReadiness({...process.env,RAZORPAY_LIVE_TEST_WEBHOOK_SECRET:''},{id:users[0],role:'user'}),'live-webhook-secret-missing');
  assert.equal(service.pageReadiness({...process.env,VERCEL_ENV:'preview'},{id:users[0],role:'user'}),'production-only');
  assert.equal(service.pageReadiness({...process.env,RAZORPAY_LIVE_TEST_ENABLED:'false'},{id:users[0],role:'user'}),'not-enabled');
  assert.equal(service.pageReadiness({...process.env,RAZORPAY_LIVE_TEST_WEBHOOK_SECRET:'other'},{id:users[0],role:'user'}),'webhook-secrets-identical');
  assert.equal(service.pageReadiness({...process.env,RAZORPAY_LIVE_TEST_KEY_ID:'rzp_test_mock'},{id:users[0],role:'user'}),'live-key-id');
  assert.equal(service.pageReadiness({...process.env,RAZORPAY_LIVE_TEST_ACCOUNT_ID:'page'},{id:users[0],role:'user'}),'merchant-account-id');
  const checkouts=await Promise.all([...users,users[0]].map(id=>start(id)));
  assert.equal(orders.size,4);
  assert.equal(new Set(checkouts.map(r=>r.body.orderId)).size,4);
  checkouts.forEach((r,i)=>{assert.equal(r.code,200);const url=new URL(r.body.checkoutUrl);assert.equal(url.pathname,'/'+page.PAGE_ID+'/view');assert.equal(url.searchParams.get(page.FIELD),r.body.orderId);assert.equal(orders.get(r.body.orderId).userId,users[i%3]);});
  const events=checkouts.map((r,i)=>{
    const p={id:'pay_mock'+i,order_id:'order_mock'+i,amount:2900,currency:'INR',status:'captured',captured:true,amount_refunded:0,created_at:Math.floor(Date.now()/1000),payment_page_id:page.PAGE_ID,notes:{[page.FIELD]:r.body.orderId}};
    const o={id:p.order_id,amount:2900,amount_paid:2900,amount_due:0,currency:'INR',status:'paid',notes:{[page.FIELD]:r.body.orderId}};
    actual.set(p.id,p);actual.set(o.id,o);
    return {event:i%2?'order.paid':'payment.captured',account_id:'acc_mock',payload:{payment:{entity:structuredClone(p)},order:{entity:structuredClone(o)}}};
  });
  async function send(event,key='hook'){const raw=Buffer.from(JSON.stringify(event));const res=response();await service.webhook({body:raw,headers:{'x-razorpay-signature':crypto.createHmac('sha256',key).update(raw).digest('hex')}},res);return res;}
  assert.equal((await send(events[0],'wrong')).code,401);
  assert.equal((await send({...events[0],account_id:'acc_other'})).code,403);
  const unbound=structuredClone(events[0]);unbound.payload.payment.entity.notes={};unbound.payload.order.entity.notes={};
  const conflicting=structuredClone(events[0]);conflicting.payload.order.entity.notes[page.FIELD]=checkouts[1].body.orderId;
  assert.equal((await send(conflicting)).code,409);
  const diagnostic = response();
  await service.inspectPagePayment({params:{paymentId:'pay_mock0'}},diagnostic);
  assert.deepEqual(diagnostic.body,{exactCapturedAmount:true,paymentPageIdPresent:true,orderPageIdPresent:false,expectedPageIdMatched:true,validWebsiteReferencePresent:true});
  assert.equal(ledger.length,0);
  const p=actual.get('pay_mock0');
  delete p.payment_page_id;
  const local=orders.get(checkouts[0].body.orderId), actualOrder=actual.get(p.order_id);
  assert.equal(page.captureMatches(p,actualOrder,local,p.id),true);
  assert.equal(page.captureMatches(p,actualOrder,{...local,checkoutUrl:'https://example.com'},p.id),false);
  assert.equal(page.captureMatches(p,actualOrder,{...local,createdAt:new Date(Date.now()+120000)},p.id),false);
  p.payment_page_id='pl_wrong';assert.equal((await send(events[0])).code,409);
  p.payment_page_id=page.PAGE_ID;p.amount=100;assert.equal((await send(events[0])).code,409);
  p.amount=2900;p.amount_refunded=1;assert.equal((await send(events[0])).code,409);
  p.amount_refunded=0;p.notes[page.FIELD]=checkouts[1].body.orderId;assert.equal((await send(events[0])).code,409);
  p.notes[page.FIELD]=checkouts[0].body.orderId;
  assert.equal(ledger.length,0);
  // Real provider responses: both page IDs absent; event may also omit notes.
  delete p.payment_page_id;
  delete unbound.payload.payment.entity.payment_page_id;
  const wrong = response();
  await service.reconcilePagePayment({params:{orderId:checkouts[1].body.orderId},body:{paymentId:p.id}},wrong);
  assert.equal(wrong.code,409);assert.equal(ledger.length,0);
  const recovered = response();
  await service.reconcilePagePayment({params:{orderId:checkouts[0].body.orderId},body:{paymentId:p.id}},recovered);
  assert.equal(recovered.body.completed,true);assert.equal(ledger.length,1);
  const replay = response();
  await service.reconcilePagePayment({params:{orderId:checkouts[0].body.orderId},body:{paymentId:p.id}},replay);
  assert.equal(replay.body.completed,true);assert.equal(ledger.length,1);
  // Another captured payment arrives without either page metadata or notes.
  const noPage = structuredClone(events[1]);
  delete actual.get('pay_mock1').payment_page_id;
  delete noPage.payload.payment.entity.payment_page_id;
  noPage.payload.payment.entity.notes={};noPage.payload.order.entity.notes={};
  assert.equal((await send(noPage)).body.completed,true);
  for(const e of [unbound,...events,events[0]])assert.equal((await send(e)).body.completed,true);
  assert.deepEqual(users.map(id=>balances.get(id).goldBalance),[100,50,50]);assert.equal(ledger.length,4);
  process.env.RAZORPAY_LIVE_PAGE_READY='false';
  assert.equal((await start(users[0])).code,403);
  assert.equal((await send(events[1])).body.completed,true);
  assert.equal(ledger.length,4);
  // Fallback: two real pending users, no webhook and no client payment ID.
  process.env.RAZORPAY_LIVE_PAGE_READY='true';
  const a=await start(users[0]), b=await start(users[1]);
  const now=Math.floor(Date.now()/1000);
  const createPayment=(checkout, n, notesOnOrder)=> {
    const p={id:'pay_recover'+n,order_id:'order_recover'+n,amount:2900,currency:'INR',status:'captured',captured:true,amount_refunded:0,created_at:now,notes:notesOnOrder?{}:{[page.FIELD]:checkout.body.orderId}};
    const o={id:p.order_id,amount:2900,amount_paid:2900,amount_due:0,currency:'INR',status:'paid',notes:{[page.FIELD]:checkout.body.orderId}};
    actual.set(o.id,o);return p;
  };
  listItems=[createPayment(a,0,false),createPayment(b,1,true),{...createPayment(b,2,false),amount:1}];
  const request=id=>({account:{id,role:'user'},body:{paymentId:'pay_fake',userId:users[2]}});
  const unauth=response();await service.recoverPagePayment({account:{role:'admin'}},unauth);assert.equal(unauth.code,403);
  const result=response();await service.recoverPagePayment(request(users[0]),result);
  assert.equal(result.body.pending,false);
  assert.equal(listCalls,1);assert.equal(ledger.length,6);
  assert.deepEqual(users.map(id=>balances.get(id).goldBalance),[150,100,50]);
  const repeat=response();await service.recoverPagePayment(request(users[1]),repeat);
  assert.equal(repeat.body.pending,false);assert.equal(listCalls,1);assert.equal(ledger.length,6);
  const d=await start(users[2]);listItems=[createPayment(d,3,false)];
  const locked=response();await service.recoverPagePayment(request(users[2]),locked);
  assert.equal(locked.body.pending,true);assert.equal(listCalls,1);
  // Next automatic poll after the merchant-wide cooldown recovers the order.
  leaseDoc.nextAt=new Date(0);
  const retry=response();await service.recoverPagePayment(request(users[2]),retry);
  assert.equal(retry.body.pending,false);assert.equal(listCalls,2);assert.equal(ledger.length,7);
  assert.equal(balances.get(users[2]).goldBalance,100);
  // ₹69 page: unique reference, exact capture and credits for the buyer only.
  const combo=await start(users[1],'base_combo');
  assert.equal(combo.code,200);
  assert.match(combo.body.orderId,/^LIVE69P-[a-f0-9]{48}$/);
  const comboUrl=new URL(combo.body.checkoutUrl);
  assert.equal(comboUrl.pathname,'/pl_UI6bkpAwt5UtNM/view');
  assert.equal(comboUrl.searchParams.get('order_reference'),combo.body.orderId);
  const cp={id:'pay_combo',order_id:'order_combo',amount:6900,currency:'INR',status:'captured',captured:true,amount_refunded:0,created_at:Math.floor(Date.now()/1000),payment_page_id:'pl_UI6bkpAwt5UtNM',notes:{order_reference:combo.body.orderId}};
  const co={id:cp.order_id,amount:6900,amount_paid:6900,amount_due:0,currency:'INR',status:'paid',notes:{order_reference:combo.body.orderId}};
  actual.set(cp.id,cp); actual.set(co.id,co);
  const event={event:'payment.captured',account_id:'acc_mock',payload:{payment:{entity:structuredClone(cp)},order:{entity:structuredClone(co)}}};
  assert.equal(page.captureMatches({...cp,amount:2900},co,orders.get(combo.body.orderId),cp.id),false);
  assert.equal(page.captureMatches({...cp,payment_page_id:page.PAGE_ID},co,orders.get(combo.body.orderId),cp.id),false);
  assert.equal((await send(event)).body.completed,true);
  assert.equal((await send(event)).body.completed,true);
  assert.equal(balances.get(users[1]).goldBalance,165);
  assert.equal(balances.get(users[1]).silverBalance,150);
  assert.equal(balances.get(users[1]).adFreeSubscription.status,'active');
  assert.equal(subscriptions.length,1);
  assert.equal(subscriptions[0].adFreeDays,30);
  assert.equal(ledger.length,9);
  assert.equal(balances.get(users[0]).goldBalance,150);
  assert.equal(balances.get(users[2]).goldBalance,100);
  const combo2=await start(users[2],'base_combo');
  const cp2={...cp,id:'pay_combo2',order_id:'order_combo2',notes:{order_reference:combo2.body.orderId}};
  const co2={...co,id:cp2.order_id,notes:{order_reference:combo2.body.orderId}};
  actual.set(co2.id,co2); listItems=[cp2]; leaseDoc.nextAt=new Date(0);
  const comboRecovery=response();await service.recoverPagePayment(request(users[2]),comboRecovery);
  assert.equal(comboRecovery.body.pending,false);
  assert.equal(balances.get(users[2]).goldBalance,165);
  assert.equal(balances.get(users[2]).silverBalance,150);
  assert.equal(subscriptions.length,2);
  // ₹99 Plus Combo: verified page, exact totals including bonuses,
  // one subscription and no duplicate credit on signed webhook replay.
  const plus=await start(users[0],'plus_combo');
  assert.equal(plus.code,200);
  assert.match(plus.body.orderId,/^LIVE99P-[a-f0-9]{48}$/);
  const plusUrl=new URL(plus.body.checkoutUrl);
  assert.equal(plusUrl.pathname,'/pl_UIVZ4CHFOVAlCA/view');
  assert.equal(plusUrl.searchParams.get('order_reference'),plus.body.orderId);
  const plusPurchase=orders.get(plus.body.orderId);
  assert.equal(plusPurchase.userId,users[0]);
  assert.equal(plusPurchase.bonusGold,5);
  assert.equal(plusPurchase.bonusSilver,10);
  assert.equal(plusPurchase.amount,99);
  const pp={...cp,id:'pay_plus',order_id:'order_plus',amount:9900,payment_page_id:'pl_UIVZ4CHFOVAlCA',notes:{order_reference:plus.body.orderId}};
  const po={...co,id:pp.order_id,amount:9900,amount_paid:9900,notes:{order_reference:plus.body.orderId}};
  actual.set(pp.id,pp); actual.set(po.id,po);
  const plusEvent={event:'payment.captured',account_id:'acc_mock',payload:{payment:{entity:structuredClone(pp)},order:{entity:structuredClone(po)}}};
  assert.equal(page.captureMatches({...pp,amount:6900},po,plusPurchase,pp.id),false);
  assert.equal(page.captureMatches({...pp,payment_page_id:cp.payment_page_id},po,plusPurchase,pp.id),false);
  assert.equal(page.captureMatches({...pp,amount_refunded:1},po,plusPurchase,pp.id),false);
  assert.equal(page.captureMatches({...pp,notes:{order_reference:combo.body.orderId}},po,plusPurchase,pp.id),false);
  assert.equal(page.captureMatches(pp,{...po,status:'attempted'},plusPurchase,pp.id),false);
  assert.equal((await send(plusEvent)).body.completed,true);
  assert.equal((await send(plusEvent)).body.completed,true);
  assert.equal(balances.get(users[0]).goldBalance,250);
  assert.equal(balances.get(users[0]).silverBalance,220);
  assert.equal(balances.get(users[0]).adFreeSubscription.planId,'plus_combo');
  assert.equal(subscriptions.length,3);
  assert.equal(subscriptions[2].amount,99);
  assert.equal(subscriptions[2].adFreeDays,30);
  assert.equal(subscriptions[2].goldCoins,100);
  assert.equal(subscriptions[2].silverCoins,220);
  assert.equal(subscriptions[2].bonusGold,5);
  assert.equal(subscriptions[2].bonusSilver,10);
  assert.equal(balances.get(users[1]).goldBalance,165);
  assert.equal(balances.get(users[2]).goldBalance,165);
  // Missing webhook and payment-page metadata: recover the Plus order
  // through the authenticated merchant API without trusting client claims.
  const plus2=await start(users[2],'plus_combo');
  const pp2={...pp,id:'pay_plus2',order_id:'order_plus2',notes:{}};
  delete pp2.payment_page_id;
  const po2={...po,id:pp2.order_id,notes:{order_reference:plus2.body.orderId}};
  actual.set(pp2.id,pp2); actual.set(po2.id,po2);
  listItems=[pp2]; leaseDoc.nextAt=new Date(0);
  const plusRecovery=response();await service.recoverPagePayment(request(users[2]),plusRecovery);
  assert.equal(plusRecovery.body.pending,false);
  assert.equal(balances.get(users[2]).goldBalance,265);
  assert.equal(balances.get(users[2]).silverBalance,370);
  assert.equal(subscriptions.length,4);
  const replayPlus=response();
  await service.reconcilePagePayment({params:{orderId:plus2.body.orderId},body:{paymentId:pp2.id}},replayPlus);
  assert.equal(replayPlus.body.completed,true);
  assert.equal(subscriptions.length,4);
  assert.equal((await start(users[1],'unknown')).code,400);

  // Regression: a successful return with a provider payment ID is verified
  // directly even when a merchant-wide scan is locked, for every paid plan.
  const expected = {gold_pack:[50,0,0],base_combo:[65,150,1],plus_combo:[100,220,1]};
  for (const [n, planKey] of Object.keys(expected).entries()) {
    const checkout = await start(users[0],planKey);
    const row=orders.get(checkout.body.orderId), plan=page.PLANS[planKey];
    const pp={id:'pay_return'+n,order_id:'order_return'+n,amount:plan.amount*100,currency:'INR',
      status:'captured',captured:true,amount_refunded:0,created_at:Math.floor(Date.now()/1000),
      notes:{'Order Reference':row.orderId}};
    const oo={id:pp.order_id,amount:pp.amount,amount_paid:pp.amount,amount_due:0,currency:'INR',status:'paid',notes:{}};
    actual.set(pp.id,pp);actual.set(oo.id,oo);
    // Do not let global scan accidentally settle the order in this test.
    listItems=[];leaseDoc.nextAt=new Date(Date.now()+60000);
    const before={...balances.get(users[0])}, ledgerBefore=ledger.length, subBefore=subscriptions.length;
    const other=await start(users[1],planKey);
    const wrong=response();
    await service.recoverPagePayment({account:{id:users[1],role:'user'},body:{orderId:other.body.orderId,returnPaymentId:pp.id}},wrong);
    assert.notEqual(wrong.body.completed,true);assert.equal(row.status,'pending');assert.equal(ledger.length,ledgerBefore);
    pp.status='authorized';pp.captured=false;
    const notCaptured=response();
    await service.recoverPagePayment({account:{id:users[0],role:'user'},body:{orderId:row.orderId,returnPaymentId:pp.id}},notCaptured);
    assert.notEqual(notCaptured.body.completed,true);assert.equal(ledger.length,ledgerBefore);
    pp.status='captured';pp.captured=true;
    const direct=response();
    await service.recoverPagePayment({account:{id:users[0],role:'user'},body:{orderId:n===1?'':row.orderId,returnPaymentId:pp.id}},direct);
    assert.equal(direct.body.completed,true);assert.equal(row.status,'completed');
    assert.equal(balances.get(users[0]).goldBalance,before.goldBalance+expected[planKey][0]);
    assert.equal((balances.get(users[0]).silverBalance||0),(before.silverBalance||0)+expected[planKey][1]);
    assert.equal(subscriptions.length,subBefore+expected[planKey][2]);
    const again=response();
    await service.recoverPagePayment({account:{id:users[0],role:'user'},body:{orderId:row.orderId,returnPaymentId:pp.id}},again);
    assert.equal(again.body.completed,true);
    assert.equal(ledger.length,ledgerBefore+(expected[planKey][1]?2:1));
    assert.equal(subscriptions.length,subBefore+expected[planKey][2]);
  }
  // Signed webhook has the custom field, authenticated fetch omits it.
  // The signed reference is valid evidence, but conflicting API notes are not.
  const signed=await start(users[0],'plus_combo');
  const sp={...pp,id:'pay_signedRef',order_id:'order_signedRef',notes:{}};
  const so={...po,id:sp.order_id,notes:{}};
  actual.set(sp.id,sp);actual.set(so.id,so);
  const signedEvent={event:'payment.captured',account_id:'acc_mock',payload:{
    payment:{entity:{...sp,notes:{order_reference:signed.body.orderId}}},order:{entity:so}}};
  const signedRaw=Buffer.from(JSON.stringify(signedEvent));
  const signedSig=crypto.createHmac('sha256','hook').update(signedRaw).digest('hex');
  assert.equal(service.isLiveWebhook(signedRaw,signedSig),true);
  assert.equal(service.isLiveWebhook(signedRaw,'wrong'),false);
  const signedBefore=ledger.length;
  const normalWebhook=response();
  await require('../routes/coinRoutes').razorpayWebhook({rawBody:signedRaw,body:signedEvent,headers:{'x-razorpay-signature':signedSig}},normalWebhook);
  assert.equal(normalWebhook.body.completed,true);
  assert.equal((await send(signedEvent)).body.completed,true);
  assert.equal(ledger.length,signedBefore+2);
  // Failed payment events do not award coins. A later captured attempt
  // for the same verified reservation can still complete normally.
  const failed=await start(users[2],'base_combo');
  const fp={...cp,id:'pay_failedActual',order_id:'order_failedActual',status:'failed',captured:false,notes:{order_reference:failed.body.orderId}};
  const fo={...co,id:fp.order_id,status:'attempted',amount_paid:0,amount_due:6900,notes:{order_reference:failed.body.orderId}};
  actual.set(fp.id,fp);actual.set(fo.id,fo);
  const failEvent={event:'payment.failed',account_id:'acc_mock',payload:{payment:{entity:fp},order:{entity:fo}}};
  const failBefore=ledger.length;
  assert.equal((await send(failEvent)).body.received,true);
  assert.equal(orders.get(failed.body.orderId).status,'failed');assert.equal(ledger.length,failBefore);
  const retryP={...fp,id:'pay_laterCapture',status:'captured',captured:true};
  const retryO={...fo,status:'paid',amount_paid:6900,amount_due:0};
  actual.set(retryP.id,retryP);actual.set(retryO.id,retryO);
  assert.equal((await send({event:'payment.captured',account_id:'acc_mock',payload:{payment:{entity:retryP},order:{entity:retryO}}})).body.completed,true);
  assert.equal(orders.get(failed.body.orderId).status,'completed');assert.equal(ledger.length,failBefore+2);
});


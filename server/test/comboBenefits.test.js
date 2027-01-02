const test=require('node:test');
const assert=require('node:assert/strict');
test('verified combo benefits credit each currency once and activate or extend 30 days',async t=>{
 const session={};
 const user={goldBalance:0,coinBalance:0,silverBalance:0};
 const ledger=[],subscriptions=[];
 let order;
 const query=()=>({select(){return this},session(s){assert.equal(s,session);return this},lean:async()=>({...user})});
 const User={
  findById:query,
  findByIdAndUpdate:async(id,op,opts)=>{assert.equal(opts.session,session);for(const [k,v] of Object.entries(op.$inc||{}))user[k]=(user[k]||0)+v;Object.assign(user,op.$set);return {...user};}
 };
 const rows=arr=>({create:async(docs,opts)=>{assert.equal(opts.session,session);arr.push(...docs);return docs;}});
 const CoinPurchase={db:{transaction:fn=>fn(session)},findOneAndUpdate:async(q,op,opts)=>{
  assert.equal(opts.session,session);
  if(!q.status.$in.includes(order.status))return null;
  Object.assign(order,op.$set);return order;
 }};
 t.mock.method(require('../models/userModels'),'getUserModels',()=>({User,CoinPurchase,CoinTransaction:rows(ledger),Subscription:rows(subscriptions)}));
 const {verifyAndCompleteCoinPurchase}=require('../routes/coinRoutes');
 const {resolvePackageBenefits}=require('../utils/packageBenefits');
 const start=Date.now();
 const base=resolvePackageBenefits({planKey:'base_combo',priceInr:69,coins:65,silverCoins:150,adFree:true,adFreeDays:30});
 const plus=resolvePackageBenefits({planKey:'plus_combo',priceInr:99,coins:100,silverCoins:0,adFree:false});
 for(const [price,benefits] of [[69,base],[99,plus]]){
  const {goldCoins:gold,silverCoins:silver,bonusGoldCoins:bonusGold,bonusSilverCoins:bonusSilver}=benefits;
  order={_id:String(price),userId:'user1',gatewayOrderId:'order_'+price,gatewayProvider:'razorpay',status:'pending',amount:price,packageId:'pkg'+price,packageName:'combo',goldCoins:gold,silverCoins:silver,bonusGold,bonusSilver,adFree:benefits.adFree,adFreeDays:benefits.adFreeDays};
  const payment={gatewayProvider:'razorpay',gatewayOrderId:order.gatewayOrderId,gatewayPaymentId:'pay_'+price};
  assert.ok(await verifyAndCompleteCoinPurchase(order._id,payment));
  assert.equal(await verifyAndCompleteCoinPurchase(order._id,payment),null);
 }
 assert.equal(user.goldBalance,165);assert.equal(user.silverBalance,370);
 assert.deepEqual(ledger.map(x=>[x.coinType,x.coins,x.direction]),[['gold',65,'credit'],['silver',150,'credit'],['gold',100,'credit'],['silver',220,'credit']]);
 assert.equal(subscriptions.length,2);assert.equal(user.adFreeSubscription.status,'active');
 assert.ok(new Date(user.adFreeSubscription.expiresAt).getTime()>=start+60*86400000);
});
test('debit uses the selected currency and writes its ledger in the caller transaction',async t=>{
 const session={}, user={goldBalance:100,coinBalance:100,silverBalance:220,totalGoldPurchased:100};
 const ledger=[];
 const User={
  findById:()=>({select(){return this},session(s){assert.equal(s,session);return this},lean:async()=>user}),
  findOneAndUpdate:async(q,op,opts)=>{
   assert.equal(opts.session,session);
   const key=q.silverBalance?'silverBalance':'goldBalance';
   if(user[key]<q[key].$gte)return null;
   for(const [k,v] of Object.entries(op.$inc))user[k]=(user[k]||0)+v;
   return {...user};
  }
 };
 t.mock.method(require('../models/userModels'),'getUserModels',()=>({User,CoinTransaction:{create:async(docs,opts)=>{assert.equal(opts.session,session);ledger.push(...docs);return docs;}}}));
 delete require.cache[require.resolve('../utils/coinService')];
 const {debitUserCoins}=require('../utils/coinService');
 assert.equal((await debitUserCoins({session,userId:'u',coinType:'silver',coins:20})).ok,true);
 assert.equal((await debitUserCoins({session,userId:'u',coinType:'gold',coins:5})).ok,true);
 assert.equal((await debitUserCoins({session,userId:'u',coinType:'gold',coins:1000})).ok,false);
 assert.equal(user.goldBalance,95);assert.equal(user.coinBalance,95);assert.equal(user.silverBalance,200);
 assert.deepEqual(ledger.map(x=>[x.coinType,x.coins,x.direction]),[['silver',20,'debit'],['gold',5,'debit']]);
});

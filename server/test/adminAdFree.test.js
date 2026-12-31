const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeAccount, hasAdminPermission } = require('../middleware/auth');
const access = require('../middleware/admin/access');

test('manual entitlement uses the same active expiry as payment without coin or payment changes', async t => {
  const session = {};
  const user = {_id:'fake-user',role:'user',goldBalance:12,silverBalance:25};
  const subscriptions=[];
  const User={
    findById: () => ({select(){return this;},session(s){assert.equal(s,session);return this;},lean:async()=>({...user})}),
    findByIdAndUpdate:async (id,update,opts)=>{
      assert.equal(opts.session,session);
      assert.deepEqual(Object.keys(update),['$set']);
      assert.deepEqual(Object.keys(update.$set),['adFreeSubscription']);
      return Object.assign(user,update.$set);
    }
  };
  t.mock.method(require('../models/userModels'),'getUserModels',()=>({
    User,Subscription:{create:async (docs,opts)=>{assert.equal(opts.session,session);subscriptions.push(...docs);return docs;}}
  }));
  const {activateAdFreeSubscription}=require('../utils/coinService');
  assert.equal(sanitizeAccount(user).hasAdFreeAccess,false);
  const args={session,userId:user._id,planId:'admin_grant',planName:'Admin-granted Ad-Free Access',adFreeDays:30,paymentStatus:'admin_granted'};
  const started=Date.now();
  await activateAdFreeSubscription(args);
  assert.equal(sanitizeAccount(user).hasAdFreeAccess,true);
  assert.ok(+user.adFreeSubscription.expiresAt >= started+30*86400000);
  const firstExpiry=+user.adFreeSubscription.expiresAt;
  await activateAdFreeSubscription(args);
  assert.equal(+user.adFreeSubscription.expiresAt,firstExpiry+30*86400000);
  assert.equal(user.goldBalance,12);
  assert.equal(user.silverBalance,25);
  assert.ok(subscriptions.every(sub=>sub.paymentStatus==='admin_granted' && sub.purchaseId===null && sub.amount===0));
  user.adFreeSubscription.expiresAt=new Date(Date.now()-1000);
  assert.equal(sanitizeAccount(user).hasAdFreeAccess,false);
});

test('manual grants require both users and payments permissions', () => {
  const canGrant = account => {
    const req={account,path:'/users/123/ad-free',method:'POST'};
    const res={status(code){assert.equal(code,403);return this;},json(){return false;}};
    return access(req,res,()=>hasAdminPermission(account,'payments'));
  };
  assert.equal(canGrant({role:'admin',permissions:[]}),true);
  assert.equal(canGrant({role:'support_staff',permissions:['users']}),false);
  assert.equal(canGrant({role:'sub_admin',permissions:['payments']}),false);
  assert.equal(canGrant({role:'sub_admin',permissions:['users','payments']}),true);
  assert.equal(canGrant({role:'user',permissions:['users','payments']}),false);
});

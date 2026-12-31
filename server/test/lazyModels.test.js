const {test}=require('node:test');
const assert=require('node:assert/strict');

test('cold model lookup initializes only models needed by a particular route',t=>{
  const makeDb=()=>({models:{},made:[],model(name,schema){this.made.push(name);return this.models[name]={name,schema};}});
  const adminDb=makeDb(),userDb=makeDb();
  t.mock.method(require('../config/db'),'getAdminDb',()=>adminDb);
  t.mock.method(require('../config/db'),'getUserDb',()=>userDb);
  const {getAdminModels}=require('../models/adminModels');
  const {getUserModels}=require('../models/userModels');
  const a=getAdminModels(),u=getUserModels();
  assert.deepEqual(adminDb.made,[]);assert.deepEqual(userDb.made,[]);
  assert.equal(a.CatalogMeta.name,'CatalogMeta');
  assert.equal(a.Donghua.name,'Donghua');
  assert.equal(getAdminModels().Donghua,a.Donghua);
  assert.deepEqual(adminDb.made,['CatalogMeta','Donghua']);
  assert.equal(u.User.name,'User');assert.equal(getUserModels().User,u.User);
  assert.deepEqual(userDb.made,['User']);
  assert.equal(getUserModels().CoinPurchase.name,'CoinPurchase');
  assert.deepEqual(userDb.made,['User','CoinPurchase']);
});

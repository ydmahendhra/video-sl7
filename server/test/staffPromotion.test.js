const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const express = require('express');

test('existing account promotion: full-admin only, same login, immutable wallet, Google binding, and reversible staff access', async t => {
  const root = {_id:'111111111111111111111111', role:'admin', mobileNumber:'1000000001', permissions:[], active:true, tokenVersion:0};
  const limited = {_id:'222222222222222222222222', role:'sub_admin', mobileNumber:'1000000002', permissions:['staff'], active:true, tokenVersion:0};
  const user = {_id:'333333333333333333333333', role:'user', mobileNumber:'1000000003', username:'test-viewer', email:'test@example.test', googleSub:'abcd-google-test-sub', displayName:'Test viewer', passwordHash:await bcrypt.hash('mock-password',4), goldBalance:35, silverBalance:50, watchlist:['example'],tokenVersion:0};
  const blocked = {...user,_id:'444444444444444444444444',mobileNumber:'1000000004',username:'blocked',email:'blocked@example.test',blocked:true};
  const users = [user,blocked];
  const admins = new Map([[root._id,root],[limited._id,limited]]);
  const audits = [];
  const matches = (row, query) => row && Object.entries(query).every(([key,value]) =>
    key === '$or' ? value.some(q=>matches(row,q)) : value?.$ne !== undefined ? row[key] !== value.$ne : String(row[key])===String(value));
  const query = value => ({select(){return this;},sort(){return this;},limit(){return this;},lean:async()=>value,then(resolve,reject){return Promise.resolve(value).then(resolve,reject);}});
  const rows = () => [...admins.values()];
  const Admin = {
    findById:id=>query(admins.get(String(id))),
    findOne:q=>query(rows().find(r=>matches(r,q))),
    exists:async q=>Boolean(rows().find(r=>matches(r,q))),
    find:()=>query(rows()),
    init:async()=>{},
    create:async fields=>{
      const created={...fields,_id:'555555555555555555555555',tokenVersion:0,save:async()=>{}};
      admins.set(created._id,created);return created;
    },
    deleteOne:async q=>{for(const row of rows()) if(matches(row,q))admins.delete(row._id);},
  };
  const User = {
    findById:id=>query(users.find(u=>String(id)===u._id)),
    findOne:q=>query(users.find(u=>matches(u,q))),
    find:q=>query(users.filter(u=>matches(u,q))),
  };
  const attempts = new Map();
  const LoginAttempt = {
    findOne:q=>query(attempts.get(q.mobileNumber)),deleteOne:async q=>attempts.delete(q.mobileNumber),
    findOneAndUpdate:async(q)=>{const attempt=attempts.get(q.mobileNumber)||{_id:q.mobileNumber,failedCount:0};attempt.failedCount++;attempts.set(q.mobileNumber,attempt);return attempt;},
    updateOne:async(q,u)=>Object.assign(attempts.get(q._id),u.$set),
  };
  t.mock.method(require('../models/adminModels'),'getAdminModels',()=>({Admin,AdminAuditLog:{create:async x=>audits.push(x)}}));
  t.mock.method(require('../models/userModels'),'getUserModels',()=>({User,LoginAttempt}));
  const auth=require('../middleware/auth');
  const app=express();app.use(express.json());app.use(require('cookie-parser')());
  app.use('/api/auth',require('../routes/authRoutes'));
  app.use('/api/admin/staff/promotion',require('../routes/staffPromotionRoutes'));
  app.use('/api/admin',require('../routes/adminRoutes'));
  const srv=app.listen(0,'127.0.0.1');await new Promise(r=>srv.once('listening',r));t.after(()=>srv.close());
  const base='http://127.0.0.1:'+srv.address().port;
  const localFetch=global.fetch;
  const env={...process.env};t.after(()=>{process.env=env;});
  process.env.GOOGLE_CLIENT_ID='123456-test.apps.googleusercontent.com';
  t.mock.method(global,'fetch',async url=>{
    assert.ok(String(url).startsWith('https://oauth2.googleapis.com/tokeninfo?'));
    return Response.json({aud:process.env.GOOGLE_CLIENT_ID,email_verified:true,sub:user.googleSub,email:user.email});
  });
  async function call(path,method='GET',body,actor,token) {
    const headers={'Content-Type':'application/json'};
    if(actor||token) headers.Authorization='Bearer '+(token||auth.signAuthToken(actor));
    const res=await localFetch(base+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
    return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')};
  }
  const lookup='/api/admin/staff/promotion/candidate', promote='/api/admin/staff/promotion/grant';
  const data={userId:user._id,role:'admin',permissions:[]};
  const original=structuredClone(user);
  assert.equal((await call(lookup,'POST',{identifier:user.email},limited)).status,403);
  assert.equal((await call(promote,'POST',data,user)).status,403);
  assert.equal((await call(promote,'POST',{...data,role:'super_admin'},root)).status,400);
  assert.equal((await call(promote,'POST',{...data,permissions:['invalid']},root)).status,400);
  assert.equal((await call(promote,'POST',{...data,userId:blocked._id},root)).status,409);
  const candidate=await call(lookup,'POST',{identifier:user.email},root);
  assert.equal(candidate.status,200);assert.equal(candidate.body.candidate.id,user._id);assert.equal(candidate.body.eligible,true);
  assert.doesNotMatch(JSON.stringify(candidate.body),/passwordHash|googleSub/);
  const originalUserToken=auth.signAuthToken(user);
  const created=await call(promote,'POST',data,root);
  assert.equal(created.status,201);assert.equal(created.body.staff.role,'admin');assert.equal(created.body.staff.linkedUser,true);
  assert.equal(created.body.staff.id,'555555555555555555555555');
  assert.doesNotMatch(JSON.stringify(created.body),/passwordHash|googleSub/);
  assert.deepEqual(user,original);assert.ok(audits.some(a=>a.action==='user_promoted_to_staff'));
  assert.equal((await call(promote,'POST',data,root)).status,409);
  assert.equal((await call(lookup,'POST',{identifier:user.mobileNumber},root)).body.eligible,false);
  assert.equal((await call('/api/admin/staff','GET',null,null,originalUserToken)).status,403);
  const passwordLogin=await call('/api/auth/login','POST',{mobileNumber:user.mobileNumber,password:'mock-password'});
  assert.equal(passwordLogin.status,200);assert.equal(passwordLogin.body.user.role,'admin');
  const aliasLogin=await call('/api/auth/login','POST',{mobileNumber:user.email,password:'mock-password'});
  assert.equal(aliasLogin.body.user.role,'admin');
  const google=await call('/api/auth/google','POST',{idToken:'test-google-id-token'});
  assert.equal(google.body.user.role,'admin');
  const staff = admins.get(created.body.staff.id);
  const freshToken=auth.signAuthToken(staff);
  assert.equal((await call('/api/admin/staff','GET',null,null,freshToken)).status,200);
  // Public user password reset or Google relink cannot create new admin credentials.
  user.passwordHash=await bcrypt.hash('changed-user-password',4);
  user.googleSub='different-google-sub';
  assert.equal((await call('/api/auth/login','POST',{mobileNumber:user.mobileNumber,password:'changed-user-password'})).status,401);
  assert.equal((await call('/api/auth/google','POST',{idToken:'different-token'})).body.user.role,'user');
  assert.equal((await call('/api/admin/staff/'+staff._id,'PUT',{active:false},root)).status,200);
  assert.equal((await call('/api/admin/staff','GET',null,null,freshToken)).status,401);
  assert.equal((await call('/api/auth/login','POST',{mobileNumber:user.mobileNumber,password:'changed-user-password'})).body.user.role,'user');
  assert.equal((await call('/api/admin/staff/'+staff._id,'DELETE',null,root)).status,200);
  assert.equal(users.find(u=>u._id===user._id).goldBalance,35);
  assert.equal(users.find(u=>u._id===user._id).silverBalance,50);
  assert.deepEqual(user.watchlist,['example']);
});

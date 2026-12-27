const {test} = require('node:test');
const assert = require('node:assert/strict');
const access = require('../middleware/admin/access');

function allowed(role, permissions, path, method = 'GET', body = {}) {
  const req = {account:{role, permissions},path,method,body};
  const res = {status(code){assert.equal(code,403); return this;},json(){return false;}};
  return access(req,res,()=>true);
}

test('staff permissions are scoped to actions and administrative changes', () => {
  assert.equal(allowed('admin', [], '/users'), true);
  assert.equal(allowed('support_staff', ['users'], '/users'), true);
  assert.equal(allowed('support_staff', ['users'], '/users/123/coins', 'POST'), false);
  assert.equal(allowed('sub_admin', ['staff'], '/staff/123','PUT'),false);
  assert.equal(allowed('content_manager', ['episodes'], '/donghua'),true);
  assert.equal(allowed('content_manager', ['episodes'], '/donghua','POST'),false);
  assert.equal(allowed('content_manager',['episodes'],'/media/drive-complete','POST',{kind:'logo'}),false);
  assert.equal(allowed('admin', ['users'], '/system/fresh-start-reset','POST'),false);
  assert.equal(allowed('admin', [], '/staff','POST',{role:'super_admin'}),false);
  assert.equal(allowed('admin', [], '/unknown'),false);
  assert.equal(allowed('moderator', ['comments'], '/payment-config'),false);
});

test('production tokens require a configured server secret', () => {
  const {signAuthToken} = require('../middleware/auth');
  process.env.NODE_ENV = 'production';
  delete process.env.JWT_SECRET;
  assert.throws(()=>signAuthToken({role:'admin',id:'sample'}), /JWT_SECRET/);
});

test('1000 concurrent catalog reads share one version check and one loader', async t => {
  const models = require('../models/adminModels');
  let versions=0,loads=0;
  t.mock.method(models,'getAdminModels',()=>({CatalogMeta:{
    findOne:()=>({select:()=>({lean:async()=>({version:++versions})})})
  }}));
  const {getOrSetCatalogCache} = require('../utils/cache');
  const results = await Promise.all(Array.from({length:1000},()=>
    getOrSetCatalogCache('home_payload',async()=>++loads)));
  assert.equal(versions,1);
  assert.equal(loads,1);
  assert.ok(results.every(value=>value===1));
});

test('Drive token refresh coalesces requests and recovers from transient failure', async t => {
  const drive = require('../utils/googleDrive');
  for (const key of ['CLIENT_ID','CLIENT_SECRET','REFRESH_TOKEN']) process.env['GOOGLE_DRIVE_'+key]='test';
  let calls=0;
  t.mock.method(global,'fetch',async()=>{
    if (++calls===1) throw Error('temporary');
    return Response.json({access_token:'sample',expires_in:3600});
  });
  await assert.rejects(drive.getDriveAccessToken(),/temporary/);
  const tokens=await Promise.all(Array.from({length:1000},()=>drive.getDriveAccessToken()));
  assert.equal(calls,2);
  assert.ok(tokens.every(token=>token==='sample'));
});

test('parallel range reads share only metadata, not permissions or stale data',async t=>{
  const models = require('../models/adminModels');
  const id='0123456789abcdef01234567';
  const doc={approvalStatus:'approved',donghuaId:id,videoProvider:'direct',videoUrl:'/api/media/stream/test_drive_id_00001'};
  let count=0;
  const db={findById:()=>({lean:async()=>{count++;return doc;}})};
  t.mock.method(models,'getAdminModels',()=>({Episode:db,Donghua:db}));
  const {resolveEpisode}=require('../utils/episodeAccess');
  const req=new Request('https://example.org/drive');
  const rows=await Promise.all(Array.from({length:1000},()=>resolveEpisode(req,id)));
  assert.ok(rows.every(row=>row.allowed));
  assert.equal(count,2);
  doc.accessType='premium';
  assert.equal((await resolveEpisode(req,id)).allowed,false);
  doc.approvalStatus='rejected';
  assert.equal(await resolveEpisode(req,id),null);
});

test('public homepage shares catalog work across 1000 HTTP requests',async t=>{
  const express=require('express');
  const models=require('../models/adminModels');
  let reads=0;
  const db={find(){reads++;return this;},limit(){return this;},sort(){return this;},select(){return this;},async lean(){return [];}};
  t.mock.method(models,'getAdminModels',()=>({Donghua:db,Episode:db,DonghuaMovie:db,
    CatalogMeta:{findOne:()=>({select:()=>({lean:async()=>({version:1})})})}}));
  require('../utils/cache').publicApiCache.clear();
  const app=express();
  app.use('/api',require('../routes/publicRoutes').router);
  const srv=app.listen(0,'127.0.0.1');
  t.after(()=>srv.close());
  await new Promise(resolve=>srv.once('listening',resolve));
  const url='http://127.0.0.1:'+srv.address().port+'/api/home';
  for(let i=0;i<10;i++) await Promise.all(Array.from({length:100},async()=>{
    const res=await fetch(url);
    assert.equal(res.status,200);
    assert.match(res.headers.get('vercel-cdn-cache-control'),/s-maxage=10/);
    assert.deepEqual((await res.json()).recentEpisodes,[]);
  }));
  assert.equal(reads,6);
});

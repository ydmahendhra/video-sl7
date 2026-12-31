const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');

test('free YouTube watch needs no user lookup, no external embed request and no metadata write; premium still authorizes',async t=>{
  const id='0123456789abcdef01234567';
  const user={_id:'111111111111111111111111',role:'user',mobileNumber:'1000000000',tokenVersion:0};
  const episode={_id:id,donghuaId:id,episodeNumber:1,accessType:'free',videoProvider:'youtube',videoUrl:'https://www.youtube.com/watch?v=abcdefghijk'};
  const query=doc=>({select(){return this;},lean:async()=>doc});
  let writes=0, userReads=0, unlockReads=0, upstream=0;
  const models=require('../models/adminModels');
  t.mock.method(models,'getAdminModels',()=>({Episode:{findById:()=>query(episode),updateOne:async()=>writes++},Donghua:{findById:()=>query({_id:id,slug:'test'})}}));
  t.mock.method(require('../models/userModels'),'getUserModels',()=>({
    User:{findById:()=>{userReads++;return query(user);}},
    EpisodeUnlock:{exists:async()=>{unlockReads++;return unlocked;}},
  }));
  let unlocked=false;
  const localFetch=global.fetch;
  t.mock.method(global,'fetch',async()=>{upstream++;throw Error('No upstream expected');});
  const {signAuthToken}=require('../middleware/auth');
  const app=express();app.use('/api/watch',require('../routes/watchRoutes'));
  const srv=app.listen(0,'127.0.0.1');await new Promise(r=>srv.once('listening',r));t.after(()=>srv.close());
  const url='http://127.0.0.1:'+srv.address().port+'/api/watch/'+id;
  const headers={Authorization:'Bearer '+signAuthToken(user)};
  const free=await localFetch(url,{headers});assert.equal(free.status,200);
  assert.equal((await free.json()).episode.embedUrl,'https://www.youtube.com/embed/abcdefghijk?rel=0');
  assert.equal(userReads,0);assert.equal(upstream,0);assert.equal(writes,0);
  episode.accessType='premium';episode.coinPrice=5;
  assert.equal((await localFetch(url)).status,401);assert.equal(userReads,0);
  assert.equal((await localFetch(url,{headers})).status,402);assert.equal(userReads,1);assert.equal(unlockReads,1);
  unlocked=true;
  assert.equal((await localFetch(url,{headers})).status,200);assert.equal(userReads,2);assert.equal(unlockReads,2);
  assert.equal(upstream,0);assert.equal(writes,0);
});

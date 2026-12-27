const {test} = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

test('watch response and Express range stream agree on available versions',async t=>{
  const models=require('../models/adminModels');
  const drive=require('../utils/googleDrive');
  const id='0123456789abcdef01234567';
  const episode={_id:id,donghuaId:id,approvalStatus:'approved',accessType:'free',videoProvider:'direct',
    videoId:'example_master_123',videoUrl:'/api/media/stream/example_master_123',
    sources:[{quality:'Original',url:'/api/media/stream/example_master_123'},
      {quality:'720p',url:'/api/media/stream/example_medium_123'}]};
  const db = doc=>({findById:()=>({lean:async()=>doc})});
  t.mock.method(models,'getAdminModels',()=>({Episode:db(episode),Donghua:db({_id:id,slug:'demo'})}));
  t.mock.method(drive,'getDriveAccessToken',async()=>'stub');
  const localFetch=global.fetch;
  const reads=[];
  t.mock.method(global,'fetch', async(url,options)=>{
    reads.push([url,options.headers.Range]);
    return new Response('ab',{status:206,headers:{'content-length':'2','content-type':'video/mp4','content-range':'bytes 0-1/500'}});
  });
  const app=express();
  app.use('/api/watch',require('../routes/watchRoutes'));
  app.use('/api/episodes',require('../routes/driveStreamRoutes'));
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const watch=await localFetch(base+'/api/watch/'+id);
  assert.equal(watch.status,200);
  const {sources}=(await watch.json()).episode;
  assert.deepEqual(sources.map(s=>s.quality),['Original','720p']);
  const open=path=>localFetch(base+path,{headers:{Range:'bytes=0-1'}});
  const stream=await open(sources[1].url);
  assert.equal(stream.status,206);
  assert.equal(await stream.text(),'ab');
  assert.match(reads[0][0],/example_medium_123/);
  assert.equal(reads[0][1],'bytes=0-1');
  assert.equal((await open(sources[1].url.replace('720p','360p'))).status,404);
  episode.accessType='premium';
  episode.coinPrice=5;
  assert.equal((await open(sources[1].url)).status,403);
  episode.approvalStatus='rejected';
  assert.equal((await open(sources[1].url)).status,404);
  assert.equal(reads.length,1);
});

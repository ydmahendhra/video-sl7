const {test} = require('node:test');
const assert = require('node:assert/strict');
const {variants,selectVariant} = require('../utils/driveVariants');
const {processVideoInput} = require('../utils/videoProviders');
const ids = ['example_drive_master','example_drive_medium','example_drive_small'];
const link = i => 'https://drive.google.com/file/d/' + ids[i] + '/view';
const ep = {videoProvider:'direct',videoUrl:link(0),sources:[
  {quality:'Original',url:link(0)}, {quality:'720p',url:link(1)}, {quality:'360p',url:link(2)}]};
const url = 'https://example.org/api/episodes/demo/drive';

test('single legacy Drive URL stays playable without fake 1080p', async () => {
  const result = await processVideoInput({...ep,sources:[]});
  assert.deepEqual(variants(result).map(x=>x.quality),['Original']);
  assert.equal(selectVariant(result,url).id, ids[0]);
  assert.equal(selectVariant(result,url+'?quality=1080p'),undefined);
});

test('admin links round trip to distinct quality choices', async () => {
  const result = await processVideoInput(ep);
  assert.equal(result.ok,true);
  assert.deepEqual(variants(result).map(x=>x.quality),['Original','720p','360p']);
  assert.equal(selectVariant(result,url+'?quality=360p').id,ids[2]);
  assert.equal(selectVariant(result,url+'?quality=720p').id,ids[1]);
  assert.equal(selectVariant(result,url+'?quality=unknown'),undefined);
  assert.equal(selectVariant(result,url+'?fileId=foreign').id,ids[0]);
});

test('duplicate files, malformed links, duplicate labels rejected',async () => {
  for(const extra of [{quality:'360p',url:link(1)}, {quality:'360p',url:'https://example.org/clip'},
    {quality:'720p',url:link(2)}]) {
    assert.equal((await processVideoInput({...ep,sources:[...ep.sources.slice(0,2),extra]})).ok,false);
  }
});

test('range request goes to selected ID only after access, without revealing token',async () => {
  const {driveHandler} = await import('../utils/drive.mjs');
  let allowed=false,calls=0;
  const stream=driveHandler(async req=>{
    const selected=selectVariant(ep,req.url);
    return selected && {provider:'gdrive',fileId:selected.id,allowed};
  },async()=>'test-only',async(target,opts)=>{
    ++calls;
    assert.ok(target.includes(ids[2]));
    assert.equal(opts.headers.Range,'bytes=0-1');
    return new Response('ok',{status:206,headers:{'content-type':'video/mp4','content-range':'bytes 0-1/32'}});
  });
  const request=new Request(url+'?quality=360p',{headers:{Range:'bytes=0-1'}});
  assert.equal((await stream(request,'demo')).status,403);
  assert.equal(calls,0);
  allowed=true;
  assert.equal((await stream(new Request(url+'?quality=144p'),'demo')).status,404);
  const result=await stream(request,'demo');
  assert.equal(result.status,206);
  assert.equal(result.headers.get('content-range'),'bytes 0-1/32');
  assert.equal(await result.text(),'ok');
  assert.equal(calls,1);
});

test('worker creates real widescreen renditions and saves only file pointers', {
  skip: process.env.TEST_FFMPEG !== '1',
}, async t => {
  const {processJob,probe} = require('../scripts/drive-worker');
  const drive = require('../utils/googleDrive');
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const folder = await fs.mkdtemp(path.join(require('node:os').tmpdir(),'sample-drive-'));
  t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const src=path.join(folder,'original.mp4');
  require('node:child_process').execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',
    'testsrc2=size=1920x800:rate=5','-t','1','-c:v','libx264','-threads','2',src]);
  t.mock.method(drive,'getDriveAccessToken',async()=>'sample');
  t.mock.method(drive,'createResumableUploadSession',async()=>({uploadUrl:'https://sample.invalid/'}));
  const sizes=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if (options.method !== 'PUT') return new Response(await fs.readFile(src),{headers:{'Content-Type':'video/mp4'}});
    const out=path.join(folder,'sample'+sizes.length+'.mp4');
    await fs.writeFile(out,options.body);
    const {width,height}=await probe(out);
    sizes.push([width,height]);
    return Response.json({id:'generated_file_id_'+width});
  });
  const state={...ep,_id:'episode',sources:[],driveJob:'running'};
  await processJob(state,{updateOne:async (query,op)=>{
    Object.assign(state,op.$set);
    return {matchedCount:1};
  }});
  assert.deepEqual(sizes,[[640,266],[1280,534]]);
  assert.equal(state.driveJob,'ready');
  assert.equal(selectVariant(state,url+'?quality=720p').id,'generated_file_id_1280');
  assert.equal(selectVariant(state,url+'?quality=360p').id,'generated_file_id_640');
});

test('Drive startup keeps MP4 tail probes and bounds the first open-ended request', t => {
  const {normalizeRangeForVercel: range} = require('../routes/driveStreamRoutes');
  const previous = process.env.VERCEL;
  t.after(() => {
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous;
  });
  process.env.VERCEL = '1';
  assert.equal(range('bytes=-65536'), 'bytes=-65536');
  assert.equal(range('bytes=-9999999'), 'bytes=-4194304');
  assert.equal(range('bytes=0-1'), 'bytes=0-1');
  assert.equal(range('bytes=0-'), 'bytes=0-262143');
  assert.equal(range('bytes=262144-'), 'bytes=262144-4456447');
  delete process.env.VERCEL;
  assert.equal(range('bytes=0-'), 'bytes=0-');
});

// Run outside Vercel with Node 20+, ffmpeg, ffprobe and private scratch storage.
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pipeline } = require('node:stream/promises');
const { createReadStream, createWriteStream, promises: fs } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const drive = require('../utils/googleDrive');
const { variants } = require('../utils/driveVariants');
const run = promisify(execFile);

async function probe(input) {
  const { stdout } = await run('ffprobe', ['-v','error','-protocol_whitelist','file,pipe',
    '-select_streams','v:0','-show_entries','stream=width,height','-of','json',input]);
  const stream = JSON.parse(stdout).streams?.[0];
  if (!stream?.width || !stream?.height) throw Error('Missing video dimensions');
  return stream;
}

async function encode(input, output, width) {
  await run('ffmpeg', ['-nostdin','-v','error','-n','-protocol_whitelist','file,pipe',
    '-i',input,'-map','0:v:0','-map','0:a:0?','-vf','scale='+width+':-2,setsar=1',
    '-c:v','libx264','-preset','fast','-crf','22','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','128k','-movflags','+faststart', output],
    { timeout: 7200000 });
  const result = await probe(output);
  if (result.width !== width) throw Error('Unexpected encoded width');
}

async function upload(file, name) {
  const { uploadUrl } = await drive.createResumableUploadSession({
    kind:'video', fileName:name, mimeType:'video/mp4'
  });
  const { size } = await fs.stat(file);
  const response = await fetch(uploadUrl, { method:'PUT', duplex:'half',
    body:createReadStream(file), signal:AbortSignal.timeout(3600000),
    headers:{'Content-Length':String(size), 'Content-Type':'video/mp4'} });
  if (!response.ok) throw Error('Drive upload HTTP ' + response.status);
  const {id} = await response.json();
  if (!/^[\w-]+$/.test(id || '')) throw Error('Upload missing file ID');
  return '/api/media/stream/' + id;
}

async function processJob(ep, Episode) {
  const folder = await fs.mkdtemp(path.join(tmpdir(),'drive-quality-'));
  const filter = {_id:ep._id, videoUrl:ep.videoUrl, driveJob:'running', driveLease:ep.driveLease};
  try {
    const entries = variants(ep);
    const source = entries[0];
    if (!source) throw Error('Missing Drive source');
    const resource = new URL(source.url, 'https://local.invalid').searchParams.get('resourcekey');
    const response = await fetch('https://www.googleapis.com/drive/v3/files/' +
      encodeURIComponent(source.id) + '?alt=media&supportsAllDrives=true', {
      headers:{Authorization:'Bearer ' + await drive.getDriveAccessToken(),
        ...(resource ? {'X-Goog-Drive-Resource-Keys':source.id+'/'+resource} : {})},
      signal:AbortSignal.timeout(3600000)
    });
    if (!response.ok || !/^(video\/|application\/octet-stream)/i.test(response.headers.get('content-type'))) {
      await response.body?.cancel();
      throw Error('Drive download HTTP ' + response.status);
    }
    const input = path.join(folder,'master.mp4');
    await pipeline(response.body,createWriteStream(input));
    const {width,height} = await probe(input);
    if (width < height) throw Error('Use manual links for portrait media');
    for (const [quality,target] of [['360p',640],['720p',1280],['1080p',1920]]) {
      // Preserve widescreen aspect ratio and never upscale or duplicate the master.
      if (target >= width || entries.some(item => item.quality === quality)) continue;
      const file = path.join(folder,quality+'.mp4');
      await encode(input,file,target);
      const url = await upload(file,ep._id+'-'+quality+'.mp4');
      entries.push({quality,url});
      const sources = entries.map(({quality,url}) => ({quality,url}));
      const saved = await Episode.updateOne(filter,{$set:{sources}});
      if (!saved.matchedCount) throw Error('Episode changed during conversion');
      await fs.unlink(file);
    }
    await Episode.updateOne(filter,{$set:{driveJob:'ready',driveLease:'',driveLeaseUntil:null}});
  } finally {
    await fs.rm(folder,{recursive:true,force:true});
  }
}

async function main() {
  require('dotenv').config({path:path.join(__dirname,'../.env')});
  if (process.env.VERCEL || !(process.env.MONGODB_ADMIN_URI || process.env.MONGODB_URI))
    throw Error('Configure a separate worker and explicit database credentials');
  const {connectDatabases,closeDatabases} = require('../config/db');
  process.env.USE_EMBEDDED_MONGOD = 'false';
  await connectDatabases();
  try {
    const {Episode} = require('../models/adminModels').getAdminModels();
    do {
      // Recover a stopped process without allowing stale workers to overwrite newer jobs.
      const lease = require('node:crypto').randomUUID();
      const renew = () => new Date(Date.now() + 10 * 60 * 1000);
      const ep = await Episode.findOneAndUpdate(
        {videoProvider:'direct',approvalStatus:'approved', $or:[
          {driveJob:'queued'}, {driveJob:'running', driveLeaseUntil:{$lt:new Date()}}
        ]},
        {$set:{driveJob:'running',driveLease:lease,driveLeaseUntil:renew()}},{new:true,sort:{updatedAt:1}}).lean();
      if (ep) {
        const lock = {_id:ep._id,driveJob:'running',driveLease:lease};
        const heartbeat = setInterval(() => {
          Episode.updateOne(lock,{$set:{driveLeaseUntil:renew()}},{timestamps:false})
            .catch(() => console.error('Worker heartbeat failed'));
        },60000);
        try {
          await processJob(ep,Episode);
          console.log('Processed',String(ep._id));
        } catch (error) {
          await Episode.updateOne(lock,{$set:{driveJob:'failed',driveLease:'',driveLeaseUntil:null}});
          console.error('Failed',String(ep._id),error.name,error.code || 'Check Drive and FFmpeg');
          if (!process.argv.includes('--watch')) process.exitCode = 1;
        } finally { clearInterval(heartbeat); }
      } else if (process.argv.includes('--watch')) {
        await new Promise(resolve => setTimeout(resolve,30000));
      }
    } while (process.argv.includes('--watch'));
  } finally { await closeDatabases(); }
}
if (require.main === module) main().catch(e => {
  console.error('Worker stopped',e.name,e.code || 'Check configuration');
  process.exitCode = 1;
});
module.exports = {probe,encode,processJob};

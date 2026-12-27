import { FFmpeg } from '@ffmpeg/ffmpeg';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';

// Vercel serves bounded byte ranges. Never encode a partial response as a full episode.
async function download(url, report, signal) {
  const chunks = [];
  let offset = 0, total;
  do {
    const res = await fetch(url, {
      signal, cache: 'no-store',
      headers: { Range: 'bytes=' + offset + '-' + (offset + 4194303) },
    });
    if (res.status === 200 && !offset && res.headers.get('content-type')?.startsWith('video/')) {
      return res.blob();
    }
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range') || '');
    if (res.status !== 206 || !match || Number(match[1]) !== offset ||
        (total && total !== Number(match[3]))) {
      throw Error('Cannot read the complete Drive file. Check Drive access and retry.');
    }
    total = Number(match[3]);
    const part = await res.blob();
    if (!part.size || offset + part.size !== Number(match[2]) + 1 || offset + part.size > total)
      throw Error('Incomplete Drive download. Please retry.');
    chunks.push(part);
    offset += part.size;
    report('Reading original · ' + Math.floor(offset * 100 / total) + '%');
  } while (offset < total);
  return new Blob(chunks, { type: 'video/mp4' });
}

async function probe(ff, path) {
  const code = await ff.ffprobe(['-v','error','-protocol_whitelist','file,pipe',
    '-select_streams','v:0','-show_entries','stream=width,height:format=duration',
    '-of','json',path,'-o','info.json']);
  // wasm ffprobe may return -1 on success. Require valid JSON and dimensions below.
  if (code > 0) throw Error('FFmpeg could not read the video.');
  const info = JSON.parse(await ff.readFile('info.json','utf8'));
  await ff.deleteFile('info.json');
  const {width, height} = info.streams?.[0] || {};
  if (!width || !height) throw Error('No video track found.');
  return {width, height, seconds: Number(info.format?.duration)};
}

export async function generate({url, localFile, existing, report, signal, save}) {
  const ff = new FFmpeg();
  const stop = () => ff.terminate();
  signal.throwIfAborted();
  signal.addEventListener('abort', stop);
  try {
    report('Starting FFmpeg…');
    await ff.load({coreURL, wasmURL});
    const blob = localFile || await download(url, report, signal);
    signal.throwIfAborted();
    await ff.createDir('/input');
    await ff.mount('WORKERFS', {blobs:[{name:'original.mp4',data:blob}]}, '/input');
    const input = '/input/original.mp4';
    const source = await probe(ff, input);
    if (source.width < source.height) throw Error('Use manual quality links for portrait video.');
    for (const [quality,width] of [['360p',640],['720p',1280],['1080p',1920]]) {
      if (existing[quality]?.trim() || source.width <= width) continue;
      signal.throwIfAborted();
      let lastPercent = -1;
      const progress = ({progress}) => {
        const percent = Math.max(0, Math.min(99, Math.floor(progress * 100) || 0));
        if (percent <= lastPercent) return;
        lastPercent = percent;
        report('Encoding ' + quality + ' · ' + percent + '%');
      };
      progress({progress:0});
      ff.on('progress', progress);
      const code = await ff.exec(['-v','error','-protocol_whitelist','file,pipe','-i',input,
        '-map','0:v:0','-map','0:a:0?','-vf','scale='+width+':-2,setsar=1',
        '-c:v','libx264','-threads','1','-preset','superfast','-crf','21',
        '-maxrate',(width*2.5)+'k','-bufsize',(width*5)+'k','-pix_fmt','yuv420p',
        '-c:a','aac','-b:a','128k','-movflags','+faststart','out.mp4']);
      ff.off('progress', progress);
      if (code) throw Error('Encoding failed. Try desktop Chrome or the separate worker.');
      const out = await probe(ff,'out.mp4');
      if (out.width !== width || (source.seconds > 0 && !(Math.abs(out.seconds-source.seconds) < 2)))
        throw Error('Incomplete conversion. Use the separate worker for this video.');
      const data = await ff.readFile('out.mp4');
      await ff.deleteFile('out.mp4');
      signal.throwIfAborted();
      await save(quality, new File([data], 'episode-'+quality+'.mp4',{type:'video/mp4'}));
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function main() {
  const root = path.resolve(__dirname, '..', '..');
  const sourcesMod = await import(pathToFileURL(path.join(root, 'server/utils/sources.mjs')).href);
  const routesMod = await import(pathToFileURL(path.join(root, 'server/utils/driveRoutes.mjs')).href);
  const switchMod = await import(pathToFileURL(path.join(root, 'client/src/utils/driveSwitch.mjs')).href);

  const { extractDriveFileIdStrict, mergeSources, selectSource } = sourcesMod;
  const { driveQualityRoutes } = routesMod;
  const { bindQuality } = switchMod;

  // 1. extractDriveFileIdStrict & mergeSources
  assert.equal(
    extractDriveFileIdStrict('https://drive.google.com/file/d/1GH-8PT9qcpweDol0tOnqiaVSvpAV3hOj/view?usp=sharing'),
    '1GH-8PT9qcpweDol0tOnqiaVSvpAV3hOj'
  );
  assert.throws(() => extractDriveFileIdStrict('https://evil.example.com/file/d/1GH-8PT9qcpweDol0tOnqiaVSvpAV3hOj/view'));

  const initial = mergeSources(null, {
    Original: 'https://drive.google.com/file/d/ORIG_ID_1234567890/view',
    '1080p': 'https://drive.google.com/file/d/HD1080_ID_12345678/view',
    '720p': 'HD720_ID_123456789',
  });
  assert.deepEqual(initial, {
    Original: 'ORIG_ID_1234567890',
    '1080p': 'HD1080_ID_12345678',
    '720p': 'HD720_ID_123456789',
  });

  // Absent fields preserved; explicit null removes
  const updated = mergeSources(initial, { '1080p': null, '480p': 'SD480_ID_123456789' });
  assert.deepEqual(updated, {
    Original: 'ORIG_ID_1234567890',
    '720p': 'HD720_ID_123456789',
    '480p': 'SD480_ID_123456789',
  });

  // Duplicate resolution ID rejected
  assert.throws(() =>
    mergeSources(null, {
      '1080p': 'SAME_ID_1234567890',
      '720p': 'SAME_ID_1234567890',
    })
  );

  // 2. selectSource
  assert.deepEqual(selectSource({ Original: 'ORIG_ID_1234567890', '720p': 'HD720_ID_123456789', '1080p': 'HD1080_ID_12345678' }), {
    qualities: ['Original', '1080p', '720p'],
    quality: '1080p',
    fileId: 'HD1080_ID_12345678',
  });
  assert.deepEqual(selectSource({ Original: 'ORIG_ID_1234567890' }), {
    qualities: ['Original'],
    quality: 'Original',
    fileId: 'ORIG_ID_1234567890',
  });
  assert.throws(() => selectSource({ Original: 'ORIG_ID_1234567890' }, '480p'));

  // 3. driveQualityRoutes: ticket + stream (206, 403, 404, 416, 422, 502, 9-chunk compare)
  const payloadBytes = Buffer.from('0123456789abcdef', 'utf8');
  let allowAuth = true;
  let episodeSources = { ...updated };
  let driveMime = 'video/mp4';

  const routes = driveQualityRoutes({
    async authorize(_req, epId) {
      if (!allowAuth || epId !== 'ep-3') return null;
      return { _id: 'ep-3', driveSources: episodeSources };
    },
    async issue(_req, data) {
      return Buffer.from(JSON.stringify(data)).toString('base64url');
    },
    async verify(_req, token) {
      try {
        return JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
      } catch {
        return null;
      }
    },
    async accessToken() {
      return 'test-access-token';
    },
    async send(_url, init) {
      const range = init.headers.Range;
      if (driveMime === 'text/html') {
        return new Response('<html>confirm</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      if (range) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(range);
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), payloadBytes.length - 1) : payloadBytes.length - 1;
        const slice = payloadBytes.subarray(start, end + 1);
        return new Response(slice, {
          status: 206,
          headers: {
            'content-type': driveMime,
            'content-range': `bytes ${start}-${end}/${payloadBytes.length}`,
            'content-length': String(slice.length),
          },
        });
      }
      return new Response(payloadBytes, {
        status: 200,
        headers: {
          'content-type': driveMime,
          'content-length': String(payloadBytes.length),
        },
      });
    },
  });

  // Unauthorized ticket -> 403
  allowAuth = false;
  const deniedTicket = await routes.ticket(new Request('https://example.com/api/videos/ep-3/ticket'), 'ep-3', '720p');
  assert.equal(deniedTicket.status, 403);
  allowAuth = true;

  // Unavailable quality -> 422
  const badQualTicket = await routes.ticket(new Request('https://example.com/api/videos/ep-3/ticket'), 'ep-3', '1080p');
  assert.equal(badQualTicket.status, 422);

  // Valid ticket for 720p
  const okTicketRes = await routes.ticket(new Request('https://example.com/api/videos/ep-3/ticket'), 'ep-3', '720p');
  assert.equal(okTicketRes.status, 200);
  assert.equal(okTicketRes.headers.get('cache-control'), 'private, no-store');
  const ticketJson = await okTicketRes.json();
  assert.equal(ticketJson.ok, true);
  assert.equal(ticketJson.quality, '720p');
  assert.deepEqual(ticketJson.qualities, ['Original', '720p', '480p']);
  const token = decodeURIComponent(ticketJson.streamUrl.split('/api/stream/')[1]);

  // Malformed Range -> 416
  const badRangeRes = await routes.stream(
    new Request('https://example.com/api/stream/' + token, { headers: { range: 'bytes=abc-def' } }),
    token
  );
  assert.equal(badRangeRes.status, 416);

  // 2-byte range -> 206
  const twoByteRes = await routes.stream(
    new Request('https://example.com/api/stream/' + token, { headers: { range: 'bytes=0-1' } }),
    token
  );
  assert.equal(twoByteRes.status, 206);
  assert.equal(twoByteRes.headers.get('content-range'), `bytes 0-1/${payloadBytes.length}`);
  assert.equal(twoByteRes.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await twoByteRes.arrayBuffer()), Buffer.from('01', 'utf8'));

  // 9-chunk byte comparison (bytes 0..8)
  const assembled = [];
  for (let i = 0; i < 9; i++) {
    const chunkRes = await routes.stream(
      new Request('https://example.com/api/stream/' + token, { headers: { range: `bytes=${i}-${i}` } }),
      token
    );
    assert.equal(chunkRes.status, 206);
    assembled.push(Buffer.from(await chunkRes.arrayBuffer()));
  }
  assert.deepEqual(Buffer.concat(assembled), payloadBytes.subarray(0, 9));

  // Non-video HTML response from Drive -> 502
  driveMime = 'text/html';
  const htmlRes = await routes.stream(new Request('https://example.com/api/stream/' + token), token);
  assert.equal(htmlRes.status, 502);
  driveMime = 'video/mp4';

  // Expired ticket -> 403
  const expiredToken = Buffer.from(
    JSON.stringify({ episodeId: 'ep-3', quality: '720p', expiresAt: Math.floor(Date.now() / 1000) - 10 })
  ).toString('base64url');
  const expiredRes = await routes.stream(new Request('https://example.com/api/stream/' + expiredToken), expiredToken);
  assert.equal(expiredRes.status, 403);

  // Removed quality after ticket issued -> 404
  delete episodeSources['720p'];
  const removedRes = await routes.stream(new Request('https://example.com/api/stream/' + token), token);
  assert.equal(removedRes.status, 404);

  // 4. bindQuality client switch & height verification
  global.location = { href: 'https://donghuatamil.site/watch/tales/3', origin: 'https://donghuatamil.site' };
  global.Option = class Option {
    constructor(text, value) {
      this.text = text;
      this.value = value;
    }
  };

  const listeners = new Map();
  let playCalled = 0;
  let nextHeight = 1080;
  const video = {
    currentTime: 0,
    duration: 1200,
    playbackRate: 1.5,
    paused: false,
    videoHeight: 0,
    src: '',
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type, fn) {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
    removeAttribute(attr) {
      if (attr === 'src') this.src = '';
    },
    load() {
      this.videoHeight = nextHeight;
      const fn = listeners.get('loadedmetadata');
      if (fn) {
        listeners.delete('loadedmetadata');
        fn();
      }
    },
    pause() {
      this.paused = true;
    },
    play() {
      this.paused = false;
      playCalled += 1;
      return Promise.resolve();
    },
  };

  const menu = {
    disabled: false,
    value: '',
    options: [],
    onchange: null,
    replaceChildren(...opts) {
      this.options = opts;
    },
  };
  const notices = [];
  const ctrl = bindQuality(
    video,
    menu,
    async (q) => ({
      ok: true,
      quality: q || '1080p',
      qualities: ['Original', '1080p', '720p', '480p'],
      expiresAt: Math.floor(Date.now() / 1000) + 600,
      streamUrl: `/api/stream/tok_${q || '1080p'}`,
    }),
    (msg) => notices.push(msg)
  );

  // Initial load 1080p
  await ctrl.change('1080p', 0, true);
  assert.equal(menu.value, '1080p');
  assert.equal(video.playbackRate, 1.5);
  assert.equal(playCalled, 1);

  // Switch to 720p preserving time & speed
  video.currentTime = 42.5;
  nextHeight = 720;
  await ctrl.change('720p', video.currentTime, true);
  assert.equal(menu.value, '720p');
  assert.equal(video.currentTime, 42.5);
  assert.equal(video.playbackRate, 1.5);
  assert.equal(playCalled, 2);

  // Mismatched videoHeight for 480p (returns 360) -> fails and restores 720p
  nextHeight = 360;
  await ctrl.change('480p', video.currentTime, true);
  assert.equal(menu.value, '720p');
  assert.equal(notices.at(-1), 'Stream unavailable. Retry or choose another quality.');

  // Dispose cleans up
  ctrl.dispose();
  assert.equal(menu.onchange, null);
  assert.equal(video.src, '');

  console.log('ALL DRIVE QUALITY SWITCHING CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const { driveHandler } = await import('../utils/drive.mjs');
  const samplePath = path.join(__dirname, 'sample-drive-test.mp4');
  const clip = fs.existsSync(samplePath)
    ? fs.readFileSync(samplePath)
    : Buffer.concat([Buffer.from('00000018667479706d703432', 'hex'), Buffer.alloc(512 * 1024, 0xaa)]);

  const mock = async (url, { headers: h }) => {
    if (!h.Range) return new Response(clip, { headers: { 'Content-Type': 'video/mp4' } });
    const [, a, b] = h.Range.match(/bytes=(\d+)-(\d*)/);
    const end = Math.min(clip.length - 1, Number(b || clip.length - 1));
    if (+a > end) {
      return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + clip.length } });
    }
    return new Response(clip.subarray(+a, end + 1), {
      status: 206,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Range': 'bytes ' + a + '-' + end + '/' + clip.length,
        'Content-Length': String(end - a + 1),
      },
    });
  };

  const serve = driveHandler(
    async (r, id) => (id === 'gone' ? null : { provider: 'gdrive', allowed: id === 'test', fileId: 'demo' }),
    async () => 'fake',
    mock
  );
  const req = (range) => new Request('https://test.local/', { headers: range ? { Range: range } : {} });
  for (const [id, r, status] of [
    ['test', '', 200],
    ['test', 'bytes=0-1', 206],
    ['test', 'bytes=99999999-', 416],
    ['test', 'bytes=0-1,3-4', 416],
    ['locked', '', 403],
    ['gone', '', 404],
  ]) {
    const response = await serve(req(r), id);
    assert.equal(response.status, status);
    if (status === 206) assert.equal((await response.arrayBuffer()).byteLength, 2);
  }
  console.log('6 route checks passed');

  const chunks = [];
  for (let p = 0; p < clip.length; p += 65536) {
    const r = await serve(req('bytes=' + p + '-' + (p + 65535)), 'test');
    assert.equal(r.status, 206);
    chunks.push(Buffer.from(await r.arrayBuffer()));
  }
  assert.deepEqual(Buffer.concat(chunks), clip);
  console.log('Byte comparison passed', chunks.length);

  const { mountDrive } = await import('../../client/src/utils/drivePlayer.mjs');
  const v = {
    currentTime: 0,
    paused: true,
    readyState: 1,
    duration: 24,
    muted: false,
    play() {
      this.paused = false;
      this.onplay();
    },
    pause() {
      this.paused = true;
      this.onpause();
    },
    removeAttribute() {
      delete this.src;
    },
    load() {},
  };
  const els = { video: v, input: {}, output: {}, span: {}, select: {} };
  const buttons = Array.from({ length: 6 }, () => ({}));
  const box = {
    querySelector: (s) => els[s],
    querySelectorAll: () => buttons,
    remove() {
      this.gone = true;
    },
  };
  const dispose = mountDrive({ firstElementChild: box }, 'sample', 3);
  v.onloadedmetadata();
  assert.equal(v.currentTime, 3);
  await buttons[0].onclick();
  assert.equal(v.paused, false);
  buttons[2].onclick();
  assert.equal(v.currentTime, 13);
  buttons[1].onclick();
  assert.equal(v.currentTime, 3);
  els.input.value = 15;
  els.input.oninput();
  assert.equal(v.currentTime, 15);
  buttons[3].onclick();
  assert.equal(v.muted, true);
  els.select.onchange({ target: { value: '1.5x' } });
  assert.equal(v.playbackRate, 1.5);
  dispose();
  assert(v.paused && box.gone && !v.src);
  console.log('Mock controls passed');
})();

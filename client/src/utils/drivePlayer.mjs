// Browser only. Use a dedicated empty mount inside the watch page.
export function mountDrive(host, id, resume = 0, onProgress = () => {}) {
  host.innerHTML = `<div class="dt-drive">
    <video playsinline preload="metadata" aria-label="Episode"></video>
    <div class="dt-bar">
      <input type="range" min="0" max="1" step="0.1" value="0" aria-label="Seek">
      <button type="button">Play</button>
      <button type="button" aria-label="Back ten seconds">−10</button>
      <button type="button" aria-label="Forward ten seconds">+10</button>
      <button type="button">Mute</button>
      <select aria-label="Speed"><option>0.75x</option><option selected>1x</option>
        <option>1.25x</option><option>1.5x</option><option>2x</option></select>
      <button type="button" aria-label="Fullscreen">⛶</button>
      <output></output><span role="status"></span>
    </div></div>`;
  const box = host.firstElementChild;
  const el = (s) => box.querySelector(s);
  const v = el('video'),
    seek = el('input'),
    msg = el('span');
  const [play, back, next, mute, full] = box.querySelectorAll('button');
  const clock = (n) => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
  const sync = () => {
    const end = Number.isFinite(v.duration) ? v.duration : 0;
    seek.max = end || 1;
    seek.value = v.currentTime;
    seek.disabled = back.disabled = next.disabled = !end;
    el('output').textContent = clock(v.currentTime) + ' / ' + clock(end);
    play.textContent = v.paused ? 'Play' : 'Pause';
    mute.textContent = v.muted ? 'Unmute' : 'Mute';
  };
  const toggle = async () => {
    if (!v.paused) return v.pause();
    try {
      await v.play();
    } catch {
      msg.textContent = 'Playback unavailable. Tap Play to retry.';
    }
  };
  play.onclick = v.onclick = toggle;
  back.onclick = () => {
    v.currentTime = Math.max(0, v.currentTime - 10);
  };
  next.onclick = () => {
    v.currentTime = Math.min(v.duration, v.currentTime + 10);
  };
  seek.oninput = () => {
    v.currentTime = Number(seek.value);
  };
  mute.onclick = () => {
    v.muted = !v.muted;
  };
  el('select').onchange = (e) => {
    v.playbackRate = parseFloat(e.target.value);
  };
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (box.requestFullscreen) await box.requestFullscreen();
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
      else throw Error();
    } catch {
      msg.textContent = 'Fullscreen unavailable on this device.';
    }
  };
  v.onloadedmetadata = () => {
    if (resume > 0 && resume < v.duration) v.currentTime = resume;
    sync();
  };
  v.onplay = v.onpause = v.onvolumechange = sync;
  v.onplaying = () => {
    msg.textContent = '';
  };
  v.onerror = () => {
    msg.textContent = 'Unable to load this episode. Check access and retry.';
  };
  v.ontimeupdate = () => {
    sync();
    if (v.readyState >= 1) onProgress(v.currentTime, v.duration);
  };
  sync();
  v.src = '/api/episodes/' + encodeURIComponent(id) + '/drive';
  return () => {
    v.ontimeupdate = v.onerror = v.onloadedmetadata = null;
    v.pause();
    v.removeAttribute('src');
    v.load();
    box.remove();
  };
}

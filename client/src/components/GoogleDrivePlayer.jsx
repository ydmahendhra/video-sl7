import { useRef, useState } from 'react';
import { Settings, RotateCcw } from 'lucide-react';

export function extractGoogleDriveFileId(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  if (/^[a-zA-Z0-9_-]{18,128}$/.test(input)) return input;
  const localStreamMatch = input.match(/\/api\/media\/(?:stream|file)\/([a-zA-Z0-9_-]{10,128})/);
  if (localStreamMatch?.[1]) return localStreamMatch[1];
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('drive.google.com') && !host.includes('docs.google.com')) {
      return '';
    }
    const pathMatch = parsed.pathname.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,128})/);
    if (pathMatch?.[1]) return pathMatch[1];
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,128}$/.test(idParam)) return idParam;
  } catch {
    // ignore
  }
  return '';
}

export default function GoogleDrivePlayer({
  episodeId = '', videoUrl = '', sources = [], poster = '', initialTime = 0, onProgress, onEnded,
}) {
  const videoRef = useRef(null);
  const lastProgress = useRef(0);
  const restore = useRef({ time: initialTime, playing: false, rate: 1, muted: false, volume: 1 });
  const [quality, setQuality] = useState('Original');
  const [attempt, setAttempt] = useState(0);
  const [dimensions, setDimensions] = useState('');
  const [notice, setNotice] = useState('');
  const [rate, setRate] = useState(1);
  const [failed, setFailed] = useState(false);
  const choices = ['Original', ...['1080p', '720p', '480p', '360p'].filter(q =>
    sources.length > 1 && sources.some(s => s.quality === q))];
  const previewId = extractGoogleDriveFileId(videoUrl);
  const src = episodeId
    ? `/api/episodes/${encodeURIComponent(episodeId)}/drive?quality=${quality}&r=${attempt}`
    : previewId ? '/api/media/stream/' + previewId : videoUrl;

  function switchTo(next, message = '') {
    const v = videoRef.current;
    if (v && v.readyState >= 1 && !v.error) {
      restore.current = { time: v.currentTime, playing: !v.paused, rate: v.playbackRate,
        volume: v.volume, muted: v.muted };
      v.pause();
    }
    setDimensions('');
    setNotice(message);
    setFailed(false);
    setQuality(next);
    setAttempt(n => n + 1);
  }

  function unavailable() {
    if (quality !== 'Original') {
      switchTo('Original', quality + ' unavailable. Using Original.');
    } else {
      setFailed(true);
      setNotice('Unable to load this video. Check Drive access or retry.');
    }
  }

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl bg-[#0B1020]">
      <div className="google-drive-player-container">
        <video key={src} ref={videoRef} id="google-drive-player" src={src}
          poster={poster || undefined} controls playsInline preload="metadata" controlsList="nodownload"
          onLoadedMetadata={e => {
            const v = e.currentTarget;
            const saved = restore.current;
            setDimensions(v.videoWidth + ' × ' + v.videoHeight);
            v.playbackRate = saved.rate;
            v.muted = saved.muted;
            v.volume = saved.volume;
            if (saved.time > 0 && saved.time < v.duration) v.currentTime = saved.time;
            if (saved.playing) v.play().catch(() => {
              if (v === videoRef.current) setNotice('Tap Play to resume.');
            });
          }}
          onRateChange={e => setRate(e.currentTarget.playbackRate)}
          onTimeUpdate={e => {
            const v = e.currentTarget;
            if (v.readyState >= 1 && Date.now() - lastProgress.current >= 4000) {
              lastProgress.current = Date.now();
              onProgress?.(v.currentTime, v.duration);
            }
          }}
          onEnded={e => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d)) onProgress?.(d, d);
            onEnded?.();
          }}
          onError={unavailable}
        />
      </div>
      <div className="dt-drive-settings">
        <label><Settings size={16} aria-hidden="true" /> Quality
          <select aria-label="Video quality" value={quality} onChange={e => switchTo(e.target.value)}>
            {choices.map(q => <option key={q}>{q}</option>)}
          </select>
        </label>
        <output aria-label="Decoded dimensions">{dimensions}</output>
        <label>Speed
          <select aria-label="Playback speed" value={rate} onChange={e => {
            const speed = Number(e.target.value);
            restore.current.rate = speed;
            videoRef.current.playbackRate = speed;
            setRate(speed);
          }}>
            {[...new Set([0.5, 0.75, 1, 1.25, 1.5, 2, rate])].map(x =>
              <option key={x} value={x}>{x}×</option>)}
          </select>
        </label>
        {notice && <span role="status">{notice}</span>}
        {failed && <button type="button" onClick={() => switchTo('Original')}>
          <RotateCcw size={16} /> Retry
        </button>}
      </div>
    </div>
  );
}

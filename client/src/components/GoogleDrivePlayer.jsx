import { useImperativeHandle, useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, RotateCw, Volume2, VolumeX, Maximize, Minimize } from 'lucide-react';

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

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

export default function GoogleDrivePlayer({
  startRef, preparing = false,
  episodeId = '', videoUrl = '', sources = [], poster = '', initialTime = 0, onProgress, onEnded, onPlaybackStarted, fullscreenAd,
}) {
  const videoRef = useRef(null);
  const frame = useRef(null);
  const timer = useRef(null);
  const [starting, setStarting] = useState(false);
  const started = useRef(false);
  const retries = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  function reveal() {
    clearTimeout(timer.current);
    setHidden(false);
    if (!videoRef.current?.paused) timer.current = setTimeout(() => setHidden(true), 3200);
  }

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('fullscreenchange', sync);
    };
  }, []);

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled && frame.current.requestFullscreen) await frame.current.requestFullscreen();
      else videoRef.current.webkitEnterFullscreen();
    } catch {
      setNotice('Fullscreen unavailable.');
    }
  }

  function start(v) {
    setNotice('');
    setFailed(false);
    setStarting(true);
    v.play().catch(error => {
      if (v !== videoRef.current || v.error || error.name === 'AbortError') return;
      setStarting(false);
      setNotice('Tap Play to resume.');
    });
  }

  function toggle() {
    const v = videoRef.current;
    if (failed || v.error) {
      retries.current = 0;
      v.load();
      start(v);
    } else if (v.paused) {
      retries.current = 0;
      start(v);
    } else v.pause();
  }

  useImperativeHandle(startRef, () => () => {
    const v = videoRef.current;
    if (v && (v.paused || v.error)) toggle();
  });

  function seek(target) {
    const v = videoRef.current;
    if (Number.isFinite(v.duration)) v.currentTime = Math.max(0, Math.min(v.duration, target));
    reveal();
  }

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

  // A play request can stay pending forever if Drive stops sending data.
  // Retry only startup, never restart an episode during ordinary buffering.
  useEffect(() => {
    if (!starting || started.current) return;
    const v = videoRef.current;
    const timeout = setTimeout(() => {
      if (v !== videoRef.current || v.paused || started.current) return;
      if (retries.current === 0) {
        retries.current++;
        switchTo(quality, 'Drive is slow. Retrying…', true);
      } else {
        v.pause();
        setStarting(false);
        setFailed(true);
        setNotice('Video did not start. Check your connection and retry.');
      }
    }, 12000);
    return () => clearTimeout(timeout);
  }, [starting, src]);

  useEffect(() => {
    started.current = false;
    if (restore.current.playing) start(videoRef.current);
  }, [src]);

  function switchTo(next, message = '', resume = false) {
    const v = videoRef.current;
    if (v && v.readyState >= 1 && !v.error) {
      restore.current = { time: v.currentTime, playing: !v.paused, rate: v.playbackRate,
        volume: v.volume, muted: v.muted };
      v.pause();
    }
    if (resume) restore.current.playing = true;
    setStarting(false);
    setPlaying(false);
    setHidden(false);
    setDimensions('');
    setNotice(message);
    setFailed(false);
    setQuality(next);
    setAttempt(n => n + 1);
  }

  function unavailable() {
    setStarting(false);
    setPlaying(false);
    setHidden(false);
    if (!started.current && starting && retries.current === 0) {
      retries.current++;
      switchTo('Original', 'Retrying video…', true);
      return;
    }
    if (quality !== 'Original') {
      switchTo('Original', quality + ' unavailable. Using Original.');
    } else {
      setFailed(true);
      setNotice('Unable to load this video. Check Drive access or retry.');
    }
  }

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl bg-[#0B1020]">
      <div className="google-drive-player-container" data-fullscreen-ad={full && Boolean(fullscreenAd)} ref={frame}
        onPointerMove={e => { if (e.pointerType === 'mouse') reveal(); }} onKeyDown={reveal} onFocus={reveal}>
        <video key={src} ref={videoRef} id="google-drive-player" src={src}
          poster={poster || undefined} playsInline preload={episodeId && !preparing ? "auto" : "metadata"} controlsList="nodownload"
          onClick={() => hidden && playing ? reveal() : toggle()}
          onPlaying={() => {
            started.current = true;
            onPlaybackStarted?.();
            setStarting(false);
            setPlaying(true);
            setNotice('');
            reveal();
          }}
          onPause={() => { setStarting(false); setPlaying(false); reveal(); }}
          onVolumeChange={e => setMuted(e.currentTarget.muted)}
          onDurationChange={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onLoadedMetadata={e => {
            const v = e.currentTarget;
            const saved = restore.current;
            setDimensions(v.videoWidth + ' × ' + v.videoHeight);
            v.playbackRate = saved.rate;
            v.muted = saved.muted;
            if (v.volume !== saved.volume) v.volume = saved.volume;
            if (saved.time > 0 && saved.time < v.duration) v.currentTime = saved.time;
            saved.playing = false;
          }}
          onRateChange={e => setRate(e.currentTarget.playbackRate)}
          onTimeUpdate={e => {
            const v = e.currentTarget;
            setTime(v.currentTime);
            if (!preparing && v.readyState >= 1 && Date.now() - lastProgress.current >= 4000) {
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
        {(notice || starting) && <div className="drive-note" role="status">{notice || 'Loading video…'}
          {failed && <button type="button" onClick={toggle}>Retry</button>}
        </div>}
        <div className="drive-controls" data-hidden={playing && hidden} onPointerDown={reveal}>
          <div className="drive-track">
            <span>{clock(time)}</span>
            <input type="range" aria-label="Seek" min="0" max={duration} step="0.1"
              value={Math.min(time, duration)} onChange={e => seek(Number(e.target.value))} />
            <span>{clock(duration)}</span>
          </div>
          <div className="drive-actions">
            <button type="button" aria-label={starting ? 'Cancel loading' : playing ? 'Pause' : 'Play'} onClick={toggle}>
              {starting ? <RotateCw className="animate-spin" /> : playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <button type="button" aria-label="Back 10 seconds" onClick={() => seek(videoRef.current.currentTime - 10)}>
              <RotateCcw /><b>10</b>
            </button>
            <button type="button" aria-label="Forward 10 seconds" onClick={() => seek(videoRef.current.currentTime + 10)}>
              <RotateCw /><b>10</b>
            </button>
            <button type="button" aria-label={muted ? 'Unmute' : 'Mute'}
              onClick={() => { videoRef.current.muted = !videoRef.current.muted; }}>
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <select aria-label="Video quality" title={'Quality ' + dimensions} value={quality}
              onChange={e => switchTo(e.target.value)}>
              {choices.map(q => <option key={q} value={q}>{q}</option>)}
              {dimensions && <option disabled value="dimensions">{dimensions}</option>}
            </select>
            <select aria-label="Playback speed" title="Speed" value={rate} onChange={e => {
              const speed = Number(e.target.value);
              restore.current.rate = speed;
              videoRef.current.playbackRate = speed;
              setRate(speed);
            }}>
              {[...new Set([0.5, 0.75, 1, 1.25, 1.5, 2, rate])].map(x =>
                <option key={x} value={x}>{x}×</option>)}
            </select>
            <button type="button" aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={fullscreen}>
              {full ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
        {full && fullscreenAd}
      </div>
    </div>
  );
}



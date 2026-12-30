import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Play, RotateCcw } from 'lucide-react';
import { bindQuality } from '../utils/driveSwitch.mjs';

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
  episodeId = '',
  videoUrl = '',
  poster = '',
  initialTime = 0,
  onProgress,
  onEnded,
}) {
  const videoRef = useRef(null);
  const menuRef = useRef(null);
  const statusRef = useRef(null);
  const playerRef = useRef(null);
  const lastProgressAtRef = useRef(0);
  const endedSentRef = useRef(false);
  const [fatalError, setFatalError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [hasStarted, setHasStarted] = useState(false);

  useEffect(() => {
    endedSentRef.current = false;
    setFatalError('');
    setHasStarted(false);
    const video = videoRef.current;
    const menu = menuRef.current;
    if (!video) return undefined;

    if (!episodeId) {
      if (!videoUrl) {
        setFatalError('No Google Drive stream URL available.');
        return undefined;
      }
      video.src = videoUrl;
      return () => {
        video.pause();
        video.removeAttribute('src');
        video.load();
      };
    }

    if (!menu) return undefined;

    const notify = (text) => {
      if (statusRef.current) {
        statusRef.current.textContent = text || '';
      }
    };

    const controller = bindQuality(
      video,
      menu,
      async (quality, opts = {}) => {
        const res = await fetch(`/api/videos/${encodeURIComponent(episodeId)}/ticket`, {
          method: 'POST',
          credentials: 'include',
          signal: opts.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quality: quality || '' }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || 'Ticket rejected');
        }
        return data;
      },
      notify
    );

    playerRef.current = controller;
    notify('Tap Play to load video');
    menu.replaceChildren(new Option('On-demand', ''));
    menu.disabled = true;

    return () => {
      controller.dispose();
      playerRef.current = null;
    };
  }, [episodeId, videoUrl, initialTime, retryKey]);

  const handleStartPlayback = () => {
    if (hasStarted) return;
    setHasStarted(true);
    if (episodeId && playerRef.current) {
      if (statusRef.current) statusRef.current.textContent = '';
      playerRef.current.change('', Number(initialTime) || 0, true);
    } else if (videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  };

  if (fatalError) {
    return (
      <div className="google-drive-player-container flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="mb-3 h-10 w-10 text-amber-400" />
        <p className="font-display text-base font-bold text-white sm:text-lg">
          Google Drive Video Unavailable
        </p>
        <p className="mt-1.5 max-w-md text-xs text-[#8496B8]">{fatalError}</p>
        <button
          type="button"
          onClick={() => {
            setFatalError('');
            setRetryKey((k) => k + 1);
          }}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#1558C9] px-5 py-2 text-xs font-bold text-white hover:bg-[#1045A1]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Retry Playback
        </button>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      <div className="google-drive-player-container relative">
        <video
          ref={videoRef}
          id="google-drive-player"
          poster={poster || undefined}
          controls
          playsInline
          preload="none"
          controlsList="nodownload"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            background: '#000',
            display: 'block',
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.readyState < 1) return;
            const now = Date.now();
            if (now - lastProgressAtRef.current >= 4000 && typeof onProgress === 'function') {
              lastProgressAtRef.current = now;
              onProgress(v.currentTime, v.duration);
            }
          }}
          onEnded={(e) => {
            const v = e.currentTarget;
            if (!endedSentRef.current) {
              endedSentRef.current = true;
              if (typeof onProgress === 'function' && Number.isFinite(v.duration)) {
                onProgress(v.duration, v.duration);
              }
              onEnded?.();
            }
          }}
        />
        {episodeId && !hasStarted && (
          <button
            type="button"
            onClick={handleStartPlayback}
            aria-label="Play Google Drive video"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 text-white transition hover:bg-black/35"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1558C9] shadow-lg">
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            </span>
            <span className="text-xs font-bold tracking-wide text-white/95">Tap to Play</span>
          </button>
        )}
      </div>

      {episodeId && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#CBD5E8]">
          <label className="inline-flex items-center gap-2 font-semibold">
            <span>Quality</span>
            <select
              ref={menuRef}
              id="drive-quality"
              aria-label="Video quality"
              className="rounded-lg border border-[#1558C9]/45 bg-[#0B0E17] px-2.5 py-1.5 text-xs font-bold text-white focus:border-[#1558C9] focus:outline-none disabled:opacity-50"
            />
          </label>
          <span ref={statusRef} id="drive-status" role="status" className="text-[11px] text-[#94A3C0]" />
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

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
  const lastProgressAtRef = useRef(0);
  const endedSentRef = useRef(false);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  const streamSrc = episodeId
    ? `/api/episodes/${encodeURIComponent(episodeId)}/drive${retryKey > 0 ? `?r=${retryKey}` : ''}`
    : videoUrl;

  useEffect(() => {
    setError('');
    endedSentRef.current = false;
    const video = videoRef.current;
    return () => {
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [streamSrc]);

  if (!streamSrc || error) {
    return (
      <div className="google-drive-player-container flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="mb-3 h-10 w-10 text-amber-400" />
        <p className="font-display text-base font-bold text-white sm:text-lg">
          Google Drive Video Unavailable
        </p>
        <p className="mt-1.5 max-w-md text-xs text-[#8496B8]">
          {error || 'Unable to load this episode stream. Please check access and retry.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setError('');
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
    <div className="google-drive-player-container">
      <video
        ref={videoRef}
        id="google-drive-player"
        src={streamSrc}
        poster={poster || undefined}
        controls
        playsinline="true"
        preload="metadata"
        controlsList="nodownload"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          background: '#000',
          display: 'block',
        }}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (initialTime > 0 && Number.isFinite(v.duration) && initialTime < v.duration) {
            try {
              v.currentTime = initialTime;
            } catch {
              // ignore seek error before ready
            }
          }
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
        onError={() => {
          setError('Unable to stream this Google Drive video. Check permissions or retry.');
        }}
      />
    </div>
  );
}

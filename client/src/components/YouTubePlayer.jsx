import { useEffect, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

function extractYouTubeId(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : '';
      }
      const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      return match?.[1] || '';
    }
  } catch {
    return '';
  }
  return '';
}

export default function YouTubePlayer({ videoId, originalUrl, embedUrl, embedError, title, onPlaybackStarted }) {
  const iframeRef = useRef(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeFailed, setIframeFailed] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [replayKey, setReplayKey] = useState(0);

  const resolvedId = videoId || extractYouTubeId(originalUrl);
  const rawEmbedUrl =
    embedUrl || (resolvedId ? `https://www.youtube.com/embed/${resolvedId}` : '');

  const resolvedEmbedUrl = (() => {
    if (!rawEmbedUrl) return '';
    try {
      const parsed = new URL(rawEmbedUrl);
      parsed.searchParams.set('rel', '0');
      parsed.searchParams.set('autoplay', replayKey > 0 ? '1' : '0');
      parsed.searchParams.set('playsinline', '1');
      parsed.searchParams.set('fs', '0');
      parsed.searchParams.set('enablejsapi', '1');
      if (typeof window !== 'undefined' && window.location?.origin) {
        parsed.searchParams.set('origin', window.location.origin);
      }
      return parsed.toString();
    } catch {
      return rawEmbedUrl;
    }
  })();

  useEffect(() => {
    setIframeLoaded(false);
    setIframeFailed(false);
    setHasEnded(false);

    if (embedError || !resolvedEmbedUrl) {
      console.error('[YouTubePlayer] Playback Error', {
        videoProvider: 'youtube',
        originalUrl,
        videoId: resolvedId || null,
        embedUrl: resolvedEmbedUrl || null,
        playbackError: embedError || 'Invalid or missing YouTube video ID',
      });
    }
  }, [embedError, originalUrl, resolvedEmbedUrl, resolvedId]);

  useEffect(() => {
    function handleMessage(event) {
      if (event.source !== iframeRef.current?.contentWindow) return;
      let host;
      try { host = new URL(event.origin).hostname; } catch { return; }
      if (!['youtube.com', 'youtube-nocookie.com'].some(domain => host === domain || host.endsWith('.' + domain))) return;
      let payload = event.data;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      const state =
        payload?.event === 'onStateChange'
          ? payload.info
          : payload?.event === 'infoDelivery'
            ? payload?.info?.playerState
            : null;

      if (state === 0) {
        // Video ended: stop playback immediately and prevent end-screen recommendations
        try {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'stopVideo', args: [] }),
            '*'
          );
        } catch {
          // Ignore postMessage failure cleanly
        }
        setHasEnded(true);
      } else if (state === 1) {
        setHasEnded(false);
        onPlaybackStarted?.();
      }
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onPlaybackStarted]);

  function handleIframeLoad() {
    setIframeLoaded(true);
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: 'donghua-yt-player' }),
        '*'
      );
    } catch {
      // Ignore
    }
  }

  function handleReplay() {
    setHasEnded(false);
    setIframeLoaded(false);
    setReplayKey((prev) => prev + 1);
  }

  if (embedError || !resolvedEmbedUrl || iframeFailed) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-[#1558C9]/35 bg-[#030407] p-6 text-center shadow-cardBlue">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/150/15 text-rose-400">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h2 className="font-display text-lg font-extrabold text-white">
          This video cannot be embedded.
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-300">
          The video owner may have disabled embedding.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {!iframeLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#030407]">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D4FF24] border-t-transparent" />
          <p className="mt-3 text-xs font-semibold text-blue-100">Loading Player...</p>
        </div>
      )}

      <iframe
        ref={iframeRef}
        key={`${resolvedEmbedUrl}-${replayKey}`}
        src={resolvedEmbedUrl}
        title={title || 'Video Player'}
        className="h-full w-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={handleIframeLoad}
        onError={() => {
          console.error('[YouTubePlayer] Iframe load error', {
            videoProvider: 'youtube',
            originalUrl,
            videoId: resolvedId,
            embedUrl: resolvedEmbedUrl,
            playbackError: 'YouTube embed iframe failed to load',
          });
          setIframeFailed(true);
        }}
      />

      {/* Stopped-at-end overlay so no related videos grid or next video plays */}
      {hasEnded && (
        <div className="absolute inset-0 z-[980] flex flex-col items-center justify-center bg-[#030407]/95 p-6 text-center">
          <p className="font-display text-lg font-bold text-white sm:text-xl">
            Playback Finished
          </p>
          <p className="mt-1 text-xs text-blue-200 sm:text-sm">
            {title || 'This video has ended.'}
          </p>
          <button
            type="button"
            onClick={handleReplay}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1558C9] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1045A1]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Watch Again
          </button>
        </div>
      )}
    </div>
  );
}


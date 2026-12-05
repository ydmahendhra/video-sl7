import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';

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

export default function YouTubePlayer({ videoId, originalUrl, embedUrl, embedError, title }) {
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeFailed, setIframeFailed] = useState(false);

  const resolvedId = videoId || extractYouTubeId(originalUrl);
  const rawEmbedUrl =
    embedUrl || (resolvedId ? `https://www.youtube.com/embed/${resolvedId}?rel=0` : '');
  const resolvedEmbedUrl = (() => {
    if (!rawEmbedUrl) return '';
    try {
      const parsed = new URL(rawEmbedUrl);
      parsed.searchParams.set('fs', '0');
      return parsed.toString();
    } catch {
      return rawEmbedUrl;
    }
  })();

  useEffect(() => {
    setIframeLoaded(false);
    setIframeFailed(false);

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

  if (embedError || !resolvedEmbedUrl || iframeFailed) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-blue-200 bg-[#0B1B3B] p-6 text-center shadow-cardBlue">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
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
    <div className="relative aspect-video w-full overflow-hidden bg-black">
      {!iframeLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0B1B3B]">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#38BDF8] border-t-transparent" />
          <p className="mt-3 text-xs font-semibold text-blue-100">Loading Player...</p>
        </div>
      )}

      <iframe
        key={resolvedEmbedUrl}
        src={resolvedEmbedUrl}
        title={title || 'Video Player'}
        className="h-full w-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setIframeLoaded(true)}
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
    </div>
  );
}

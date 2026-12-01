import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';

export default function RumblePlayer({ originalUrl, embedUrl, embedError, title }) {
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeFailed, setIframeFailed] = useState(false);

  useEffect(() => {
    setIframeLoaded(false);
    setIframeFailed(false);

    if (embedError || !embedUrl) {
      console.error('[RumblePlayer] Playback Error', {
        videoProvider: 'rumble',
        originalUrl,
        embedUrl: embedUrl || null,
        playbackError: embedError || 'Missing Rumble embed URL',
      });
    }
  }, [embedUrl, embedError, originalUrl]);

  if (embedError || !embedUrl || iframeFailed) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-rose-500/30 bg-[#0B0F19] p-6 text-center shadow-2xl">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h2 className="font-display text-lg font-extrabold text-white">
          Unable to play this video.
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-300">
          This Rumble video may not allow embedding or may be unavailable.
        </p>
        <p className="mt-1 text-xs text-slate-400">Please try again later.</p>
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
      {!iframeLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0B0F19]">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#7B2CFF] border-t-transparent" />
          <p className="mt-3 text-xs font-semibold text-slate-300">Loading Rumble Player...</p>
        </div>
      )}

      <iframe
        key={embedUrl}
        src={embedUrl}
        title={title || 'Rumble Video Player'}
        className="h-full w-full border-0"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setIframeLoaded(true)}
        onError={() => {
          console.error('[RumblePlayer] Iframe load error', {
            videoProvider: 'rumble',
            originalUrl,
            embedUrl,
            playbackError: 'Rumble embed iframe failed to load',
          });
          setIframeFailed(true);
        }}
      />
    </div>
  );
}

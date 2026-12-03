import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';
import DirectVideoPlayer from './DirectVideoPlayer';
import YouTubePlayer from './YouTubePlayer';
import RumblePlayer from './RumblePlayer';
import PlayerBrandOverlay from './PlayerBrandOverlay';
import { DEFAULT_BRAND_NAME, DEFAULT_LOGO_URL } from '../config/branding';
import { useAuth } from '../context/AuthContext';

/**
 * Provider registry: add future providers (e.g. vimeo) here without rewriting WatchPage.
 */
const PROVIDER_PLAYERS = {
  direct: DirectVideoPlayer,
  youtube: YouTubePlayer,
  rumble: RumblePlayer,
};

function detectFallbackProvider(url) {
  const input = String(url || '').trim();
  if (!input) return null;
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'youtu.be' ||
      host === 'www.youtu.be' ||
      host.includes('youtube.com') ||
      host.includes('youtube-nocookie.com')
    ) {
      return 'youtube';
    }
    if (host === 'rumble.com' || host.endsWith('.rumble.com')) {
      return 'rumble';
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Unified VideoPlayer component selecting the right provider player internally
 * and rendering the non-intrusive Donghua Tamil branding overlay + player frame
 * across Rumble, YouTube, and Direct video providers.
 */
export default function VideoPlayer({
  provider,
  videoProvider,
  videoUrl = '',
  videoId = '',
  embedUrl = null,
  embedError = null,
  playbackError = null,
  sources = [],
  poster,
  title,
  initialTime = 0,
  onProgress,
  onProgressUpdate,
  onEnded,
  showBrandOverlay = true,
}) {
  const { brandLogo } = useAuth();
  const wrapperRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const resolvedError = embedError || playbackError || null;
  const resolvedOnProgress = onProgress || onProgressUpdate;
  const rawUrl = videoUrl || sources?.[0]?.url || '';
  const detectedFromUrl = detectFallbackProvider(rawUrl);
  const activeProvider =
    (provider || videoProvider) && (provider || videoProvider) !== 'direct'
      ? provider || videoProvider
      : detectedFromUrl || 'direct';

  const hasPlayableTarget =
    activeProvider === 'youtube'
      ? Boolean(embedUrl || videoId || rawUrl)
      : activeProvider === 'rumble'
        ? Boolean(embedUrl)
        : Array.isArray(sources) && sources.length > 0;

  useEffect(() => {
    function handleFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  function toggleContainerFullscreen() {
    const el = wrapperRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  let playerElement = null;

  if (activeProvider === 'youtube') {
    const YouTubeComponent = PROVIDER_PLAYERS.youtube;
    playerElement = (
      <YouTubeComponent
        videoId={videoId}
        originalUrl={rawUrl}
        embedUrl={embedUrl}
        embedError={resolvedError}
        title={title}
      />
    );
  } else if (activeProvider === 'rumble') {
    const RumbleComponent = PROVIDER_PLAYERS.rumble;
    playerElement = (
      <RumbleComponent
        originalUrl={rawUrl}
        embedUrl={embedUrl}
        embedError={resolvedError}
        title={title}
      />
    );
  } else {
    const DirectComponent = PROVIDER_PLAYERS.direct;
    playerElement = (
      <DirectComponent
        sources={sources}
        poster={poster}
        title={title}
        initialTime={initialTime}
        onProgress={resolvedOnProgress}
        onEnded={onEnded}
      />
    );
  }

  const showOverlay = showBrandOverlay && !resolvedError && hasPlayableTarget;
  const resolvedLogo = brandLogo || DEFAULT_LOGO_URL;

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'flex flex-col justify-center bg-black'
          : 'overflow-hidden rounded-2xl border border-white/10 bg-[#050507] shadow-2xl'
      }
    >
      {/* Video Canvas + Non-Blocking Top-Right Corner Branding */}
      <div className="relative w-full bg-black">
        {playerElement}
        {showOverlay && <PlayerBrandOverlay position="top-right" />}
      </div>

      {/* Website Branding & Theater Bar Below Embed (Never Covers Third-Party Controls/Logo) */}
      {showOverlay && activeProvider !== 'direct' && (
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-[#090A0F] px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2.5">
            <img
              src={resolvedLogo}
              alt={DEFAULT_BRAND_NAME}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/logo.png')) {
                  e.currentTarget.src = '/logo.png';
                }
              }}
              className="h-4 w-auto object-contain sm:h-5"
            />
            <span className="hidden text-[11px] font-medium text-slate-400 sm:inline">
              • Streaming via official {activeProvider === 'youtube' ? 'YouTube' : 'Rumble'} embed
            </span>
          </div>

          <button
            type="button"
            onClick={toggleContainerFullscreen}
            title={isFullscreen ? 'Exit Theater Fullscreen' : 'Theater Fullscreen'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#050507] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-[#F5B942]/60 hover:text-[#F5B942]"
          >
            {isFullscreen ? (
              <>
                <Minimize className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

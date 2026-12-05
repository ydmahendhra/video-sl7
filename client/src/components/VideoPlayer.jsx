import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';
import DirectVideoPlayer from './DirectVideoPlayer';
import YouTubePlayer from './YouTubePlayer';
import RumblePlayer from './RumblePlayer';
import PlayerBrandOverlay from './PlayerBrandOverlay';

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
 * Unified VideoPlayer component selecting the right provider player internally,
 * keeping overlays locked to the 16:9 video stage in both normal and fullscreen
 * desktop/mobile views, and masking external Rumble title/branding edges.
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
  const wrapperRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false);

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
      setIsFullscreen(
        Boolean(document.fullscreenElement || document.webkitFullscreenElement)
      );
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsFallbackFullscreen(false);
      }
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  function toggleFullscreen() {
    const el = wrapperRef.current;
    if (!el) return;

    const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsElement && !isFallbackFullscreen) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => setIsFallbackFullscreen(true));
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      } else {
        setIsFallbackFullscreen(true);
      }
    } else if (isFallbackFullscreen) {
      setIsFallbackFullscreen(false);
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => setIsFallbackFullscreen(false));
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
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
        hideFullscreenButton
      />
    );
  }

  const activeFullscreen = isFullscreen || isFallbackFullscreen;
  const isPlayable = !resolvedError && hasPlayableTarget;

  return (
    <div
      ref={wrapperRef}
      className={
        activeFullscreen
          ? 'fixed inset-0 z-[100] flex items-center justify-center bg-black'
          : 'relative overflow-hidden rounded-2xl border border-blue-200 bg-black shadow-blueGlow'
      }
    >
      {/* 16:9 Stage ensures top mask, fullscreen button, and bottom-right badge stay pinned to the video edges in portrait & landscape fullscreen */}
      <div
        className={
          activeFullscreen
            ? 'relative aspect-video w-full max-h-screen overflow-hidden bg-black'
            : 'relative w-full'
        }
        style={
          activeFullscreen
            ? { maxHeight: '100dvh', maxWidth: 'calc(100dvh * 16 / 9)' }
            : undefined
        }
      >
        {playerElement}

        {/* Top strip masks Rumble title and intercepts clicks so black top area never redirects */}
        {isPlayable && activeProvider === 'rumble' && (
          <>
            <div
              aria-hidden="true"
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute inset-x-0 top-0 z-[990] h-10 cursor-default select-none bg-black sm:h-12"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-10 z-[990] h-2.5 select-none bg-gradient-to-b from-black to-transparent sm:top-12"
            />
          </>
        )}

        {/* Single Top Fullscreen Toggle */}
        {isPlayable && (
          <button
            type="button"
            onClick={toggleFullscreen}
            title={activeFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            aria-label={activeFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="absolute right-2.5 top-1.5 z-[1010] flex h-7 w-7 items-center justify-center rounded-full border border-blue-300/40 bg-[#0B1B3B]/90 text-white shadow-[0_4px_16px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-white hover:bg-[#2563EB] sm:right-3.5 sm:top-2 sm:h-8 sm:w-8"
          >
            {activeFullscreen ? (
              <Minimize className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            ) : (
              <Maximize className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            )}
          </button>
        )}

        {/* Single Bottom-Right Donghua Tamil Logo Overlay */}
        {showBrandOverlay && isPlayable && <PlayerBrandOverlay />}
      </div>
    </div>
  );
}

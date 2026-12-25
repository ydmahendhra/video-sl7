import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, RotateCw } from 'lucide-react';
import YouTubePlayer from './YouTubePlayer';
import RumblePlayer from './RumblePlayer';
import PlayerBrandOverlay from './PlayerBrandOverlay';

const DirectVideoPlayer = lazy(() => import('./DirectVideoPlayer'));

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
 * maintaining 16:9 proportions across desktop, mobile vertical, and mobile horizontal
 * fullscreen without covering the player timeline or controls.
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
  const hideTimerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false);
  const [fallbackLandscape, setFallbackLandscape] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [viewport, setViewport] = useState(() => ({
    w:
      typeof document !== 'undefined'
        ? document.documentElement.clientWidth || window.innerWidth
        : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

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
    function syncViewport() {
      const nextW = document.documentElement.clientWidth || window.innerWidth;
      const nextH = window.innerHeight;
      setViewport((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
    }
    function handleFsChange() {
      setIsFullscreen(
        Boolean(document.fullscreenElement || document.webkitFullscreenElement)
      );
      syncViewport();
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsFallbackFullscreen(false);
      }
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  function toggleFullscreen() {
    const el = wrapperRef.current;
    if (!el) return;

    const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsElement && !isFallbackFullscreen) {
      const canNativeFs =
        Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
        (typeof el.requestFullscreen === 'function' ||
          typeof el.webkitRequestFullscreen === 'function');

      if (!canNativeFs) {
        setIsFallbackFullscreen(true);
        return;
      }

      if (el.requestFullscreen) {
        try {
          const maybePromise = el.requestFullscreen();
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => setIsFallbackFullscreen(true));
          }
          // Ensure pseudo-fullscreen activates if native requestFullscreen is silently ignored
          setTimeout(() => {
            if (!(document.fullscreenElement || document.webkitFullscreenElement)) {
              setIsFallbackFullscreen(true);
            }
          }, 180);
        } catch {
          setIsFallbackFullscreen(true);
        }
      } else if (el.webkitRequestFullscreen) {
        try {
          el.webkitRequestFullscreen();
          setTimeout(() => {
            if (!(document.fullscreenElement || document.webkitFullscreenElement)) {
              setIsFallbackFullscreen(true);
            }
          }, 180);
        } catch {
          setIsFallbackFullscreen(true);
        }
      }
    } else if (isFallbackFullscreen) {
      setIsFallbackFullscreen(false);
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => setIsFallbackFullscreen(false));
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  }

  const activeFullscreen = isFullscreen || isFallbackFullscreen;
  const isPlayable = !resolvedError && hasPlayableTarget;

  const lockOrientationSafe = useCallback(async (mode) => {
    try {
      if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock(mode);
        return true;
      }
    } catch {
      // Browsers like iOS Safari or desktop reject orientation.lock(); handled via CSS fallback
    }
    return false;
  }, []);

  const unlockOrientationSafe = useCallback(() => {
    try {
      if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.unlock === 'function') {
        screen.orientation.unlock();
      }
    } catch {
      // Ignore
    }
  }, []);

  // Automatically lock to landscape on fullscreen entry and restore on exit
  useEffect(() => {
    if (activeFullscreen) {
      document.body.style.overflow = 'hidden';
      void lockOrientationSafe('landscape');
    } else {
      document.body.style.overflow = '';
      setFallbackLandscape(false);
      unlockOrientationSafe();
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [activeFullscreen, lockOrientationSafe, unlockOrientationSafe]);

  useEffect(() => {
    return () => {
      unlockOrientationSafe();
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [unlockOrientationSafe]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
  }, []);

  useEffect(() => {
    revealControls();
  }, [activeFullscreen, fallbackLandscape, revealControls]);

  async function handleManualRotate(e) {
    e?.stopPropagation();
    revealControls();

    const currentlyLandscape =
      viewport.w > viewport.h ||
      fallbackLandscape ||
      (typeof screen !== 'undefined' && screen.orientation?.type?.startsWith('landscape'));

    if (!currentlyLandscape) {
      if (!activeFullscreen) {
        toggleFullscreen();
      }
      const locked = await lockOrientationSafe('landscape');
      if (!locked) {
        setFallbackLandscape(true);
      } else {
        setFallbackLandscape(false);
      }
    } else {
      setFallbackLandscape(false);
      const locked = await lockOrientationSafe('portrait');
      if (!locked) {
        unlockOrientationSafe();
      }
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
      <Suspense fallback={<div className="aspect-video w-full bg-[#030407]" />}>
        <DirectComponent
          sources={sources}
          poster={poster}
          title={title}
          initialTime={initialTime}
          onProgress={resolvedOnProgress}
          onEnded={onEnded}
          hideFullscreenButton
        />
      </Suspense>
    );
  }

  // Compute exact 16:9 stage box during fullscreen for both portrait and landscape orientations
  const fullscreenStageStyle = useMemo(() => {
    if (!activeFullscreen) return undefined;
    const vw = viewport.w || 1280;
    const vh = viewport.h || 720;
    if (fallbackLandscape && vw < vh) {
      // Rotate 90deg in portrait viewport as a fallback when browser blocks orientation.lock()
      const maxWByHeight = (vw * 16) / 9;
      const width = Math.min(vh, maxWByHeight);
      const height = Math.round((width * 9) / 16);
      return {
        width: `${Math.round(width)}px`,
        height: `${height}px`,
        transform: 'rotate(90deg)',
        transformOrigin: 'center center',
        transition: 'transform 220ms ease, width 220ms ease, height 220ms ease',
      };
    }
    const maxWByHeight = (vh * 16) / 9;
    const width = Math.min(vw, maxWByHeight);
    const height = Math.round((width * 9) / 16);
    return {
      width: `${Math.round(width)}px`,
      height: `${height}px`,
      transition: 'transform 220ms ease, width 220ms ease, height 220ms ease',
    };
  }, [activeFullscreen, fallbackLandscape, viewport.w, viewport.h]);

  return (
    <div
      ref={wrapperRef}
      onPointerMove={revealControls}
      onTouchStart={revealControls}
      onClick={(e) => {
        revealControls();
        if (activeFullscreen) e.stopPropagation();
      }}
      className={
        activeFullscreen
          ? 'fixed inset-0 z-[100] flex items-center justify-center bg-black'
          : 'relative w-full overflow-hidden rounded-2xl border border-[#1558C9]/35 bg-black shadow-blueGlow'
      }
    >
      {/* 16:9 Stage ensures overlays and controls stay pinned to exact video bounds */}
      <div
        className={
          activeFullscreen
            ? 'relative aspect-video overflow-hidden bg-black'
            : 'relative w-full'
        }
        style={fullscreenStageStyle}
      >
        {playerElement}

        {/* Top strip masks Rumble title and intercepts clicks so black top area never redirects */}
        {isPlayable && activeProvider === 'rumble' && (
          <>
            <div
              aria-hidden="true"
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute inset-x-0 top-0 z-[990] h-7 cursor-default select-none bg-black sm:h-10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-7 z-[990] h-2 select-none bg-gradient-to-b from-black to-transparent sm:top-10"
            />
          </>
        )}

        {/* Top-Right Rotate Screen & Fullscreen Controls (auto-hide on inactivity, tap to reveal) */}
        {isPlayable && (
          <div
            className={`absolute right-2 top-1 z-[1010] flex items-center gap-1.5 transition-opacity duration-300 sm:right-3 sm:top-2 sm:gap-2 ${
              controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <button
              type="button"
              onClick={handleManualRotate}
              title="Rotate Screen"
              aria-label="Rotate Screen"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1558C9]/40 bg-[#030407]/90 text-white shadow-[0_4px_16px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-[#D4FF24] hover:bg-[#1558C9] sm:h-8 sm:w-8"
            >
              <RotateCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                revealControls();
                toggleFullscreen();
              }}
              title={activeFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              aria-label={activeFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1558C9]/40 bg-[#030407]/90 text-white shadow-[0_4px_16px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-white hover:bg-[#1558C9] sm:h-8 sm:w-8"
            >
              {activeFullscreen ? (
                <Minimize className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              ) : (
                <Maximize className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              )}
            </button>
          </div>
        )}

        {/* Compact Bottom-Right Donghua Tamil Logo Overlay */}
        {showBrandOverlay && isPlayable && <PlayerBrandOverlay />}
      </div>
    </div>
  );
}

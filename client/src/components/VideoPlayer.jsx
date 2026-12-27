import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, RotateCw, Scaling } from 'lucide-react';
import YouTubePlayer from './YouTubePlayer';
import RumblePlayer from './RumblePlayer';
import { extractGoogleDriveFileId } from './GoogleDrivePlayer';
import PlayerBrandOverlay from './PlayerBrandOverlay';
import { mountDrive } from '../utils/drivePlayer.mjs';
import '../styles/drive.css';

const ENABLE_DRIVE_MOBILE_PLAYER = import.meta.env.VITE_ENABLE_DRIVE_MOBILE_PLAYER === 'true';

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
const SCREEN_FIT_STORAGE_KEY = 'donghua_screen_fit_mode';
const SCREEN_FIT_OPTIONS = [
  { id: 'fit', label: 'Fit to Screen' },
  { id: 'fill', label: 'Fill Screen' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'original', label: 'Original' },
];

function getSavedScreenFit() {
  try {
    const val = localStorage.getItem(SCREEN_FIT_STORAGE_KEY);
    if (SCREEN_FIT_OPTIONS.some((o) => o.id === val)) return val;
  } catch {
    // Ignore storage errors
  }
  return 'fit';
}

export default function VideoPlayer({
  episodeId = '',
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
  const driveHostRef = useRef(null);
  const disposeDriveRef = useRef(null);
  const lastDriveProgressAtRef = useRef(0);
  const driveEndedSentRef = useRef(false);
  const hideTimerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false);
  const [fallbackLandscape, setFallbackLandscape] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [screenFit, setScreenFit] = useState(getSavedScreenFit);
  const [fitMenuOpen, setFitMenuOpen] = useState(false);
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
        : Boolean(embedUrl || extractGoogleDriveFileId(rawUrl) || (Array.isArray(sources) && sources.length > 0));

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
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;

    if (!fsElement && !isFallbackFullscreen) {
      // On mobile/touch devices, use CSS immersive fullscreen to avoid Android Chrome's
      // native "Drag from top and swipe from left/right edge to exit full screen" toast.
      if (isCoarsePointer) {
        setIsFallbackFullscreen(true);
        return;
      }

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
      setFitMenuOpen(false);
    }, 2500);
  }, []);

  function handleSelectScreenFit(mode) {
    setScreenFit(mode);
    setFitMenuOpen(false);
    revealControls();
    try {
      localStorage.setItem(SCREEN_FIT_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }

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

  const resolvedDirectSources = useMemo(() => {
    const normalizeUrl = (url) => {
      const str = String(url || '').trim();
      if (!str) return '';
      if (str.startsWith('/api/media/stream/')) return str;
      const driveId = extractGoogleDriveFileId(str);
      if (!driveId) return str;
      let rk = '';
      try {
        rk = new URL(str, 'https://donghuatamil.site').searchParams.get('resourcekey') || '';
      } catch {
        // ignore
      }
      return rk
        ? `/api/media/stream/${driveId}?resourcekey=${encodeURIComponent(rk)}`
        : `/api/media/stream/${driveId}`;
    };

    if (Array.isArray(sources) && sources.length > 0) {
      return sources
        .filter((s) => s && s.url)
        .map((s) => ({ quality: s.quality || 'Auto', url: normalizeUrl(s.url) }));
    }
    const candidate = rawUrl || embedUrl;
    const normalized = normalizeUrl(candidate);
    return normalized ? [{ quality: 'Auto', url: normalized }] : [];
  }, [sources, rawUrl, embedUrl]);

  const isCustomDriveBranch = Boolean(
    ENABLE_DRIVE_MOBILE_PLAYER &&
      episodeId &&
      activeProvider === 'direct' &&
      (extractGoogleDriveFileId(rawUrl) || videoId)
  );

  useEffect(() => {
    disposeDriveRef.current?.();
    disposeDriveRef.current = null;
    driveEndedSentRef.current = false;

    if (!isCustomDriveBranch || !driveHostRef.current) {
      return undefined;
    }

    const throttledProgress = (currentTime, duration) => {
      const now = Date.now();
      if (now - lastDriveProgressAtRef.current >= 4000 && typeof resolvedOnProgress === 'function') {
        lastDriveProgressAtRef.current = now;
        resolvedOnProgress(currentTime, duration);
      }
      if (
        !driveEndedSentRef.current &&
        Number.isFinite(duration) &&
        duration > 0 &&
        currentTime >= duration - 0.5
      ) {
        driveEndedSentRef.current = true;
        if (typeof resolvedOnProgress === 'function') {
          resolvedOnProgress(duration, duration);
        }
        onEnded?.();
      }
    };

    disposeDriveRef.current = mountDrive(
      driveHostRef.current,
      episodeId,
      Number(initialTime) || 0,
      throttledProgress
    );

    return () => {
      disposeDriveRef.current?.();
      disposeDriveRef.current = null;
    };
  }, [isCustomDriveBranch, episodeId, initialTime, resolvedOnProgress, onEnded]);

  if (isCustomDriveBranch) {
    return (
      <div className="w-full min-w-0">
        <div ref={driveHostRef} className="w-full min-w-0" />
      </div>
    );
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
      <Suspense fallback={<div className="h-full w-full bg-[#030407]" />}>
        <DirectComponent
          sources={resolvedDirectSources}
          poster={poster}
          title={title}
          initialTime={initialTime}
          onProgress={resolvedOnProgress}
          onEnded={onEnded}
          hideFullscreenButton
          screenFit={screenFit}
          controlsVisible={controlsVisible}
        />
      </Suspense>
    );
  }

  // Compute fullscreen stage dimensions (100% edge-to-edge by default; 16:9 in Original mode)
  const fullscreenStageStyle = useMemo(() => {
    if (!activeFullscreen) return undefined;
    const vw = viewport.w || 1280;
    const vh = viewport.h || 720;

    if (fallbackLandscape && vw < vh) {
      if (screenFit === 'original') {
        const maxWByHeight = (vw * 16) / 9;
        const width = Math.min(vh, maxWByHeight);
        const height = Math.round((width * 9) / 16);
        return {
          width: `${Math.round(width)}px`,
          height: `${height}px`,
          transform: 'rotate(90deg)',
          transformOrigin: 'center center',
        };
      }
      return {
        width: `${vh}px`,
        height: `${vw}px`,
        transform: 'rotate(90deg)',
        transformOrigin: 'center center',
      };
    }

    if (screenFit === 'original') {
      const maxWByHeight = (vh * 16) / 9;
      const width = Math.min(vw, maxWByHeight);
      const height = Math.round((width * 9) / 16);
      return {
        width: `${Math.round(width)}px`,
        height: `${height}px`,
      };
    }

    return {
      width: '100%',
      height: '100%',
    };
  }, [activeFullscreen, fallbackLandscape, screenFit, viewport.w, viewport.h]);

  // Proportional scale for Fill / Zoom without distorting aspect ratio or scaling controls
  const fitTargetStyle = useMemo(() => {
    if (!activeFullscreen) return undefined;
    if (screenFit === 'zoom') {
      return { transform: 'scale(1.18)', transformOrigin: 'center center' };
    }
    if (screenFit === 'fill') {
      const vw = fallbackLandscape && viewport.w < viewport.h ? viewport.h : viewport.w;
      const vh = fallbackLandscape && viewport.w < viewport.h ? viewport.w : viewport.h;
      const screenRatio = (vw || 16) / Math.max(1, vh || 9);
      const videoRatio = 16 / 9;
      const scale = Math.max(1, screenRatio / videoRatio, videoRatio / screenRatio);
      return scale > 1.01
        ? { transform: `scale(${scale.toFixed(3)})`, transformOrigin: 'center center' }
        : undefined;
    }
    return undefined;
  }, [activeFullscreen, fallbackLandscape, screenFit, viewport.w, viewport.h]);

  return (
    <div
      ref={wrapperRef}
      data-fit={screenFit}
      onPointerMove={revealControls}
      onTouchStart={revealControls}
      onClick={(e) => {
        revealControls();
        if (activeFullscreen) e.stopPropagation();
      }}
      className={
        activeFullscreen
          ? 'video-player-container fixed inset-0 z-[100] m-0 flex h-full w-full max-w-none items-center justify-center overflow-hidden border-0 bg-black p-0 opacity-100'
          : 'video-player-container relative w-full overflow-hidden rounded-2xl border border-[#1558C9]/35 bg-black opacity-100 shadow-blueGlow'
      }
    >
      <div
        className={
          activeFullscreen
            ? 'relative overflow-hidden bg-black opacity-100'
            : 'video-wrapper'
        }
        style={fullscreenStageStyle}
      >
        <div
          className="video-fit-target h-full w-full opacity-100 transition-transform duration-200"
          style={fitTargetStyle}
        >
          {playerElement}
        </div>

        {/* Normal-mode top strip prevents accidental redirect on Rumble header; omitted in fullscreen for edge-to-edge clarity */}
        {!activeFullscreen && isPlayable && activeProvider === 'rumble' && (
          <div
            aria-hidden="true"
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute inset-x-0 top-0 z-[990] h-7 cursor-default select-none bg-black sm:h-9"
          />
        )}

        {/* Top-Right Screen Fit, Rotate Screen & Fullscreen Controls (auto-hide after 2.5s, tap to reveal) */}
        {isPlayable && (
          <div
            className={`absolute right-2 top-2 z-[1010] flex items-center gap-1.5 transition-opacity duration-300 sm:right-3 sm:top-2.5 sm:gap-2 ${
              controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  revealControls();
                  setFitMenuOpen((v) => !v);
                }}
                title="Screen Fit"
                aria-label="Screen Fit"
                className="flex h-7 items-center gap-1 rounded-full border border-[#1558C9]/50 bg-[#030407]/85 px-2 text-[10px] font-bold text-white shadow-[0_4px_16px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-[#D4FF24] hover:bg-[#1558C9] sm:h-8 sm:px-2.5 sm:text-xs"
              >
                <Scaling className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">
                  {SCREEN_FIT_OPTIONS.find((o) => o.id === screenFit)?.label || 'Fit'}
                </span>
              </button>

              {fitMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-9 z-[1020] w-36 overflow-hidden rounded-xl border border-[#1C2640] bg-[#0B0E17]/95 p-1 shadow-2xl backdrop-blur-md"
                >
                  {SCREEN_FIT_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleSelectScreenFit(option.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                        screenFit === option.id
                          ? 'bg-[#D4FF24] text-[#030407]'
                          : 'text-[#CBD5E8] hover:bg-[#1558C9]/30 hover:text-white'
                      }`}
                    >
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleManualRotate}
              title="Rotate Screen"
              aria-label="Rotate Screen"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1558C9]/50 bg-[#030407]/85 text-white shadow-[0_4px_16px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-[#D4FF24] hover:bg-[#1558C9] sm:h-8 sm:w-8"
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
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1558C9]/50 bg-[#030407]/85 text-white shadow-[0_4px_16px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:border-white hover:bg-[#1558C9] sm:h-8 sm:w-8"
            >
              {activeFullscreen ? (
                <Minimize className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              ) : (
                <Maximize className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              )}
            </button>
          </div>
        )}

        {/* Compact Donghua Tamil Logo Overlay (top-left for direct/Drive so bottom-right controls stay unobstructed; bottom-right for Rumble/YouTube) */}
        {showBrandOverlay && isPlayable && (!activeFullscreen || controlsVisible) && (
          <PlayerBrandOverlay
            className={
              activeProvider === 'direct'
                ? '!bottom-auto !right-auto left-2 top-2 !rounded-lg !border !border-white/10 !pointer-events-none opacity-85'
                : ''
            }
          />
        )}
      </div>
    </div>
  );
}

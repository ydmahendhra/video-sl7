import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
const SPEED_STORAGE_KEY = 'donghua_playback_speed';
const QUALITY_STORAGE_KEY = 'donghua_preferred_quality';

const QUALITY_DESCRIPTIONS = {
  '2160p': '4K',
  '1440p': '2K',
  '1080p': 'Full HD',
  '720p': 'HD',
  '480p': 'SD',
  '360p': 'Data Saver',
  '240p': 'Low',
  '144p': 'Very Low',
};

function formatQualityOption(quality) {
  const q = String(quality || '').trim();
  const match = q.match(/(2160p|1440p|1080p|720p|480p|360p|240p|144p)/i);
  if (match) {
    const res = match[1].toLowerCase();
    return { short: res, label: `${res} – ${QUALITY_DESCRIPTIONS[res]}` };
  }
  return { short: q || 'Original', label: q || 'Original Quality' };
}

function normalizeDetectedResolution(height) {
  const h = Number(height) || 0;
  if (!h) return '';
  if (h >= 2100) return '2160p';
  if (h >= 1400) return '1440p';
  if (h >= 1000) return '1080p';
  if (h >= 700) return '720p';
  if (h >= 460) return '480p';
  if (h >= 340) return '360p';
  if (h >= 220) return '240p';
  return '144p';
}

function loadHlsLibrary() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.Hls) return Promise.resolve(window.Hls);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
    script.async = true;
    script.onload = () => resolve(window.Hls || null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

function getSavedQuality() {
  try {
    return localStorage.getItem(QUALITY_STORAGE_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

function getSavedSpeed() {
  try {
    const val = Number(localStorage.getItem(SPEED_STORAGE_KEY));
    if (SPEED_OPTIONS.includes(val)) return val;
  } catch {
    // ignore
  }
  return 1.0;
}

export default function DirectVideoPlayer({
  sources = [],
  poster,
  title,
  initialTime = 0,
  onProgress,
  onEnded,
  onPlaybackStarted,
  hideFullscreenButton = false,
  screenFit = 'fit',
  controlsVisible = true,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const pendingSeekRef = useRef(initialTime || 0);
  const shouldResumePlayRef = useRef(false);
  const retryTimerRef = useRef(null);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [qualityMode, setQualityMode] = useState(getSavedQuality);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [detectedHeight, setDetectedHeight] = useState(0);
  const [hlsLevels, setHlsLevels] = useState([]);
  const [activeHlsLevel, setActiveHlsLevel] = useState(-1);
  const hlsInstanceRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(getSavedSpeed);

  const pickAutoSourceIdx = useMemo(() => {
    if (!Array.isArray(sources) || sources.length <= 1) return 0;
    const downlink =
      typeof navigator !== 'undefined' && navigator.connection?.downlink
        ? Number(navigator.connection.downlink)
        : 10;
    const targetMax = downlink < 1.5 ? 360 : downlink < 3.5 ? 480 : downlink < 7 ? 720 : 2160;
    let bestIdx = 0;
    let bestScore = -1;
    sources.forEach((src, i) => {
      const m = String(src.quality || '').match(/(\d{3,4})p/i);
      const h = m ? Number(m[1]) : 720;
      const score = h <= targetMax ? h : -10000 + (10000 - h);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    });
    return bestIdx;
  }, [sources]);

  const activeSource = sources[selectedIdx] || sources[0] || null;
  const isHlsSource = Boolean(activeSource?.url && /\.m3u8(\?|$)/i.test(activeSource.url));
  const pipSupported =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  useEffect(() => {
    if (hlsInstanceRef.current) {
      hlsInstanceRef.current.destroy();
      hlsInstanceRef.current = null;
    }
    setHlsLevels([]);
    setActiveHlsLevel(-1);

    const video = videoRef.current;
    if (!video || !activeSource?.url || !isHlsSource) return undefined;

    let cancelled = false;
    loadHlsLibrary().then((Hls) => {
      if (cancelled || !videoRef.current) return;
      if (Hls && Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true, startLevel: -1 });
        hlsInstanceRef.current = hls;
        hls.loadSource(activeSource.url);
        hls.attachMedia(videoRef.current);
        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
          const levels = (data?.levels || [])
            .map((lvl, idx) => ({
              index: idx,
              height: lvl.height || 0,
              label: lvl.height ? `${lvl.height}p` : `Level ${idx + 1}`,
            }))
            .sort((a, b) => b.height - a.height);
          setHlsLevels(levels);
          const saved = getSavedQuality();
          if (saved !== 'auto') {
            const match = levels.find((l) => l.label.toLowerCase() === saved.toLowerCase());
            if (match) {
              hls.currentLevel = match.index;
              setActiveHlsLevel(match.index);
            }
          }
        });
      }
    });

    return () => {
      cancelled = true;
      if (hlsInstanceRef.current) {
        hlsInstanceRef.current.destroy();
        hlsInstanceRef.current = null;
      }
    };
  }, [activeSource?.url, isHlsSource]);

  useEffect(() => {
    const saved = getSavedQuality();
    if (saved === 'auto') {
      setSelectedIdx(pickAutoSourceIdx);
    } else {
      const matched = sources.findIndex(
        (s) => formatQualityOption(s.quality).short.toLowerCase() === saved.toLowerCase()
      );
      setSelectedIdx(matched >= 0 ? matched : pickAutoSourceIdx);
    }
    setQualityMode(saved);
    setQualityMenuOpen(false);
    setDetectedHeight(0);
    setVideoError(false);
    setIsBuffering(false);
    setRetryCount(0);
    setIsPlaying(false);
    pendingSeekRef.current = initialTime || 0;
    shouldResumePlayRef.current = false;
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [sources, initialTime, pickAutoSourceIdx]);

  useEffect(() => {
    function handleFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  }

  function handleVolumeChange(e) {
    const val = Number(e.target.value);
    const video = videoRef.current;
    setVolume(val);
    if (video) {
      video.volume = val;
      video.muted = val === 0;
      setIsMuted(val === 0);
    }
  }

  function handleSeek(e) {
    const nextTime = Number(e.target.value);
    const video = videoRef.current;
    setCurrentTime(nextTime);
    if (video) {
      video.currentTime = nextTime;
    }
  }

  function skipBy(delta) {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
  }

  async function toggleFullscreen() {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (!document.fullscreenElement) {
        await container.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }

  function handleQualitySelect(mode, idx) {
    setQualityMode(mode);
    setQualityMenuOpen(false);
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, mode);
    } catch {
      // ignore
    }

    if (hlsInstanceRef.current && hlsLevels.length > 0) {
      const levelIdx = mode === 'auto' ? -1 : idx;
      hlsInstanceRef.current.currentLevel = levelIdx;
      setActiveHlsLevel(levelIdx);
      return;
    }

    const targetIdx = mode === 'auto' ? pickAutoSourceIdx : idx;
    if (targetIdx === selectedIdx) return;
    const video = videoRef.current;
    if (video) {
      pendingSeekRef.current = video.currentTime || 0;
      shouldResumePlayRef.current = !video.paused;
    }
    setVideoError(false);
    setSelectedIdx(targetIdx);
  }

  function handleSpeedChange(nextSpeed) {
    setPlaybackSpeed(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
    try {
      localStorage.setItem(SPEED_STORAGE_KEY, String(nextSpeed));
    } catch {
      // ignore
    }
  }

  async function togglePiP(e) {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP denial
    }
  }

  function handleRetryManual(e) {
    e?.stopPropagation();
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    setVideoError(false);
    setIsBuffering(true);
    setRetryCount(0);
    if (videoRef.current) {
      pendingSeekRef.current = videoRef.current.currentTime || pendingSeekRef.current;
      videoRef.current.load();
    }
  }

  if (!activeSource) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#070A12] p-6 text-center">
        <AlertCircle className="mb-3 h-10 w-10 text-amber-400" />
        <p className="font-display text-lg font-bold text-white">Unable to play this video.</p>
        <p className="mt-1 text-sm text-[#6E7FA3]">
          No authorized direct video source is available for this episode.
        </p>
      </div>
    );
  }

  const videoObjectClass =
    screenFit === 'fill'
      ? 'object-cover'
      : screenFit === 'zoom'
        ? 'object-contain scale-[1.18]'
        : 'object-contain';

  const showOverlayBar = !isPlaying || controlsVisible;

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-black">
      <video
        ref={videoRef}
        key={activeSource.url}
        src={isHlsSource ? undefined : activeSource.url}
        poster={poster}
        playsInline
        preload="metadata"
        controlsList="nodownload"
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          togglePlay();
        }}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => setIsBuffering(false)}
        onLoadedMetadata={(e) => {
          const video = e.currentTarget;
          video.playbackRate = playbackSpeed;
          setIsBuffering(false);
          setVideoError(false);
          setDuration(video.duration || 0);
          if (video.videoHeight) {
            setDetectedHeight(video.videoHeight);
          }
          if (pendingSeekRef.current > 0 && pendingSeekRef.current < (video.duration || Infinity)) {
            video.currentTime = pendingSeekRef.current;
            pendingSeekRef.current = 0;
          }
          if (shouldResumePlayRef.current) {
            shouldResumePlayRef.current = false;
            video.play().catch(() => {});
          }
        }}
        onTimeUpdate={(e) => {
          const video = e.currentTarget;
          setCurrentTime(video.currentTime);
          if (onProgress && Math.floor(video.currentTime) % 3 === 0) {
            onProgress(video.currentTime, video.duration);
          }
        }}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPlaying={() => { setIsBuffering(false); onPlaybackStarted?.(); }}
        onPause={(e) => {
          setIsPlaying(false);
          if (onProgress) {
            onProgress(e.currentTarget.currentTime, e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (onEnded) onEnded();
        }}
        onError={() => {
          setIsBuffering(false);
          if (retryCount < 2) {
            const delayMs = 1500 * (retryCount + 1);
            setRetryCount((c) => c + 1);
            if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
            retryTimerRef.current = setTimeout(() => {
              if (videoRef.current) {
                pendingSeekRef.current = videoRef.current.currentTime || pendingSeekRef.current;
                videoRef.current.load();
              }
            }, delayMs);
            return;
          }
          setVideoError(true);
        }}
        className={`h-full w-full cursor-pointer bg-black transition-transform duration-200 ${videoObjectClass}`}
      />

      {isBuffering && !videoError && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/30">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D4FF24] border-t-transparent" />
        </div>
      )}

      {videoError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#0B0F19]/95 p-6 text-center">
          <AlertCircle className="mb-3 h-10 w-10 text-rose-400" />
          <p className="font-display text-base font-bold text-white">Unable to play this video.</p>
          <p className="mt-1 max-w-md text-xs text-[#6E7FA3]">
            The video source ({activeSource.quality}) could not be loaded or is restricted. Please
            check permissions or try again.
          </p>
          <button
            type="button"
            onClick={handleRetryManual}
            className="mt-4 rounded-full bg-[#1558C9] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1045A1]"
          >
            Retry Playback
          </button>
        </div>
      )}

      {!isPlaying && !videoError && !isBuffering && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={`Play ${title || 'video'}`}
          className="absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#1558C9]/95 text-white shadow-blueGlow transition duration-200 hover:scale-110 hover:bg-[#1045A1] sm:h-16 sm:w-16"
        >
          <Play className="ml-1 h-6 w-6 fill-white sm:h-7 sm:w-7" />
        </button>
      )}

      {/* Bottom Controls Overlay */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#030407] via-[#030407]/90 to-transparent px-3 pb-2.5 pt-8 transition-opacity duration-300 sm:px-4 sm:pb-3 ${
          showOverlayBar ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="mb-2 flex items-center gap-2 sm:gap-3">
          <span className="w-10 text-right font-mono text-[10px] text-blue-100 sm:w-12 sm:text-[11px]">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step="0.5"
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek video"
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-white/25 accent-[#D4FF24]"
          />
          <span className="w-10 font-mono text-[10px] text-blue-200 sm:w-12 sm:text-[11px]">
            {formatTime(duration)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-[#1558C9] sm:h-9 sm:w-9"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-white" />}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Rewind 10 seconds"
              className="flex h-8 items-center gap-1 rounded-lg bg-white/10 px-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/20 sm:h-9 sm:px-2.5 sm:text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Forward 10 seconds"
              className="flex h-8 items-center gap-1 rounded-lg bg-white/10 px-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/20 sm:h-9 sm:px-2.5 sm:text-xs"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <div className="flex items-center gap-1 rounded-lg bg-white/10 px-1.5 py-1 sm:gap-2 sm:px-2.5 sm:py-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="text-slate-200 hover:text-white"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volume"
                className="w-10 cursor-pointer accent-[#1558C9] sm:w-20"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <select
              value={playbackSpeed}
              onChange={(e) => handleSpeedChange(Number(e.target.value))}
              aria-label="Playback speed"
              className="h-8 rounded-lg border border-blue-400/25 bg-[#030407]/90 px-1.5 text-[11px] font-bold text-blue-100 focus:outline-none sm:h-9 sm:px-2 sm:text-xs"
            >
              {SPEED_OPTIONS.map((spd) => (
                <option key={spd} value={spd}>
                  {spd}x
                </option>
              ))}
            </select>

            {/* Floating Video Quality Selector (visible in both portrait & landscape) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setQualityMenuOpen((v) => !v)}
                aria-label="Video Quality"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-400/25 bg-[#030407]/90 px-2 text-[11px] font-bold text-[#D4FF24] transition hover:border-[#D4FF24] sm:h-9 sm:px-2.5 sm:text-xs"
              >
                <Settings className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {qualityMode === 'auto'
                    ? normalizeDetectedResolution(detectedHeight)
                      ? `Auto (${normalizeDetectedResolution(detectedHeight)})`
                      : 'Auto'
                    : hlsLevels.length > 0 && activeHlsLevel >= 0
                      ? hlsLevels.find((l) => l.index === activeHlsLevel)?.label || 'Auto'
                      : formatQualityOption(activeSource.quality).short}
                </span>
              </button>

              {qualityMenuOpen && (
                <div className="absolute bottom-10 right-0 z-40 w-52 overflow-hidden rounded-xl border border-white/15 bg-[#12151C]/95 p-1.5 shadow-2xl backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => setQualityMenuOpen(false)}
                    className="mb-1 flex w-full items-center gap-2 border-b border-white/10 px-2.5 py-1.5 text-left text-xs font-bold text-white hover:bg-white/5"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQualitySelect('auto', pickAutoSourceIdx)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                      qualityMode === 'auto'
                        ? 'bg-[#D4FF24]/15 text-[#D4FF24]'
                        : 'text-[#CBD5E8] hover:bg-white/10'
                    }`}
                  >
                    <span>
                      Auto
                      {normalizeDetectedResolution(detectedHeight)
                        ? ` (${normalizeDetectedResolution(detectedHeight)})`
                        : ''}
                    </span>
                    {qualityMode === 'auto' && <Check className="h-3.5 w-3.5" />}
                  </button>

                  {hlsLevels.length > 0
                    ? hlsLevels.map((lvl) => {
                        const fmt = formatQualityOption(lvl.label);
                        const isActive = qualityMode !== 'auto' && activeHlsLevel === lvl.index;
                        return (
                          <button
                            key={lvl.index}
                            type="button"
                            onClick={() => handleQualitySelect(fmt.short, lvl.index)}
                            className={`mt-0.5 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                              isActive
                                ? 'bg-[#D4FF24]/15 text-[#D4FF24]'
                                : 'text-[#CBD5E8] hover:bg-white/10'
                            }`}
                          >
                            <span>{fmt.label}</span>
                            {isActive && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })
                    : sources.map((src, idx) => {
                        const fmt = formatQualityOption(src.quality);
                        const detectedRes = normalizeDetectedResolution(detectedHeight);
                        const isActive = qualityMode !== 'auto' && idx === selectedIdx;
                        return (
                          <button
                            key={`${src.quality}-${idx}`}
                            type="button"
                            onClick={() => handleQualitySelect(fmt.short, idx)}
                            className={`mt-0.5 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                              isActive
                                ? 'bg-[#D4FF24]/15 text-[#D4FF24]'
                                : 'text-[#CBD5E8] hover:bg-white/10'
                            }`}
                          >
                            <span>
                              {sources.length === 1 && detectedRes && fmt.short === 'Auto (Original)'
                                ? `${detectedRes} – Original`
                                : fmt.label}
                            </span>
                            {isActive && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })}
                </div>
              )}
            </div>

            {pipSupported && (
              <button
                type="button"
                onClick={togglePiP}
                title="Picture-in-Picture"
                aria-label="Picture-in-Picture"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-[#1558C9] sm:h-9 sm:w-9"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}

            {!hideFullscreenButton && (
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-[#1558C9] sm:h-9 sm:w-9"
              >
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}


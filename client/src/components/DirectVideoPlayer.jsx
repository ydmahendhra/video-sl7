import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Maximize,
  Minimize,
  Pause,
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
  hideFullscreenButton = false,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const pendingSeekRef = useRef(initialTime || 0);
  const shouldResumePlayRef = useRef(false);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(getSavedSpeed);

  const activeSource = sources[selectedIdx] || sources[0] || null;
  const hasMultipleQualities = sources.length > 1;

  useEffect(() => {
    setSelectedIdx(0);
    setVideoError(false);
    setIsPlaying(false);
    pendingSeekRef.current = initialTime || 0;
    shouldResumePlayRef.current = false;
  }, [sources, initialTime]);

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

  function handleQualityChange(idx) {
    if (idx === selectedIdx) return;
    const video = videoRef.current;
    if (video) {
      pendingSeekRef.current = video.currentTime || 0;
      shouldResumePlayRef.current = !video.paused;
    }
    setVideoError(false);
    setSelectedIdx(idx);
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

  if (!activeSource) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#070A12] p-6 text-center">
        <AlertCircle className="mb-3 h-10 w-10 text-amber-400" />
        <p className="font-display text-lg font-bold text-white">Unable to play this video.</p>
        <p className="mt-1 text-sm text-[#6E7FA3]">
          No authorized direct video source is available for this episode.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="group overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl"
    >
      <div className="relative bg-black">
        <video
          ref={videoRef}
          key={activeSource.url}
          src={activeSource.url}
          poster={poster}
          playsInline
          preload="metadata"
          controlsList="nodownload"
          onContextMenu={(e) => e.preventDefault()}
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            const video = e.currentTarget;
            video.playbackRate = playbackSpeed;
            setDuration(video.duration || 0);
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
          onPlay={() => setIsPlaying(true)}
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
            console.error('[DirectVideoPlayer] Playback Error', {
              videoProvider: 'direct',
              originalUrl: activeSource.url,
              playbackError: 'HTML5 video element failed to load media',
            });
            setVideoError(true);
          }}
          className="aspect-video w-full cursor-pointer bg-black object-contain"
        />

        {videoError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0F19]/95 p-6 text-center">
            <AlertCircle className="mb-3 h-10 w-10 text-rose-400" />
            <p className="font-display text-base font-bold text-white">
              Unable to play this video.
            </p>
            <p className="mt-1 max-w-md text-xs text-[#6E7FA3]">
              The video source ({activeSource.quality}) could not be loaded. Please try again
              later.
            </p>
            <button
              type="button"
              onClick={() => {
                setVideoError(false);
                videoRef.current?.load();
              }}
              className="mt-4 rounded-full bg-[#7B2CFF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#8F4BFF]"
            >
              Retry Playback
            </button>
          </div>
        )}

        {!isPlaying && !videoError && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={`Play ${title || 'video'}`}
            className="absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#1558C9]/95 text-white shadow-blueGlow transition duration-200 hover:scale-110 hover:bg-[#1045A1]"
          >
            <Play className="h-7 w-7 fill-white ml-1" />
          </button>
        )}
      </div>

      {/* Controls Bar */}
      <div className="bg-gradient-to-t from-[#030407] via-[#030407]/95 to-transparent px-4 pb-3 pt-4">
        <div className="mb-2 flex items-center gap-3">
          <span className="w-12 text-right font-mono text-[11px] text-blue-100">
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
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-white/20 accent-[#D4FF24]"
          />
          <span className="w-12 font-mono text-[11px] text-blue-200">
            {formatTime(duration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-[#1558C9]"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-white" />}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Rewind 10 seconds"
              className="flex h-9 items-center gap-1 rounded-lg bg-white/5 px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/15"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Forward 10 seconds"
              className="flex h-9 items-center gap-1 rounded-lg bg-white/5 px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/15"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <div className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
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
                className="w-16 sm:w-20 cursor-pointer accent-[#1558C9]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={playbackSpeed}
              onChange={(e) => handleSpeedChange(Number(e.target.value))}
              aria-label="Playback speed"
              className="rounded-lg border border-blue-400/20 bg-[#030407] px-2 py-1 text-xs font-bold text-blue-100 focus:outline-none"
            >
              {SPEED_OPTIONS.map((spd) => (
                <option key={spd} value={spd}>
                  {spd}x
                </option>
              ))}
            </select>

            {hasMultipleQualities && (
              <div className="flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#030407] px-2 py-1">
                <Settings className="h-3.5 w-3.5 text-[#D4FF24]" />
                <span className="hidden text-[11px] font-medium text-blue-200 sm:inline">
                  Quality:
                </span>
                <div className="flex items-center gap-1">
                  {sources.map((src, idx) => (
                    <button
                      key={`${src.quality}-${idx}`}
                      type="button"
                      onClick={() => handleQualityChange(idx)}
                      className={`rounded-md px-2 py-0.5 text-xs font-bold transition ${
                        idx === selectedIdx
                          ? 'bg-[#1558C9] text-white'
                          : 'text-blue-100 hover:bg-white/10'
                      }`}
                    >
                      {src.quality}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!hideFullscreenButton && (
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-[#1558C9]"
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

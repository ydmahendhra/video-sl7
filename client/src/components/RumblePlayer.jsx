import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

function extractRumbleEmbedId(embedUrl) {
  try {
    const parsed = new URL(String(embedUrl || '').trim());
    const match = parsed.pathname.match(/^\/embed\/([a-z0-9_-]+)/i);
    return match?.[1] || '';
  } catch {
    return '';
  }
}

function appendRumbleSingleVideoParams(embedUrl) {
  if (!embedUrl) return '';
  try {
    const parsed = new URL(embedUrl);
    parsed.searchParams.set('rel', '0');
    parsed.searchParams.set('autoplay', '0');
    return parsed.toString();
  } catch {
    return embedUrl;
  }
}

/**
 * Loads Rumble's official embedJS script once and initializes the player
 * with `rel: 0` and completion event listeners so only the provided video plays
 * and stops cleanly without transitioning to an "Up Next" video.
 */
function ensureRumbleScriptLoaded() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Window unavailable'));
      return;
    }
    if (typeof window.Rumble === 'function') {
      resolve();
      return;
    }

    const existing = document.querySelector('script[data-rumble-embedjs="true"]');
    if (existing) {
      if (existing.getAttribute('data-loaded') === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Rumble SDK')), {
        once: true,
      });
      return;
    }

    window._Rumble = 'Rumble';
    window.Rumble =
      window.Rumble ||
      function (...args) {
        (window.Rumble._ = window.Rumble._ || []).push(args);
      };

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://rumble.com/embedJS/u3/?url=${encodeURIComponent(window.location.href)}`;
    script.setAttribute('data-rumble-embedjs', 'true');
    script.onload = () => {
      script.setAttribute('data-loaded', 'true');
      resolve();
    };
    script.onerror = () => reject(new Error('Failed to load Rumble SDK'));
    document.head.appendChild(script);
  });
}

export default function RumblePlayer({ originalUrl, embedUrl, embedError, title, onPlaybackStarted }) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const containerId = `rumble-player-${reactId}`;
  const containerRef = useRef(null);
  const playerApiRef = useRef(null);

  const [playerReady, setPlayerReady] = useState(false);
  const [useIframeFallback, setUseIframeFallback] = useState(false);
  const [iframeFailed, setIframeFailed] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [replayKey, setReplayKey] = useState(0);

  const embedId = extractRumbleEmbedId(embedUrl);
  const safeIframeUrl = appendRumbleSingleVideoParams(embedUrl);

  useEffect(() => {
    setPlayerReady(false);
    setUseIframeFallback(false);
    setIframeFailed(false);
    setHasEnded(false);
    playerApiRef.current = null;

    if (embedError || !embedUrl) {
      console.error('[RumblePlayer] Playback Error', {
        videoProvider: 'rumble',
        originalUrl,
        embedUrl: embedUrl || null,
        playbackError: embedError || 'Missing Rumble embed URL',
      });
      return undefined;
    }

    if (!embedId) {
      setUseIframeFallback(true);
      return undefined;
    }

    let cancelled = false;
    let observer = null;
    let endTimer = null;
    const containerEl = containerRef.current;
    if (containerEl) {
      containerEl.innerHTML = '';
    }

    const fallbackTimer = setTimeout(() => {
      if (!cancelled && containerEl && containerEl.children.length === 0) {
        setUseIframeFallback(true);
      }
    }, 4500);

    ensureRumbleScriptLoaded()
      .then(() => {
        if (cancelled || typeof window.Rumble !== 'function') return;

        window.Rumble('play', {
          video: embedId,
          div: containerId,
          rel: 0,
          autoplay: 0,
          api: (api) => {
            if (cancelled) return;
            clearTimeout(fallbackTimer);
            playerApiRef.current = api;
            setPlayerReady(true);

            const cancelPendingEnd = () => {
              if (endTimer) {
                clearTimeout(endTimer);
                endTimer = null;
              }
              if (!cancelled) setHasEnded(false);
            };

            const handleEnded = (isExplicitVideoEnd = false) => {
              if (cancelled) return;

              // Guard against pre-roll ad completion events stopping the main video
              try {
                const dur = Number(api?.getDuration?.() || 0);
                const cur = Number(api?.getCurrentTime?.() || 0);
                if (!isExplicitVideoEnd && dur > 0 && cur < dur - 2) {
                  return;
                }
              } catch {
                // Ignore metric read errors cleanly
              }

              if (endTimer) clearTimeout(endTimer);
              endTimer = setTimeout(() => {
                if (cancelled) return;
                try {
                  api?.pause?.();
                } catch {
                  // Ignore
                }
                setHasEnded(true);
              }, isExplicitVideoEnd ? 50 : 300);
            };

            if (typeof api?.on === 'function') {
              api.on('videoEnd', () => handleEnded(true));
              api.on('ended', () => handleEnded(false));
              api.on('complete', () => handleEnded(false));
              const handlePlaying = () => {
                if (cancelled) return;
                cancelPendingEnd();
                onPlaybackStarted?.();
              };
              api.on('play', handlePlaying);
              api.on('playing', handlePlaying);
            }
          },
        });

        // Mark ready once Rumble injects its video or iframe inside our container
        observer = new MutationObserver(() => {
          if (containerEl && containerEl.querySelector('video, iframe')) {
            setPlayerReady(true);
            clearTimeout(fallbackTimer);
            observer.disconnect();
          }
        });
        if (containerEl) {
          observer.observe(containerEl, { childList: true, subtree: true });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUseIframeFallback(true);
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      if (endTimer) clearTimeout(endTimer);
      observer?.disconnect();
      if (containerEl) {
        containerEl.innerHTML = '';
      }
    };
  }, [embedUrl, embedError, originalUrl, embedId, containerId, replayKey, onPlaybackStarted]);

  function handleReplay() {
    setHasEnded(false);
    const api = playerApiRef.current;
    if (api && (typeof api.seek === 'function' || typeof api.play === 'function')) {
      try {
        api.seek?.(0);
        api.play?.();
        return;
      } catch {
        // Fallback to remount if direct seek/play fails
      }
    }
    setReplayKey((prev) => prev + 1);
  }

  if (embedError || !embedUrl || iframeFailed) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-[#1558C9]/35 bg-[#030407] p-6 text-center shadow-cardBlue">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/150/15 text-rose-400">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h2 className="font-display text-lg font-extrabold text-white">
          This video cannot be embedded.
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-300">
          The video may be unavailable or embedding may not be permitted.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {!playerReady && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#030407]">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D4FF24] border-t-transparent" />
          <p className="mt-3 text-xs font-semibold text-blue-100">Loading Player...</p>
        </div>
      )}

      {useIframeFallback ? (
        <iframe
          key={`${safeIframeUrl}-${replayKey}`}
          src={safeIframeUrl}
          title={title || 'Video Player'}
          className="h-full w-full border-0"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setPlayerReady(true)}
          onError={() => {
            console.error('[RumblePlayer] Iframe load error', {
              videoProvider: 'rumble',
              originalUrl,
              embedUrl: safeIframeUrl,
              playbackError: 'Rumble embed iframe failed to load',
            });
            setIframeFailed(true);
          }}
        />
      ) : (
        <div
          id={containerId}
          ref={containerRef}
          className="rumble-embed-stage isolate relative z-0 h-full w-full"
        />
      )}

      {/* Clean end-of-video screen prevents any Up Next suggestion or automatic next video */}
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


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
 * Unified VideoPlayer component selecting the right provider player internally
 * and rendering the single bottom-right Donghua Tamil logo overlay.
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

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
      {playerElement}
      {showOverlay && <PlayerBrandOverlay />}
    </div>
  );
}

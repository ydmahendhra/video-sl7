import DirectVideoPlayer from './DirectVideoPlayer';
import YouTubePlayer from './YouTubePlayer';
import RumblePlayer from './RumblePlayer';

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
    if (host === 'rumble.com' || host === 'www.rumble.com') {
      return 'rumble';
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Unified VideoPlayer component selecting the right provider player internally.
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
}) {
  const resolvedError = embedError || playbackError || null;
  const resolvedOnProgress = onProgress || onProgressUpdate;
  const rawUrl = videoUrl || sources?.[0]?.url || '';
  const detectedFromUrl = detectFallbackProvider(rawUrl);
  const activeProvider =
    (provider || videoProvider) && (provider || videoProvider) !== 'direct'
      ? provider || videoProvider
      : detectedFromUrl || 'direct';

  if (activeProvider === 'youtube') {
    const YouTubeComponent = PROVIDER_PLAYERS.youtube;
    return (
      <YouTubeComponent
        videoId={videoId}
        originalUrl={rawUrl}
        embedUrl={embedUrl}
        embedError={resolvedError}
        title={title}
      />
    );
  }

  if (activeProvider === 'rumble') {
    const RumbleComponent = PROVIDER_PLAYERS.rumble;
    return (
      <RumbleComponent
        originalUrl={rawUrl}
        embedUrl={embedUrl}
        embedError={resolvedError}
        title={title}
      />
    );
  }

  const DirectComponent = PROVIDER_PLAYERS.direct;
  return (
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

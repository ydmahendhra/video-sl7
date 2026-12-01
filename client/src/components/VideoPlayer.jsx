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
  sources = [],
  poster,
  title,
  initialTime = 0,
  onProgress,
  onEnded,
}) {
  const activeProvider = provider || videoProvider || 'direct';

  if (activeProvider === 'youtube') {
    const YouTubeComponent = PROVIDER_PLAYERS.youtube;
    return (
      <YouTubeComponent
        videoId={videoId}
        originalUrl={videoUrl}
        embedUrl={embedUrl}
        embedError={embedError}
        title={title}
      />
    );
  }

  if (activeProvider === 'rumble') {
    const RumbleComponent = PROVIDER_PLAYERS.rumble;
    return (
      <RumbleComponent
        originalUrl={videoUrl}
        embedUrl={embedUrl}
        embedError={embedError}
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
      onProgress={onProgress}
      onEnded={onEnded}
    />
  );
}

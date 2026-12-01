import DirectVideoPlayer from './DirectVideoPlayer';
import RumblePlayer from './RumblePlayer';

/**
 * Modular VideoPlayer dispatcher supporting multiple providers ('direct' | 'rumble').
 */
export default function VideoPlayer({
  videoProvider = 'direct',
  videoUrl = '',
  embedUrl = null,
  embedError = null,
  sources = [],
  poster,
  title,
  initialTime = 0,
  onProgress,
  onEnded,
}) {
  if (videoProvider === 'rumble') {
    return (
      <RumblePlayer
        originalUrl={videoUrl}
        embedUrl={embedUrl}
        embedError={embedError}
        title={title}
      />
    );
  }

  return (
    <DirectVideoPlayer
      sources={sources}
      poster={poster}
      title={title}
      initialTime={initialTime}
      onProgress={onProgress}
      onEnded={onEnded}
    />
  );
}

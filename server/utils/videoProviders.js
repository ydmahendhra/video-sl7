const { isValidRumbleUrl, resolveRumbleEmbed } = require('./rumble');
const { embedResolutionCache } = require('./cache');
const { extractDriveFileIdFromUrl } = require('./googleDrive');

const YOUTUBE_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Extracts a 11-character YouTube video ID from standard YouTube URLs.
 * Supports youtube.com/watch?v=, youtu.be/, youtube.com/embed/, /shorts/, /live/
 */
function extractYouTubeVideoId(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return null;

  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host === 'www.youtube-nocookie.com'
    ) {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }

      const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})(?:[/?]|$)/);
      if (match?.[1]) {
        return match[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

function isValidYouTubeUrl(rawUrl) {
  return Boolean(extractYouTubeVideoId(rawUrl));
}

/**
 * Automatically detects the video provider from a URL.
 * Returns 'youtube' | 'rumble' | 'direct' | null.
 */
function detectProviderFromUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return null;

  if (input.startsWith('/uploads/') || input.startsWith('/api/media/stream/')) {
    return 'direct';
  }

  if (extractDriveFileIdFromUrl(input)) {
    return 'direct';
  }

  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();

    if (
      host === 'youtu.be' ||
      host === 'www.youtu.be' ||
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host === 'www.youtube-nocookie.com'
    ) {
      return 'youtube';
    }

    if (host === 'rumble.com' || host === 'www.rumble.com') {
      return 'rumble';
    }

    if (/\.(mp4|webm|m4v|ogg|mov)(\?.*)?$/i.test(parsed.pathname)) {
      return 'direct';
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves a YouTube URL using YouTube's official oEmbed API to verify public embeddability.
 * Uses stored/cached results immediately on playback requests to avoid blocking watch-page loads.
 */
async function resolveYouTubeEmbed(rawUrl, cachedEmbedUrl = '', skipRemoteCheck = false) {
  const originalUrl = String(rawUrl || '').trim();
  const videoId = extractYouTubeVideoId(originalUrl) || (/^[a-zA-Z0-9_-]{11}$/.test(originalUrl) ? originalUrl : null);

  if (!videoId) {
    return {
      ok: false,
      error: 'Invalid video URL. Please check the URL and try again.',
    };
  }

  const embedUrl =
    String(cachedEmbedUrl || '').trim() || `https://www.youtube.com/embed/${videoId}?rel=0`;

  if (skipRemoteCheck || cachedEmbedUrl) {
    return {
      ok: true,
      videoId,
      originalUrl,
      embedUrl,
      thumbnailUrl: '',
      title: '',
    };
  }

  const cacheKey = `youtube:${videoId}`;
  const cached = embedResolutionCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`
  )}&format=json`;

  try {
    const response = await fetch(oembedUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });

    if (!response.ok) {
      console.warn('[YouTube] Embed verification failed', {
        videoProvider: 'youtube',
        originalUrl,
        videoId,
        httpStatus: response.status,
      });
      return {
        ok: false,
        videoId,
        error: 'This YouTube video cannot be embedded. The video owner may have disabled embedding.',
      };
    }

    const data = await response.json();
    const result = {
      ok: true,
      videoId,
      originalUrl,
      embedUrl,
      thumbnailUrl: String(data?.thumbnail_url || ''),
      title: String(data?.title || ''),
    };
    embedResolutionCache.set(cacheKey, result, YOUTUBE_CACHE_TTL_MS);
    return result;
  } catch (err) {
    // On transient network timeout, still allow standard embed URL; iframe handles playback
    console.warn('[YouTube] oEmbed check timed out, falling back to standard embed', {
      videoProvider: 'youtube',
      originalUrl,
      videoId,
      playbackError: err.message,
    });
    return {
      ok: true,
      videoId,
      originalUrl,
      embedUrl,
      thumbnailUrl: '',
      title: '',
    };
  }
}

function buildGoogleDriveStreamUrl(rawUrl, driveId) {
  let resourceKey = '';
  try {
    const parsed = new URL(String(rawUrl || '').trim(), 'https://donghuatamil.site');
    resourceKey = parsed.searchParams.get('resourcekey') || '';
  } catch {
    // ignore
  }
  const base = `/api/media/stream/${driveId}`;
  return resourceKey ? `${base}?resourcekey=${encodeURIComponent(resourceKey)}` : base;
}

function normalizeDirectSourceUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (trimmed.startsWith('/api/media/stream/')) {
    return trimmed;
  }
  const driveId = extractDriveFileIdFromUrl(trimmed);
  if (driveId) {
    return buildGoogleDriveStreamUrl(trimmed, driveId);
  }
  return trimmed;
}

function normalizeDirectSources(body) {
  if (Array.isArray(body.sources) && body.sources.length > 0) {
    return body.sources
      .filter((s) => s && s.url && String(s.url).trim())
      .map((s) => ({
        quality: String(s.quality || 'HD').trim(),
        url: normalizeDirectSourceUrl(s.url),
      }));
  }
  if (body.videoUrl && String(body.videoUrl).trim()) {
    return [
      {
        quality: String(body.quality || '1080p').trim(),
        url: normalizeDirectSourceUrl(body.videoUrl),
      },
    ];
  }
  return [];
}

/**
 * Validates and normalizes video input across Direct Video, YouTube, and Rumble providers.
 */
async function processVideoInput(body = {}) {
  const directSources = normalizeDirectSources(body);
  const rawUrl = String(body.videoUrl || directSources[0]?.url || '').trim();

  let provider = body.videoProvider;
  if (!provider || provider === 'auto') {
    provider = detectProviderFromUrl(rawUrl);
    if (!provider) {
      return {
        ok: false,
        error: 'Unknown video provider. Please select the video provider manually.',
      };
    }
  }

  if (provider === 'youtube') {
    const videoId = extractYouTubeVideoId(rawUrl);
    if (!videoId) {
      return {
        ok: false,
        error: 'Invalid video URL. Please check the URL and try again.',
      };
    }
    const resolved = await resolveYouTubeEmbed(rawUrl);
    return {
      ok: true,
      videoProvider: 'youtube',
      videoId,
      videoUrl: rawUrl,
      embedUrl: resolved.ok ? resolved.embedUrl : '',
      embedError: resolved.ok ? '' : resolved.error,
      thumbnailHint: resolved.ok ? resolved.thumbnailUrl : '',
      sources: [{ quality: 'YouTube', url: rawUrl }],
    };
  }

  if (provider === 'rumble') {
    if (!isValidRumbleUrl(rawUrl)) {
      return {
        ok: false,
        error: 'Invalid video URL. Please check the URL and try again.',
      };
    }
    const resolved = await resolveRumbleEmbed(rawUrl);
    return {
      ok: true,
      videoProvider: 'rumble',
      videoId: '',
      videoUrl: rawUrl,
      embedUrl: resolved.ok ? resolved.embedUrl : '',
      embedError: resolved.ok
        ? ''
        : 'This Rumble video cannot be embedded. The video may be unavailable or embedding may not be permitted.',
      thumbnailHint: resolved.ok ? resolved.thumbnailUrl : '',
      sources: [{ quality: 'Rumble', url: rawUrl }],
    };
  }

  if (provider === 'direct') {
    if (directSources.length === 0) {
      return {
        ok: false,
        error: 'Invalid video URL. Please check the URL and try again.',
      };
    }
    const primaryUrl = directSources[0].url;
    const driveId = extractDriveFileIdFromUrl(rawUrl) || extractDriveFileIdFromUrl(primaryUrl) || '';
    if (driveId && directSources.length > 1) {
      const ids = directSources.map(s => extractDriveFileIdFromUrl(s.url));
      const labels = directSources.slice(1).map(s => s.quality);
      const { sizes } = require('./driveVariants');
      if (ids[0] !== driveId || ids.some(id => !id) || new Set(ids).size !== ids.length ||
          labels.some(q => !sizes.includes(q)) || new Set(labels).size !== labels.length) {
        return { ok: false, error: 'Use a distinct Google Drive file for each resolution.' };
      }
      directSources[0].quality = 'Original';
    }
    const streamUrl = driveId ? buildGoogleDriveStreamUrl(rawUrl || primaryUrl, driveId) : primaryUrl;
    return {
      ok: true,
      videoProvider: 'direct',
      videoId: driveId,
      videoUrl: streamUrl,
      embedUrl: '',
      embedError: '',
      thumbnailHint: '',
      sources: directSources,
    };
  }

  return {
    ok: false,
    error: 'Unknown video provider. Please select the video provider manually.',
  };
}

module.exports = {
  extractYouTubeVideoId,
  isValidYouTubeUrl,
  isValidRumbleUrl,
  detectProviderFromUrl,
  resolveYouTubeEmbed,
  resolveRumbleEmbed,
  processVideoInput,
};

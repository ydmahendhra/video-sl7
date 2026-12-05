const { embedResolutionCache } = require('./cache');

const EMBED_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Validates whether a URL is a supported Rumble video page or embed URL.
 * Supported examples:
 * - https://rumble.com/v6ob6tx-renegade-immortal-episode-78-preview.html
 * - https://rumble.com/embed/v6m3a5i/
 */
function isValidRumbleUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return false;

  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'rumble.com' && host !== 'www.rumble.com') {
      return false;
    }

    const pathname = parsed.pathname.trim();
    if (/^\/embed\/[a-z0-9_-]+\/?$/i.test(pathname)) {
      return true;
    }

    if (/^\/v[a-z0-9]+(?:-[^/]+)?(?:\.html)?\/?$/i.test(pathname)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Resolves a Rumble video URL into its official embed URL via Rumble's documented oEmbed API.
 * Returns stored embed URLs immediately without extra network latency and caches oEmbed lookups.
 */
async function resolveRumbleEmbed(rawUrl, cachedEmbedUrl = '') {
  const originalUrl = String(rawUrl || '').trim();
  const storedEmbed = String(cachedEmbedUrl || '').trim();

  // Fast path: reuse already-resolved Rumble embed URL saved in MongoDB
  if (storedEmbed && /^https:\/\/(?:www\.)?rumble\.com\/embed\/[a-z0-9_-]+\/?/i.test(storedEmbed)) {
    const cleanStored = storedEmbed.endsWith('/') ? storedEmbed : `${storedEmbed}/`;
    return {
      ok: true,
      originalUrl,
      embedUrl: cleanStored,
      thumbnailUrl: '',
    };
  }

  if (!isValidRumbleUrl(originalUrl)) {
    return {
      ok: false,
      error: 'Invalid Rumble video URL. Please enter a valid Rumble video URL.',
    };
  }

  const parsed = new URL(originalUrl);
  if (/^\/embed\/[a-z0-9_-]+\/?$/i.test(parsed.pathname)) {
    const cleanEmbed = `https://rumble.com${parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`}`;
    return {
      ok: true,
      originalUrl,
      embedUrl: cleanEmbed,
      thumbnailUrl: '',
    };
  }

  const cacheKey = `rumble:${originalUrl}`;
  const cached = embedResolutionCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const oembedEndpoint = `https://rumble.com/api/Media/oembed.json?url=${encodeURIComponent(originalUrl)}`;

  try {
    const response = await fetch(oembedEndpoint, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      console.warn('[Rumble] Embed resolution failed', {
        videoProvider: 'rumble',
        originalUrl,
        httpStatus: response.status,
      });
      return {
        ok: false,
        httpStatus: response.status,
        error: 'This Rumble video may not allow embedding or may be unavailable.',
      };
    }

    const data = await response.json();
    const html = String(data?.html || '');
    const srcMatch = html.match(/src=["'](https:\/\/rumble\.com\/embed\/[^"']+)["']/i);

    if (!srcMatch?.[1]) {
      console.warn('[Rumble] No embed iframe returned by oEmbed', {
        videoProvider: 'rumble',
        originalUrl,
      });
      return {
        ok: false,
        error: 'This Rumble video may not allow embedding or may be unavailable.',
      };
    }

    const result = {
      ok: true,
      originalUrl,
      embedUrl: srcMatch[1],
      thumbnailUrl: String(data?.thumbnail_url || ''),
      title: String(data?.title || ''),
    };
    embedResolutionCache.set(cacheKey, result, EMBED_CACHE_TTL_MS);
    return result;
  } catch (err) {
    console.warn('[Rumble] oEmbed request error', {
      videoProvider: 'rumble',
      originalUrl,
      playbackError: err.message,
    });
    return {
      ok: false,
      error: 'This Rumble video may not allow embedding or may be unavailable.',
    };
  }
}

module.exports = {
  isValidRumbleUrl,
  resolveRumbleEmbed,
};

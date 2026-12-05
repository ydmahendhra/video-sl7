const FALLBACK_POSTER = '/posters/placeholder.svg';

/**
 * Optimizes Cloudinary image delivery using automatic format (WebP/AVIF)
 * and automatic quality + width constraints without altering non-Cloudinary URLs.
 */
export function getOptimizedImageUrl(rawUrl, width = 0) {
  const url = String(rawUrl || '').trim();
  if (!url) return FALLBACK_POSTER;

  if (url.startsWith('https://res.cloudinary.com/') && url.includes('/image/upload/')) {
    const marker = '/image/upload/';
    const idx = url.indexOf(marker);
    const afterMarker = url.slice(idx + marker.length);
    // Avoid duplicating transformation segments if already present
    if (/^(f_|q_|w_|c_)/.test(afterMarker)) {
      return url;
    }
    const transforms = width > 0 ? `f_auto,q_auto,w_${width},c_limit` : 'f_auto,q_auto';
    return `${url.slice(0, idx + marker.length)}${transforms}/${afterMarker}`;
  }

  return url;
}

/**
 * Guarded image onError handler to avoid infinite fallback loops.
 */
export function handleImageFallback(e, fallbackUrl = FALLBACK_POSTER) {
  const img = e.currentTarget;
  if (img.dataset.fallbackApplied === '1') return;
  img.dataset.fallbackApplied = '1';
  img.src = fallbackUrl;
}

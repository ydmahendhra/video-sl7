// Approved provider tags execute on the existing separate Vercel origin,
// not the signed-in app origin. Credentialless isolates the frame's storage
// and cookies from any sessions previously used on that Vercel origin.
export const AD_FRAME_ORIGIN = 'https://video-sl7-xjqg.vercel.app';
export function getIsolatedAdFrameUrl(slot, token) {
  if (typeof window === 'undefined' ||
      !['https://www.donghuatamil.site', 'https://donghuatamil.site'].includes(window.location.origin) ||
      !('credentialless' in HTMLIFrameElement.prototype)) return null;
  const url = new URL('/assets/ad-frame-v3.html', AD_FRAME_ORIGIN);
  url.searchParams.set('slot', slot);
  url.searchParams.set('token', token);
  return url.href;
}
export function mountAdFrame(frame, url, fallback) {
  if (url) {
    frame.credentialless = true;
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    frame.src = url;
  } else {
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
    frame.srcdoc = fallback;
  }
}

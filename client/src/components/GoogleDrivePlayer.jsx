import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export function extractGoogleDriveFileId(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  if (/^[a-zA-Z0-9_-]{18,128}$/.test(input)) return input;
  const localStreamMatch = input.match(/\/api\/media\/(?:stream|file)\/([a-zA-Z0-9_-]{10,128})/);
  if (localStreamMatch?.[1]) return localStreamMatch[1];
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('drive.google.com') && !host.includes('docs.google.com')) {
      return '';
    }
    const pathMatch = parsed.pathname.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,128})/);
    if (pathMatch?.[1]) return pathMatch[1];
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,128}$/.test(idParam)) return idParam;
  } catch {
    // ignore
  }
  return '';
}

export function buildGoogleDrivePreviewUrl(rawUrl, fileIdOverride = '') {
  const fileId = fileIdOverride || extractGoogleDriveFileId(rawUrl);
  if (!fileId) return '';
  let resourceKey = '';
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    resourceKey = parsed.searchParams.get('resourcekey') || '';
  } catch {
    // ignore
  }
  const base = `https://drive.google.com/file/d/${fileId}/preview`;
  return resourceKey ? `${base}?resourcekey=${encodeURIComponent(resourceKey)}` : base;
}

export default function GoogleDrivePlayer({ videoId = '', videoUrl = '', embedUrl = '', title = 'Video Player' }) {
  const [loaded, setLoaded] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const previewUrl = useMemo(() => {
    if (embedUrl && embedUrl.includes('drive.google.com')) {
      return buildGoogleDrivePreviewUrl(embedUrl, videoId) || embedUrl;
    }
    return buildGoogleDrivePreviewUrl(videoUrl, videoId);
  }, [embedUrl, videoUrl, videoId]);

  useEffect(() => {
    setLoaded(false);
    setTimedOut(false);
    setFailed(false);
    if (!previewUrl) return undefined;
    const timer = setTimeout(() => {
      setTimedOut(true);
    }, 12000);
    return () => clearTimeout(timer);
  }, [previewUrl, retryKey]);

  function handleRetry() {
    setRetryKey((k) => k + 1);
  }

  if (!previewUrl || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#030407] p-6 text-center">
        <AlertCircle className="mb-3 h-10 w-10 text-amber-400" />
        <p className="font-display text-base font-bold text-white sm:text-lg">
          Google Drive Video Unavailable
        </p>
        <p className="mt-1.5 max-w-md text-xs text-[#8496B8]">
          Ensure the Google Drive file is shared as &ldquo;Anyone with the link&rdquo; (Viewer) and
          has not exceeded Google Drive&apos;s playback quota.
        </p>
        <button
          type="button"
          onClick={handleRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#1558C9] px-5 py-2 text-xs font-bold text-white hover:bg-[#1045A1]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Retry Playback
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {!loaded && !timedOut && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#030407]">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D4FF24] border-t-transparent" />
          <p className="mt-3 text-xs font-semibold text-blue-100">Loading Google Drive Stream...</p>
        </div>
      )}

      {!loaded && timedOut && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#030407]/95 p-6 text-center">
          <AlertCircle className="mb-2 h-8 w-8 text-amber-400" />
          <p className="font-display text-sm font-bold text-white">
            Taking longer than expected to load
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#8496B8]">
            The file may be restricted, processing, or temporarily rate-limited by Google Drive.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      <iframe
        key={`${previewUrl}-${retryKey}`}
        src={previewUrl}
        title={title || 'Google Drive Video Player'}
        className="h-full w-full border-0"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => {
          setLoaded(true);
          setTimedOut(false);
        }}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

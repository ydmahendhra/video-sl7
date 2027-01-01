import { useEffect, useRef, useState } from 'react';
import { CirclePlay, Volume2, X } from 'lucide-react';

const VIDEO_URL = '/assets/user-guidance-v1.mp4';
const SESSION_KEY = 'donghua-home-guidance-v2-dismissed';

function wasDismissed() {
  try { return sessionStorage.getItem(SESSION_KEY) === '1'; }
  catch { return false; }
}

export default function UserGuidance({ autoOpen = true }) {
  const [open, setOpen] = useState(() => autoOpen && !wasDismissed());
  const [muted, setMuted] = useState(true);
  const [videoError, setVideoError] = useState(false);
  const dialog = useRef(null);
  const video = useRef(null);
  const launcher = useRef(null);

  function close() {
    try { sessionStorage.setItem(SESSION_KEY, '1'); } catch { /* still close */ }
    video.current?.pause();
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }));
  }

  function launch() {
    setMuted(true);
    setVideoError(false);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = oldOverflow;
    };
  }, [open]);

  function toggleSound() {
    const player = video.current;
    if (!player) return;
    player.muted = !player.muted;
    setMuted(player.muted);
    player.play().catch(() => {});
  }

  return (
    <>
      <button
        ref={launcher}
        type="button"
        onPointerUp={(event) => {
          if (event.isPrimary && event.button === 0) launch();
        }}
        onClick={launch}
        className="inline-flex w-full items-center justify-between gap-3 rounded-2xl border border-[#548EFF]/35 bg-[#0B162B]/90 px-4 py-3 text-left text-white shadow-sm transition hover:border-[#548EFF] sm:w-auto"
      >
        <span className="flex items-center gap-3">
          <CirclePlay className="h-6 w-6 shrink-0 text-[#78A7FF]" />
          <span><span className="block text-sm font-bold">User Guidance</span><span className="block text-xs text-slate-300">How to use Donghua Tamil</span></span>
        </span>
        <span className="text-xs font-semibold text-[#A8C7FF]">Watch guide</span>
      </button>
      {open && (
        <dialog
          ref={dialog}
          onCancel={(event) => { event.preventDefault(); close(); }}
          aria-labelledby="user-guidance-title"
          className="fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto overscroll-contain rounded-3xl border border-[#548EFF]/40 bg-[#0B1220] p-0 text-white shadow-[0_24px_100px_rgba(0,0,0,0.65)] backdrop:bg-black/75 backdrop:backdrop-blur-sm sm:w-[calc(100%-3rem)]"
        >
          <div className="p-3 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#548EFF]/25 bg-[#163364] text-[#9FC0FF]"><CirclePlay className="h-6 w-6" /></span>
                <div className="min-w-0">
                  <h2 id="user-guidance-title" className="text-base font-extrabold leading-tight sm:text-xl">User Guidance</h2>
                  <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">How to use Donghua Tamil</p>
                </div>
              </div>
              <button autoFocus type="button" aria-label="Close User Guidance" onClick={close} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white transition hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8CB5FF]">
                <X className="h-5 w-5" />
              </button>
            </div>
            {videoError ? (
              <div className="flex aspect-video items-center justify-center rounded-2xl bg-black px-4 text-center text-sm text-slate-300" role="status">The tutorial is temporarily unavailable. Close this guide and continue using the website.</div>
            ) : (
              <video
                ref={video}
                src={VIDEO_URL}
                className="block max-h-[68dvh] w-full rounded-2xl bg-black object-contain"
                autoPlay
                loop
                muted={muted}
                playsInline
                controls
                preload="metadata"
                onVolumeChange={() => { if (video.current) setMuted(video.current.muted); }}
                onError={() => setVideoError(true)}
                aria-label="Donghua Tamil user guidance video"
              />
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 sm:mt-4">
              {!videoError && (
                <button type="button" onClick={toggleSound} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#548EFF]/30 bg-[#142848] px-3 py-2 text-xs font-semibold text-[#B8D3FF] transition hover:bg-[#1C3B66]">
                  <Volume2 className="h-4 w-4" /> {muted ? 'Turn on sound' : 'Mute sound'}
                </button>
              )}
              <button type="button" onClick={close} className="ml-auto inline-flex min-h-10 items-center justify-center rounded-xl bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407] transition hover:brightness-95">Continue to Home</button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

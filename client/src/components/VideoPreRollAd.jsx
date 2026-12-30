import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AdsterraUnit } from './AdsterraSlot';

// A dismissible sponsored card, not a timed video ad. No-fill never locks playback.
export default function VideoPreRollAd({ title, poster, onComplete }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(onComplete, 9000);
    return () => clearTimeout(timer);
  }, [ready, onComplete]);
  return (
    <section role="region" aria-label="Pre-roll Advertisement"
      className="relative isolate flex min-h-[260px] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-[#1558C9]/45 bg-black px-3 py-3 sm:min-h-[330px]">
      {poster && <img src={poster} alt="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover opacity-30" />}
      <div className="flex w-full max-w-[340px] items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide" style={{color:'#dbeafe'}}>Sponsored</span>
        <button type="button" onClick={onComplete} aria-label="Close advertisement and watch video"
          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#1558C9] px-3 text-xs font-bold" style={{color:'#fff'}}>
          <X size={16} /> Close Ad
        </button>
      </div>
      <AdsterraUnit unitKey="rect300x250" className="max-w-[300px]" placement="preroll"
        label="" immediate onLoad={() => setReady(true)} onUnavailable={onComplete} />
      {!ready && <span role="status" className="text-xs" style={{color:'#cbd5e1'}}>Loading ad… You can close now.</span>}
      {title && <span className="max-w-full truncate text-xs" style={{color:'#cbd5e1'}}>Up next: {title}</span>}
    </section>
  );
}

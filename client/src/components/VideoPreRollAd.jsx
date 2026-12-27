import { useEffect, useState } from 'react';
import { Clock, Play, ShieldCheck, X } from 'lucide-react';
import { AdsterraUnit } from './AdsterraSlot';

const PRE_ROLL_SECONDS = 12;

export default function VideoPreRollAd({ title, onComplete }) {
  const [adLoaded, setAdLoaded] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PRE_ROLL_SECONDS);

  // If no advertisement loads within 5 seconds (e.g. blocked or empty inventory),
  // skip the empty container and start the episode immediately.
  useEffect(() => {
    setAdLoaded(false);
    setSecondsLeft(PRE_ROLL_SECONDS);
    const timeoutId = setTimeout(() => {
      setAdLoaded((loaded) => {
        if (!loaded) {
          onComplete?.();
        }
        return loaded;
      });
    }, 5000);
    return () => clearTimeout(timeoutId);
  }, [title, onComplete]);

  // Only start countdown once the advertisement iframe has loaded
  useEffect(() => {
    if (!adLoaded) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [adLoaded]);

  const isReadyToClose = adLoaded && secondsLeft === 0;
  const progressPercent = adLoaded
    ? Math.min(100, Math.round(((PRE_ROLL_SECONDS - secondsLeft) / PRE_ROLL_SECONDS) * 100))
    : 0;

  return (
    <div
      className="ad-container relative flex aspect-video min-h-[320px] w-full max-w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#1558C9]/45 bg-[#030407] p-3 shadow-cardBlue sm:min-h-0 sm:p-5"
      role="region"
      aria-label="Pre-roll Advertisement"
    >
      {/* Top Bar: Countdown or Close (X) Button */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#1558C9]/40 bg-[#1558C9]/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6DA2FF] sm:px-3 sm:text-[11px]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#D4FF24]" />
            Advertisement
          </span>
          {title && (
            <span className="hidden truncate text-xs font-medium text-[#8496B8] sm:inline-block sm:max-w-xs md:max-w-md">
              Up next: {title}
            </span>
          )}
        </div>

        {isReadyToClose ? (
          <button
            type="button"
            onClick={onComplete}
            aria-label="Close advertisement and watch video"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407] shadow-lg transition hover:brightness-95"
          >
            <X className="h-4 w-4 stroke-[2.5]" />
            <span>Close Ad</span>
          </button>
        ) : (
          <div className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[#1C2640] bg-[#0B0E17] px-3.5 py-2 text-[11px] font-bold text-white sm:text-xs">
            <Clock className="h-3.5 w-3.5 text-[#D4FF24]" />
            <span>
              {adLoaded ? (
                <>
                  Close in <span className="tabular-nums text-[#D4FF24]">{secondsLeft}s</span>
                </>
              ) : (
                'Loading Ad...'
              )}
            </span>
          </div>
        )}
      </div>

      {/* Center: Actual Adsterra Display Unit */}
      <div className="my-2 flex w-full flex-1 items-center justify-center overflow-hidden">
        <AdsterraUnit
          unitKey="rect300x250"
          placement="preroll"
          label=""
          immediate
          onLoad={() => setAdLoaded(true)}
        />
      </div>

      {/* Bottom Bar: Status + Progress */}
      <div className="w-full space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#8496B8]">
          <span className="truncate">
            {!adLoaded
              ? 'Loading sponsored advertisement...'
              : isReadyToClose
                ? 'Ad complete. Click Close Ad to start your video.'
                : `Video will unlock in ${secondsLeft} second${secondsLeft === 1 ? '' : 's'}...`}
          </span>
          {isReadyToClose && (
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex shrink-0 items-center gap-1 font-bold text-[#D4FF24] hover:underline"
            >
              <Play className="h-3 w-3 fill-current" />
              Watch Now
            </button>
          )}
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1C2640]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#1558C9] to-[#D4FF24] transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}

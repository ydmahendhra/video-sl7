import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, Lock, Play, Star } from 'lucide-react';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import { useTheme } from '../context/ThemeContext';

function getCircularOffset(idx, activeIdx, total) {
  let diff = idx - activeIdx;
  if (total > 2) {
    if (diff > total / 2) diff -= total;
    if (diff < -total / 2) diff += total;
  }
  return diff;
}

export default function HeroBanner({ items = [] }) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  const bannerItems = items.filter((entry) => Boolean(entry?.bannerImage || entry?.banner));
  const [activeIndex, setActiveIndex] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const dragStartXRef = useRef(null);
  const total = bannerItems.length;

  const pauseAutoplay = useCallback(() => {
    setPausedUntil(Date.now() + 6500);
  }, []);

  const goNext = useCallback(() => {
    if (total <= 1) return;
    pauseAutoplay();
    setActiveIndex((prev) => (prev + 1) % total);
  }, [total, pauseAutoplay]);

  const goPrev = useCallback(() => {
    if (total <= 1) return;
    pauseAutoplay();
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }, [total, pauseAutoplay]);

  useEffect(() => {
    if (total <= 1) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden && Date.now() >= pausedUntil) {
        setActiveIndex((prev) => (prev + 1) % total);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [total, pausedUntil]);

  useEffect(() => {
    if (activeIndex >= total && total > 0) {
      setActiveIndex(0);
    }
  }, [total, activeIndex]);

  if (!total) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-[#1558C9]/35 bg-gradient-to-br from-[#030407] via-[#0D3478] to-[#1558C9] p-8 text-white shadow-blueGlow sm:p-12">
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-bold text-white">
            DONGHUA TAMIL STREAMING
          </span>
          <h1 className="mt-4 font-display text-3xl font-extrabold text-white sm:text-5xl">
            Watch Trending Donghua &amp; Donghua Movies
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-blue-100 sm:text-base">
            Curated Chinese cultivation Donghua series and feature-length Donghua Movies streamed
            directly on your Watch page in HD.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/donghua"
              className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#030407] shadow-md transition hover:bg-[#1558C9]/20"
            >
              Browse Donghua
            </Link>
            <Link
              to="/movies"
              className="rounded-full border border-white/30 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              Donghua Movies
            </Link>
          </div>
        </div>
      </section>
    );
  }

  function handlePointerDown(e) {
    dragStartXRef.current = e.clientX;
  }

  function handlePointerUp(e) {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (Math.abs(dx) > 45) {
      if (dx < 0) goNext();
      else goPrev();
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    }
  }

  return (
    <section
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Featured Donghua 3D Carousel"
      className={`relative overflow-hidden rounded-3xl border px-3 py-5 transition-colors focus:outline-none sm:px-6 sm:py-7 ${
        isLight
          ? 'border-[#DFE3E8] bg-[#EEF0F4] shadow-sm'
          : 'border-[#1C2640] bg-[#0B0E17]/90 shadow-cardBlue'
      }`}
    >
      {/* Header Row */}
      <div className="mb-4 flex items-center justify-between px-1">
        <div>
          <h2
            className={`font-display text-lg font-extrabold tracking-tight sm:text-xl ${
              isLight ? 'text-[#101114]' : 'text-white'
            }`}
          >
            Featured
          </h2>
          <p className={`text-xs ${isLight ? 'text-[#626978]' : 'text-[#A4AEC2]'}`}>
            {total} featured titles
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${
            isLight
              ? 'bg-white text-[#101114] border border-[#DFE3E8]'
              : 'bg-[#101522] text-[#D4FF24] border border-[#1C2640]'
          }`}
        >
          {String(activeIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
      </div>

      {/* 3D Coverflow Stage (1:1 Square Featured Cards) */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStartXRef.current = null;
        }}
        style={{ perspective: '1200px' }}
        className="relative mx-auto flex h-[390px] w-full select-none items-center justify-center touch-pan-y sm:h-[460px] lg:h-[500px]"
      >
        {bannerItems.map((item, idx) => {
          const offset = getCircularOffset(idx, activeIndex, total);
          const absOffset = Math.abs(offset);
          const isVisible = absOffset <= 2;
          const isActive = offset === 0;
          const isMovie = item.contentType === 'movie' || item.category === 'Donghua Movie';
          const detailPath = isMovie ? `/movie/${item.id}` : `/donghua/${item.id}`;
          const watchPath = isMovie ? `/watch/movie/${item.id}` : `/watch/${item.id}/1`;
          const isPremium = item.accessType === 'premium';

          const scale = isActive ? 1 : absOffset === 1 ? 0.85 : 0.7;
          const rotateY = offset * -15;
          const translateX = offset * 56;
          const translateZ = isActive ? 0 : absOffset === 1 ? -90 : -180;
          const opacity = !isVisible ? 0 : isActive ? 1 : absOffset === 1 ? 0.82 : 0.48;
          const zIndex = 30 - absOffset * 10;

          return (
            <article
              key={item.id}
              onClick={() => {
                if (!isActive) {
                  pauseAutoplay();
                  setActiveIndex(idx);
                }
              }}
              style={{
                transform: `translate3d(${translateX}%, 0, ${translateZ}px) scale(${scale}) rotateY(${rotateY}deg)`,
                opacity,
                zIndex,
                transition:
                  'transform 650ms cubic-bezier(0.22, 1, 0.36, 1), opacity 550ms ease',
              }}
              className={`absolute w-[74%] max-w-[290px] overflow-hidden rounded-2xl border shadow-2xl will-change-transform motion-reduce:transition-none sm:w-[340px] sm:max-w-[340px] lg:w-[380px] lg:max-w-[380px] ${
                isActive ? 'cursor-default' : 'cursor-pointer'
              } ${
                isLight
                  ? 'border-[#DDE3EC] bg-white'
                  : 'border-[#263247] bg-[#101522]'
              }`}
            >
              {/* Dedicated 1:1 Square Banner Image */}
              <div className="relative aspect-square w-full overflow-hidden bg-[#05070C]">
                <img
                  src={getOptimizedImageUrl(item.bannerImage || item.banner, isActive ? 1280 : 720)}
                  alt={item.title}
                  loading={absOffset <= 1 ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                  onError={(e) => handleImageFallback(e, '/posters/placeholder.svg')}
                  className="h-full w-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                {/* Top Badges */}
                <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#2563EB] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow">
                    Featured {isMovie ? 'Movie' : 'Donghua'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                    <Star className="h-3 w-3 fill-[#D4FF24] text-[#D4FF24]" />
                    {item.rating || '8.5'}
                  </span>
                  <span className="rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-[#D4FF24] backdrop-blur">
                    {item.subDub || 'SUB • DUB'}
                  </span>
                </div>

                {/* Free / Premium Pill */}
                <span
                  className={`absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase backdrop-blur ${
                    isPremium
                      ? 'bg-amber-400 text-[#030407]'
                      : 'bg-emerald-500/90 text-white'
                  }`}
                >
                  {isPremium && <Lock className="h-2.5 w-2.5" />}
                  {isPremium ? 'Premium' : 'Free'}
                </span>
              </div>

              {/* Card Body */}
              <div className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                <div className="min-w-0 flex-1">
                  <h3
                    className={`truncate font-display text-base font-extrabold sm:text-xl ${
                      isLight ? 'text-[#101114]' : 'text-white'
                    }`}
                  >
                    {item.title}
                  </h3>
                  <p
                    className={`mt-0.5 truncate text-[11px] sm:text-xs ${
                      isLight ? 'text-[#626978]' : 'text-[#A4AEC2]'
                    }`}
                  >
                    {item.releaseYear || '2026'} •{' '}
                    {isMovie
                      ? item.duration || 'Movie'
                      : `${item.episodeCount || item.totalEpisodes || 0} Episodes`}{' '}
                    • {item.genres?.slice(0, 3).join(' · ') || 'Donghua'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    to={watchPath}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407] shadow transition hover:brightness-95"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Watch Now
                  </Link>
                  <Link
                    to={detailPath}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                      isLight
                        ? 'border-[#DFE3E8] bg-[#EEF0F4] text-[#101114] hover:bg-[#DFE3E8]'
                        : 'border-[#1C2640] bg-[#05070C] text-white hover:border-[#2563EB]'
                    }`}
                  >
                    <Info className="h-3.5 w-3.5 text-[#2563EB]" />
                    Details
                  </Link>
                </div>
              </div>
            </article>
          );
        })}

        {/* Prev / Next Arrows */}
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous Featured Donghua"
              className={`absolute left-1 top-1/2 z-40 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border shadow-lg transition sm:left-3 sm:h-10 sm:w-10 ${
                isLight
                  ? 'border-[#DFE3E8] bg-white/95 text-[#101114] hover:bg-white'
                  : 'border-white/20 bg-[#05070C]/85 text-white hover:border-[#D4FF24] hover:bg-[#2563EB]'
              }`}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next Featured Donghua"
              className={`absolute right-1 top-1/2 z-40 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border shadow-lg transition sm:right-3 sm:h-10 sm:w-10 ${
                isLight
                  ? 'border-[#DFE3E8] bg-white/95 text-[#101114] hover:bg-white'
                  : 'border-white/20 bg-[#05070C]/85 text-white hover:border-[#D4FF24] hover:bg-[#2563EB]'
              }`}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {/* Bottom Counter & Draggable Scrubber */}
      {total > 1 && (
        <div className="mt-4 flex items-center gap-3 px-1">
          <span
            className={`shrink-0 font-mono text-[11px] font-bold ${
              isLight ? 'text-[#626978]' : 'text-[#A4AEC2]'
            }`}
          >
            {String(activeIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          <input
            type="range"
            min={0}
            max={total - 1}
            step={1}
            value={activeIndex}
            onChange={(e) => {
              pauseAutoplay();
              setActiveIndex(Number(e.target.value));
            }}
            aria-label="Featured carousel progress"
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[#2563EB]/25 accent-[#2563EB]"
          />
          <span
            className={`hidden shrink-0 font-mono text-[10px] sm:inline ${
              isLight ? 'text-[#626978]' : 'text-[#A4AEC2]'
            }`}
          >
            Drag, scrub, or use arrow keys
          </span>
        </div>
      )}
    </section>
  );
}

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
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const dragStartXRef = useRef(null);
  const total = bannerItems.length;

  useEffect(() => {
    function handleResize() {
      setIsMobile(window.innerWidth < 640);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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
      <section className={`featured-section hero-intro relative overflow-hidden rounded-2xl border p-8 shadow-blueGlow sm:p-12 ${isLight ? 'border-[#CBD9ED] bg-[#EAF2FF] text-[#102044]' : 'border-[#1558C9]/35 bg-gradient-to-br from-[#030407] via-[#0D3478] to-[#1558C9] text-white'}`}>
        <div className="relative max-w-2xl">
          <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${isLight ? 'border-[#B8CCE8] bg-white text-[#1045A1]' : 'border-white/25 bg-white/15 text-white'}`}>
            DONGHUA TAMIL STREAMING
          </span>
          <h1 className={`mt-4 font-display text-3xl font-extrabold sm:text-5xl ${isLight ? 'text-[#102044]' : 'text-white'}`}>
            Watch Trending Donghua &amp; Donghua Movies
          </h1>
          <p className={`mt-3 text-sm leading-relaxed sm:text-base ${isLight ? 'text-[#344966]' : 'text-blue-100'}`}>
            Curated Chinese cultivation Donghua series and feature-length Donghua Movies streamed
            directly on your Watch page in HD.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/donghua"
              className={`rounded-full px-6 py-2.5 text-sm font-bold shadow-md transition ${isLight ? 'bg-[#1558C9] text-white hover:bg-[#1045A1]' : 'bg-white text-[#030407] hover:bg-blue-100'}`}
            >
              Browse Donghua
            </Link>
            <Link
              to="/movies"
              className={`rounded-full border px-6 py-2.5 text-sm font-semibold transition ${isLight ? 'border-[#B8CCE8] bg-white text-[#1045A1] hover:bg-[#DCE8F9]' : 'border-white/30 bg-white/10 text-white hover:bg-white/20'}`}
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
    <div className="featured-carousel-shell">
    <section
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Featured Donghua 3D Carousel"
      className={`featured-section relative overflow-hidden rounded-3xl border px-3 py-4 transition-colors focus:outline-none sm:px-6 sm:py-6 ${
        isLight
          ? 'border-[#DDE3EC] bg-[#EEF2F7] shadow-sm'
          : 'border-[#263247] bg-[#0B0E17]/90 shadow-cardBlue'
      }`}
    >
      {/* Header Row */}
      <div className="mb-3 flex items-center justify-between px-1 sm:mb-4">
        <div>
          <h2
            className={`font-display text-lg font-extrabold tracking-tight sm:text-xl ${
              isLight ? 'text-[#111827]' : 'text-white'
            }`}
          >
            Featured
          </h2>
          <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-[#B8C4D6]'}`}>
            {total} featured titles
          </p>
        </div>
      </div>

      {/* Carousel Stage: Single clean 1:1 card on mobile, 3D Coverflow on desktop */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStartXRef.current = null;
        }}
        style={isMobile ? undefined : { perspective: '1200px' }}
        className="relative mx-auto flex w-full select-none items-center justify-center touch-pan-y sm:h-[470px] lg:h-[510px]"
      >
        {bannerItems.map((item, idx) => {
          const offset = getCircularOffset(idx, activeIndex, total);
          const absOffset = Math.abs(offset);
          const isActive = offset === 0;
          const isMovie = item.contentType === 'movie' || item.category === 'Donghua Movie';
          const detailPath = isMovie ? `/movie/${item.id}` : `/donghua/${item.id}`;
          const watchPath = isMovie ? `/watch/movie/${item.id}` : `/watch/${item.id}/1`;
          const isPremium = item.accessType === 'premium';

          // On mobile: render ONLY the active card in flow so zero cards overlap
          if (isMobile && !isActive) {
            return null;
          }

          const isVisible = isMobile ? isActive : absOffset <= 2;
          const scale = isMobile || isActive ? 1 : absOffset === 1 ? 0.85 : 0.7;
          const rotateY = isMobile ? 0 : offset * -15;
          const translateX = isMobile ? 0 : offset * 56;
          const translateZ = isMobile || isActive ? 0 : absOffset === 1 ? -90 : -180;
          const opacity = !isVisible ? 0 : isActive ? 1 : absOffset === 1 ? 0.82 : 0.48;
          const zIndex = isActive ? 30 : 30 - absOffset * 10;

          return (
            <article
              key={item.id}
              onClick={() => {
                if (!isActive) {
                  pauseAutoplay();
                  setActiveIndex(idx);
                }
              }}
              style={
                isMobile
                  ? undefined
                  : {
                      transform: `translate3d(${translateX}%, 0, ${translateZ}px) scale(${scale}) rotateY(${rotateY}deg)`,
                      opacity,
                      zIndex,
                      transition:
                        'transform 650ms cubic-bezier(0.22, 1, 0.36, 1), opacity 550ms ease',
                    }
              }
              className={`${
                isMobile
                  ? 'relative w-full'
                  : 'absolute w-[340px] max-w-[340px] lg:w-[380px] lg:max-w-[380px] will-change-transform motion-reduce:transition-none'
              } overflow-hidden rounded-2xl border shadow-2xl ${
                isActive ? 'cursor-default' : 'cursor-pointer pointer-events-none sm:pointer-events-auto'
              } ${
                isLight
                  ? 'border-[#DDE3EC] bg-white'
                  : 'border-[#263247] bg-[#101522]'
              }`}
            >
              {/* Dedicated 1:1 Square Banner Image */}
              <div className="relative aspect-square w-full overflow-hidden bg-[#05070C]">
                <img
                  src={getOptimizedImageUrl(item.bannerImage || item.banner, isActive ? 1080 : 720)}
                  alt={item.title}
                  loading={absOffset <= 1 ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                  onError={(e) => handleImageFallback(e, '/posters/placeholder.svg')}
                  className="h-full w-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />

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
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {isPremium && <Lock className="h-2.5 w-2.5" />}
                  {isPremium ? 'Premium' : 'Free'}
                </span>
              </div>

              {/* Card Body (hidden on inactive background cards so text never overlaps) */}
              <div
                className={`flex flex-col gap-2.5 p-3.5 sm:p-4 ${
                  !isActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                <div className="min-w-0">
                  <h3
                    className={`truncate font-display text-base font-extrabold sm:text-lg ${
                      isLight ? 'text-[#111827]' : 'text-white'
                    }`}
                  >
                    {item.title}
                  </h3>
                  <p
                    className={`mt-0.5 truncate text-xs ${
                      isLight ? 'text-[#475569]' : 'text-[#B8C4D6]'
                    }`}
                  >
                    {item.releaseYear || '2026'} •{' '}
                    {isMovie
                      ? item.duration || 'Movie'
                      : `${item.episodeCount || item.totalEpisodes || 0} Episodes`}{' '}
                    • {item.genres?.slice(0, 3).join(' · ') || 'Donghua'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    to={watchPath}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407] shadow transition hover:brightness-95 sm:flex-none"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Watch Now
                  </Link>
                  <Link
                    to={detailPath}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition sm:flex-none ${
                      isLight
                        ? 'border-[#DDE3EC] bg-[#EEF2F7] text-[#111827] hover:bg-[#DDE3EC]'
                        : 'border-[#263247] bg-[#05070C] text-white hover:border-[#2563EB]'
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


      </div>

      {/* Single Bottom Counter & Draggable Scrubber */}
      {total > 1 && (
        <div className="mt-4 flex items-center gap-3 px-1">
          <span
            className={`shrink-0 font-mono text-[11px] font-bold ${
              isLight ? 'text-[#475569]' : 'text-[#B8C4D6]'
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
              isLight ? 'text-[#475569]' : 'text-[#B8C4D6]'
            }`}
          >
            Drag, scrub, or use arrow keys
          </span>
        </div>
      )}
    </section>
    {total > 1 && (
      <div
        className="mt-3 flex items-center justify-center gap-4"
        role="group"
        aria-label="Featured carousel navigation"
      >
        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous featured title"
          className={`grid h-11 w-12 place-items-center rounded-xl border shadow-md transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 active:scale-95 sm:h-12 sm:w-14 ${
            isLight ? 'border-[#B8CCE8] bg-white/80 text-[#1558C9] hover:bg-[#DCE8F9]' : 'border-[#6788BC] bg-[#111827] text-white hover:bg-[#1558C9]'
          }`}
        >
          <ChevronLeft size={27} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={goNext}
          aria-label="Next featured title"
          className={`grid h-11 w-12 place-items-center rounded-xl border shadow-md transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 active:scale-95 sm:h-12 sm:w-14 ${
            isLight ? 'border-[#B8CCE8] bg-white/80 text-[#1558C9] hover:bg-[#DCE8F9]' : 'border-[#6788BC] bg-[#111827] text-white hover:bg-[#1558C9]'
          }`}
        >
          <ChevronRight size={27} strokeWidth={2.6} aria-hidden="true" />
        </button>
      </div>
    )}
    </div>
  );
}


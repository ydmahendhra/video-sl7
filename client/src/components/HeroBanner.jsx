import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, Play, Star } from 'lucide-react';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';

export default function HeroBanner({ items = [] }) {
  const bannerItems = items.filter((entry) => Boolean(entry?.bannerImage || entry?.banner));
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (bannerItems.length <= 1) return undefined;
    let timer = null;

    function startTimer() {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        if (!document.hidden) {
          setActiveIndex((prev) => (prev + 1) % bannerItems.length);
        }
      }, 6500);
    }

    function handleVisibility() {
      if (document.hidden) {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      } else {
        startTimer();
      }
    }

    startTimer();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [bannerItems.length]);

  useEffect(() => {
    if (activeIndex >= bannerItems.length) {
      setActiveIndex(0);
    }
  }, [bannerItems.length, activeIndex]);

  if (!bannerItems.length) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-[#1558C9]/35 bg-gradient-to-br from-[#030407] via-[#0D3478] to-[#1558C9] p-8 text-white shadow-blueGlow sm:p-12">
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-64 w-64 rounded-full bg-sky-300/20 blur-3xl" />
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

  const current = bannerItems[activeIndex];
  const isMovie = current.contentType === 'movie' || current.category === 'Donghua Movie';
  const detailPath = isMovie ? `/movie/${current.id}` : `/donghua/${current.id}`;
  const watchPath = isMovie ? `/watch/movie/${current.id}` : `/watch/${current.id}/1`;

  return (
    <section className="relative h-[430px] w-full overflow-hidden rounded-2xl border border-[#1558C9]/35 bg-[#030407] shadow-blueGlow sm:h-[490px]">
      {/* Banner Backdrop (Dedicated Banner Image Only) */}
      <img
        src={getOptimizedImageUrl(current.bannerImage || current.banner, 1280)}
        alt={current.title}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        onError={(e) => handleImageFallback(e, '/posters/placeholder.svg')}
        className="h-full w-full object-cover object-center transition-opacity duration-500"
      />

      {/* Deep Blue Cinema Gradients for Crisp White Text Readability */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#030407] via-[#030407]/85 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#030407] via-transparent to-[#030407]/40" />

      {/* Content Overlay */}
      <div className="absolute inset-0 flex items-end sm:items-center">
        <div className="max-w-2xl p-6 sm:p-10 lg:p-12">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#1558C9] px-3 py-0.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm">
              Featured {isMovie ? 'Donghua Movie' : 'Donghua'}
            </span>
            <span className="flex items-center gap-1 rounded-full border border-white/20 bg-[#030407]/80 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur">
              <Star className="h-3.5 w-3.5 fill-[#D4FF24] text-[#D4FF24]" />
              {current.rating || '8.5'}
            </span>
            <span className="rounded-full border border-[#D4FF24]/45 bg-[#D4FF24]/15 px-2.5 py-0.5 text-xs font-semibold text-[#D4FF24]">
              {current.subDub || 'SUB • DUB'}
            </span>
          </div>

          <h1 className="font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">
            {current.title}
          </h1>

          <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-blue-100 sm:text-base">
            {current.description || current.synopsis}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-blue-200">
            <span>{current.releaseYear}</span>
            <span>•</span>
            <span>
              {isMovie
                ? current.duration || 'Movie'
                : `${current.episodeCount || current.totalEpisodes || 0} Episodes`}
            </span>
            <span>•</span>
            <span>{current.genres?.slice(0, 3).join(', ') || 'Donghua'}</span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={watchPath}
              className="inline-flex items-center gap-2 rounded-full bg-[#D4FF24] px-6 py-3 text-sm font-extrabold text-[#030407] shadow-lg transition hover:scale-[1.02] hover:brightness-95"
            >
              <Play className="h-4 w-4 fill-current" />
              Watch Now
            </Link>
            <Link
              to={detailPath}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#030407] shadow-md transition hover:bg-[#1558C9]/20"
            >
              <Info className="h-4 w-4 text-[#1558C9]" />
              Details
            </Link>
          </div>
        </div>
      </div>

      {/* Controls */}
      {items.length > 1 && (
        <>
          <div className="absolute bottom-5 right-5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev - 1 + items.length) % items.length)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-[#030407]/80 text-white transition hover:border-white hover:bg-[#1558C9]"
              aria-label="Previous Featured Donghua"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % items.length)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-[#030407]/80 text-white transition hover:border-white hover:bg-[#1558C9]"
              aria-label="Next Featured Donghua"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 sm:left-12 sm:translate-x-0">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeIndex ? 'w-7 bg-[#D4FF24]' : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

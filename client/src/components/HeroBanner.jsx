import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, Play, Star } from 'lucide-react';

export default function HeroBanner({ items = [] }) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [items.length]);

  useEffect(() => {
    if (activeIndex >= items.length) {
      setActiveIndex(0);
    }
  }, [items.length, activeIndex]);

  if (!items.length) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#0E1016] via-[#0B0C10] to-[#050507] p-8 sm:p-12">
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-[#F5B942]/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-64 w-64 rounded-full bg-[#38BDF8]/10 blur-3xl" />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#F5B942]/30 bg-[#F5B942]/10 px-3 py-1 text-xs font-bold text-[#F5B942]">
            DONGHUA TAMIL STREAMING
          </span>
          <h1 className="mt-4 font-display text-3xl font-extrabold text-white sm:text-5xl">
            Watch Trending Donghua &amp; Donghua Movies
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
            Curated Chinese cultivation Donghua series and feature-length Donghua Movies streamed
            directly on your Watch page in HD.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/donghua"
              className="rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-6 py-2.5 text-sm font-bold text-[#050507] shadow-goldGlow"
            >
              Browse Donghua
            </Link>
            <Link
              to="/movies"
              className="rounded-full border border-white/15 bg-white/[0.05] px-6 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Donghua Movies
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const current = items[activeIndex];
  const isMovie = current.contentType === 'movie' || current.category === 'Donghua Movie';
  const detailPath = isMovie ? `/movie/${current.id}` : `/donghua/${current.id}`;
  const watchPath = isMovie ? `/watch/movie/${current.id}` : `/watch/${current.id}/1`;

  return (
    <section className="relative h-[430px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0C10] sm:h-[490px]">
      {/* Banner Backdrop */}
      <img
        src={current.banner || current.cover || current.poster || '/posters/placeholder.svg'}
        alt={current.title}
        onError={(e) => {
          e.currentTarget.src = current.poster || '/posters/placeholder.svg';
        }}
        className="h-full w-full object-cover object-center transition-all duration-700"
      />

      {/* Obsidian Cinema Gradients */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#050507] via-[#050507]/85 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-transparent to-[#050507]/40" />

      {/* Content Overlay */}
      <div className="absolute inset-0 flex items-end sm:items-center">
        <div className="max-w-2xl p-6 sm:p-10 lg:p-12">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#F5B942] px-3 py-0.5 text-xs font-extrabold uppercase tracking-wider text-[#050507]">
              Featured {isMovie ? 'Donghua Movie' : 'Donghua'}
            </span>
            <span className="flex items-center gap-1 rounded-full border border-white/15 bg-[#050507]/75 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur">
              <Star className="h-3.5 w-3.5 fill-[#F5B942] text-[#F5B942]" />
              {current.rating || '8.5'}
            </span>
            <span className="rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/15 px-2.5 py-0.5 text-xs font-semibold text-[#38BDF8]">
              {current.subDub || 'SUB • DUB'}
            </span>
          </div>

          <h1 className="font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">
            {current.title}
          </h1>

          <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-300 sm:text-base">
            {current.description || current.synopsis}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span>{current.releaseYear}</span>
            <span>•</span>
            <span>{isMovie ? current.duration || 'Movie' : `${current.episodeCount || current.totalEpisodes || 0} Episodes`}</span>
            <span>•</span>
            <span>{current.genres?.slice(0, 3).join(', ') || 'Donghua'}</span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={watchPath}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-6 py-3 text-sm font-bold text-[#050507] shadow-goldGlow transition hover:scale-[1.02] hover:brightness-110"
            >
              <Play className="h-4 w-4 fill-current" />
              Watch Now
            </Link>
            <Link
              to={detailPath}
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
            >
              <Info className="h-4 w-4" />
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
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#050507]/75 text-white transition hover:border-[#F5B942] hover:bg-[#F5B942] hover:text-[#050507]"
              aria-label="Previous Featured Donghua"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % items.length)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#050507]/75 text-white transition hover:border-[#F5B942] hover:bg-[#F5B942] hover:text-[#050507]"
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
                  idx === activeIndex ? 'w-7 bg-[#F5B942]' : 'w-2 bg-white/30 hover:bg-white/50'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, Play, Sparkles, Star } from 'lucide-react';

export default function HeroBanner({ items = [] }) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [items.length]);

  if (!items.length) return null;

  const current = items[activeIndex % items.length];

  function handlePrev() {
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
  }

  function handleNext() {
    setActiveIndex((prev) => (prev + 1) % items.length);
  }

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#101626] shadow-2xl">
      {/* Background artwork */}
      <div className="relative min-h-[380px] sm:min-h-[440px] lg:min-h-[480px] w-full flex items-end sm:items-center">
        <img
          src={current.banner || current.poster || '/posters/placeholder.svg'}
          alt={current.title}
          onError={(e) => {
            e.currentTarget.src = '/posters/placeholder.svg';
          }}
          className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500"
        />

        {/* Gradient overlays for crisp readability */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0F19] via-[#0B0F19]/85 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F19] via-transparent to-[#0B0F19]/40" />

        {/* Content */}
        <div className="relative z-10 max-w-2xl px-6 py-10 sm:px-10 lg:px-12">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#7B2CFF]/40 bg-[#7B2CFF]/20 px-3 py-1 text-xs font-semibold text-[#C7A6FF]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>#{activeIndex + 1} Spotlight</span>
          </div>

          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
            {current.title}
          </h1>

          {/* Meta badges */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-md bg-[#2563EB] px-2.5 py-1 text-white">
              {current.category}
            </span>
            <span className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-slate-200">
              {current.releaseYear}
            </span>
            <span className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-slate-200">
              {current.duration || '24m'}
            </span>
            <span className="rounded-md bg-[#7B2CFF]/25 border border-[#7B2CFF]/40 px-2.5 py-1 text-[#D4BAFF]">
              {current.subDub}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 text-amber-300">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {current.rating}
            </span>
          </div>

          <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-slate-300 sm:text-base">
            {current.synopsis}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={`/watch/${current.id}/1`}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow-glow transition duration-200 hover:scale-[1.02] hover:brightness-110"
            >
              <Play className="h-4 w-4 fill-white" />
              Watch Now
            </Link>
            <Link
              to={`/anime/${current.id}`}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
            >
              <Info className="h-4 w-4" />
              Details
            </Link>
          </div>
        </div>

        {/* Carousel controls */}
        {items.length > 1 && (
          <>
            <div className="absolute bottom-5 right-5 z-10 flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous spotlight"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0B0F19]/80 text-white transition hover:border-[#7B2CFF] hover:bg-[#7B2CFF]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next spotlight"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0B0F19]/80 text-white transition hover:border-[#7B2CFF] hover:bg-[#7B2CFF]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="absolute bottom-5 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-1.5 sm:flex">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`Go to spotlight ${idx + 1}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-2 rounded-full transition-all ${
                    idx === activeIndex
                      ? 'w-7 bg-[#7B2CFF]'
                      : 'w-2 bg-white/30 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

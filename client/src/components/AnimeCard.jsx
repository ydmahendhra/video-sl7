import { Link } from 'react-router-dom';
import { Crown, Play, Star } from 'lucide-react';

export default function AnimeCard({ anime, rank }) {
  if (!anime) return null;

  const isCompleted = anime.status?.toLowerCase() === 'completed';
  const epCount = anime.episodeCount || anime.totalEpisodes || 1;

  return (
    <Link
      to={`/anime/${anime.id}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111828] transition duration-300 hover:-translate-y-1 hover:border-[#7B2CFF]/60 hover:shadow-glow"
    >
      {/* Poster Container */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#0E1422]">
        <img
          src={anime.poster || '/posters/placeholder.svg'}
          alt={anime.title}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.src = '/posters/placeholder.svg';
          }}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105 group-hover:brightness-75"
        />

        {/* Top Bar: Rank / Status cleanly separated */}
        <div className="absolute inset-x-2.5 top-2.5 z-10 flex items-center justify-between gap-2">
          {rank !== undefined ? (
            <span className="flex h-6 min-w-[26px] items-center justify-center rounded-md bg-[#7B2CFF] px-1.5 text-[11px] font-extrabold text-white shadow-lg">
              #{rank}
            </span>
          ) : (
            <span className="rounded-md bg-[#0B0F19]/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-300 border border-white/10 backdrop-blur-sm">
              {anime.category}
            </span>
          )}

          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide backdrop-blur-sm ${
              isCompleted
                ? 'bg-[#2563EB]/90 text-white'
                : 'bg-emerald-500/90 text-slate-950'
            }`}
          >
            {anime.status}
          </span>
        </div>

        {/* Bottom gradient */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0F19] via-[#0B0F19]/65 to-transparent" />

        {/* Episode Count / Movie Access & Rating */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-1.5 text-[11px] font-semibold">
          {anime.category === 'Movie' ? (
            anime.accessType === 'premium' ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/90 px-2 py-0.5 text-slate-950 font-bold">
                <Crown className="h-3 w-3" />
                PREMIUM
              </span>
            ) : (
              <span className="rounded-md bg-emerald-500/85 px-2 py-0.5 text-slate-950 font-bold">
                FREE MOVIE
              </span>
            )
          ) : (
            <span className="rounded-md bg-white/15 px-2 py-0.5 text-white backdrop-blur-sm">
              {epCount} {epCount === 1 ? 'EP' : 'EPS'}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-amber-300 backdrop-blur-sm">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            {anime.rating ?? '8.5'}
          </span>
        </div>

        {/* Hover Watch Now Overlay */}
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0F19]/55 opacity-0 backdrop-blur-[2px] transition duration-300 group-hover:opacity-100">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-glow transform translate-y-2 transition duration-300 group-hover:translate-y-0">
            <Play className="h-3.5 w-3.5 fill-white" />
            Watch Now
          </span>
        </div>
      </div>

      {/* Card Footer Info */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <h3 className="line-clamp-2 text-sm font-bold text-slate-100 transition group-hover:text-[#B48BFF]">
          {anime.title}
        </h3>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-400">{anime.releaseYear}</span>
          <span className="truncate rounded bg-[#7B2CFF]/20 border border-[#7B2CFF]/35 px-2 py-0.5 text-[10px] font-bold uppercase text-[#C7A6FF]">
            {anime.subDub || 'SUB'}
          </span>
        </div>
      </div>
    </Link>
  );
}

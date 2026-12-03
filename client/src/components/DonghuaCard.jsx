import { Link } from 'react-router-dom';
import { Crown, Film, Play, Star } from 'lucide-react';

export default function DonghuaCard({ item, anime, badgeText }) {
  const data = item || anime;
  if (!data) return null;

  const isMovie = data.contentType === 'movie' || data.category === 'Donghua Movie';
  const detailPath = isMovie ? `/movie/${data.id}` : `/donghua/${data.id}`;

  return (
    <Link
      to={detailPath}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E1016] transition-all duration-300 hover:-translate-y-1 hover:border-[#F5B942]/60 hover:shadow-goldGlow"
    >
      {/* Poster Container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#141720]">
        <img
          src={data.poster || '/posters/placeholder.svg'}
          alt={data.title}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.src = '/posters/placeholder.svg';
          }}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        {/* Subtle Dark Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-[#050507]/20 to-transparent opacity-90" />

        {/* Top Left Tag */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          {badgeText ? (
            <span className="rounded-md bg-[#F5B942] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#050507] shadow">
              {badgeText}
            </span>
          ) : isMovie ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#38BDF8] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#050507] shadow">
              <Film className="h-2.5 w-2.5" />
              Movie
            </span>
          ) : (
            <span className="rounded-md bg-[#050507]/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#F5B942] backdrop-blur-sm">
              Donghua
            </span>
          )}
        </div>

        {/* Top Right Badge */}
        {isMovie && data.accessType === 'premium' ? (
          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-[#F5B942] px-2 py-0.5 text-[10px] font-extrabold text-[#050507]">
            <Crown className="h-2.5 w-2.5" />
            VIP
          </span>
        ) : (
          <span className="absolute right-2.5 top-2.5 rounded-md border border-white/15 bg-[#050507]/80 px-2 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-sm">
            {data.subDub || 'SUB • DUB'}
          </span>
        )}

        {/* Hover Play Overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-[#050507]/50 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] text-[#050507] shadow-goldGlow transition-transform duration-300 group-hover:scale-110">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
        </div>

        {/* Bottom Metadata Overlay */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-xs font-medium text-slate-200">
          <span className="flex items-center gap-1 rounded bg-[#050507]/80 px-1.5 py-0.5 backdrop-blur-sm">
            <Star className="h-3 w-3 fill-[#F5B942] text-[#F5B942]" />
            {data.rating || '8.0'}
          </span>
          <span className="rounded bg-[#050507]/80 px-1.5 py-0.5 text-[11px] backdrop-blur-sm">
            {isMovie ? data.duration || 'Movie' : `EP ${data.episodeCount || data.totalEpisodes || 0}`}
          </span>
        </div>
      </div>

      {/* Info Footer */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <div>
          <h3 className="line-clamp-1 font-display text-sm font-semibold text-white transition-colors group-hover:text-[#F5B942]">
            {data.title}
          </h3>
          <p className="mt-1 line-clamp-1 text-xs text-slate-400">
            {data.genres?.slice(0, 2).join(' • ') || 'Donghua'}
          </p>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-slate-400">
          <span>{data.releaseYear}</span>
          <span
            className={`font-medium ${
              data.status === 'Ongoing' ? 'text-[#38BDF8]' : 'text-emerald-400'
            }`}
          >
            {isMovie ? (data.accessType === 'premium' ? 'Premium' : 'Free') : data.status}
          </span>
        </div>
      </div>
    </Link>
  );
}

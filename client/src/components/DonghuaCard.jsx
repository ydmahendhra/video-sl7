import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Coins, Film, Play, Star } from 'lucide-react';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';

function DonghuaCard({ item, badgeText }) {
  const data = item;
  if (!data) return null;

  const isMovie = data.contentType === 'movie' || data.category === 'Donghua Movie';
  const detailPath = isMovie ? `/movie/${data.id}` : `/donghua/${data.id}`;
  const posterUrl = getOptimizedImageUrl(data.poster, 480);

  return (
    <Link
      to={detailPath}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-[#1C2640] bg-[#0B0E17] shadow-cardBlue transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1 hover:border-[#1558C9] hover:shadow-blueGlow"
    >
      {/* Poster Container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#1558C9]/15">
        <img
          src={posterUrl}
          alt={data.title}
          loading="lazy"
          decoding="async"
          onError={handleImageFallback}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        {/* Subtle Dark Blue Bottom Scrim for Poster Overlay Readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#030407]/90 via-transparent to-transparent" />

        {/* Top Left Tag */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          {badgeText ? (
            <span className="rounded-md bg-[#1558C9] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow">
              {badgeText}
            </span>
          ) : isMovie ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#D4FF24] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#030407] shadow">
              <Film className="h-2.5 w-2.5" />
              Movie
            </span>
          ) : (
            <span className="rounded-md bg-[#1558C9] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow">
              Donghua
            </span>
          )}
        </div>

        {/* Top Right Badge */}
        {isMovie && data.accessType === 'premium' ? (
          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-[#030407] px-2 py-0.5 text-[10px] font-extrabold text-[#D4FF24] shadow">
            <Coins className="h-2.5 w-2.5" />
            {data.coinPrice || 10}
          </span>
        ) : (
          <span className="absolute right-2.5 top-2.5 rounded-md border border-white/25 bg-[#030407]/85 px-2 py-0.5 text-[10px] font-medium text-white">
            {data.subDub || 'SUB • DUB'}
          </span>
        )}

        {/* Hover Play Overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-[#030407]/40 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#D4FF24] text-[#030407] shadow-xl transition-transform duration-300 group-hover:scale-110">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
        </div>

        {/* Bottom Metadata Overlay */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-xs font-medium text-white">
          <span className="flex items-center gap-1 rounded bg-[#030407]/85 px-1.5 py-0.5">
            <Star className="h-3 w-3 fill-[#D4FF24] text-[#D4FF24]" />
            {data.rating || '8.0'}
          </span>
          <span className="rounded bg-[#030407]/85 px-1.5 py-0.5 text-[11px]">
            {isMovie ? data.duration || 'Movie' : `EP ${data.episodeCount || data.totalEpisodes || 0}`}
          </span>
        </div>
      </div>

      {/* Info Footer */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <div>
          <h3 className="line-clamp-1 font-display text-sm font-bold text-white transition-colors group-hover:text-[#D4FF24]">
            {data.title}
          </h3>
          <p className="mt-1 line-clamp-1 text-xs text-[#8496B8]">
            {data.genres?.slice(0, 2).join(' • ') || 'Donghua'}
          </p>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-[#1C2640] pt-2 text-[11px] text-[#8496B8]">
          <span>{data.releaseYear}</span>
          <span
            className={`font-semibold ${
              data.status === 'Ongoing' ? 'text-[#1558C9]' : 'text-emerald-400'
            }`}
          >
            {isMovie ? (data.accessType === 'premium' ? `${data.coinPrice || 10} Coins` : 'Free') : data.status}
          </span>
        </div>
      </div>
    </Link>
  );
}

export default memo(DonghuaCard);

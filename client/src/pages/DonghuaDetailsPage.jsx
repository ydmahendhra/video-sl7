import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Clock,
  Coins,
  Film,
  Languages,
  Play,
  Star,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import EmptyState from '../components/EmptyState';
import { AdsterraUnit, ResponsiveAdBanner } from '../components/AdsterraSlot';

export default function DonghuaDetailsPage({ isMovieMode = false }) {
  const { id } = useParams();
  const { account, setAccount } = useAuth();

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedInWatchlist, setSavedInWatchlist] = useState(false);

  useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = isMovieMode ? await api.getMovieById(id) : await api.getDonghuaById(id);
        if (!ignore) {
          setItem(data);
        }
      } catch (err) {
        if (!ignore) setError(err.message || 'Unable to load details');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [id, isMovieMode]);

  useEffect(() => {
    if (account && item?.slug) {
      setSavedInWatchlist(Boolean(account.watchlist?.includes(item.slug)));
    } else {
      setSavedInWatchlist(false);
    }
  }, [account?.watchlist, item?.slug, account]);

  async function handleToggleWatchlist() {
    if (!item || !account || account.role === 'admin') return;
    try {
      const res = await api.toggleWatchlist(item.slug);
      setSavedInWatchlist(res.saved);
      if (Array.isArray(res.watchlist)) {
        setAccount((prev) => (prev ? { ...prev, watchlist: res.watchlist } : prev));
      }
    } catch {
      // Ignore toggle error cleanly
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-96 rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (error || !item) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <EmptyState
          title="Content Not Available"
          description="This title has been removed or is no longer available."
          actionLabel="Back to Home"
          actionTo="/"
        />
      </main>
    );
  }

  const episodes = item.episodes || [];
  const firstEpisode = episodes[0];
  const watchTarget = isMovieMode
    ? `/watch/movie/${item.id}`
    : `/watch/${item.id}/${firstEpisode?.episodeNumber || 1}`;

  return (
    <main className="pb-16">
      {/* Banner Header */}
      <div className="relative border-b border-blue-900/20 bg-[#030407] text-white">
        <div className="absolute inset-0 overflow-hidden">
          <img
            src={getOptimizedImageUrl(item.banner || item.cover || item.poster, 1280)}
            alt={item.title}
            decoding="async"
            onError={handleImageFallback}
            className="h-full w-full object-cover opacity-25 blur-sm"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#030407] via-[#030407]/80 to-[#030407]/60" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-8 md:flex-row">
            {/* Poster / Cover Card */}
            <div className="mx-auto w-56 shrink-0 md:mx-0 md:w-64">
              <div className="overflow-hidden rounded-2xl border-2 border-white/25 bg-[#0A0D14] shadow-2xl">
                <img
                  src={getOptimizedImageUrl(item.cover || item.poster, 520)}
                  alt={item.title}
                  decoding="async"
                  onError={handleImageFallback}
                  className="aspect-[2/3] w-full object-cover"
                />
              </div>
            </div>

            {/* Metadata */}
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#1558C9] px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
                  {isMovieMode ? 'Donghua Movie' : 'Donghua'}
                </span>
                <span className="rounded-full border border-[#D4FF24]/45 bg-[#D4FF24]/15 px-3 py-1 text-xs font-semibold text-[#D4FF24]">
                  {item.subDub || 'SUB • DUB'}
                </span>
                <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-medium text-white">
                  {item.status || 'Ongoing'}
                </span>
                {isMovieMode && item.accessType === 'premium' && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                      item.coinType === 'silver'
                        ? 'bg-slate-200 text-[#030407]'
                        : 'bg-amber-300 text-[#030407]'
                    }`}
                  >
                    <Coins className="h-3.5 w-3.5 text-[#030407]" />
                    {item.coinPrice || 10} {item.coinType === 'silver' ? 'Silver Coins' : 'Gold Coins'}
                  </span>
                )}
              </div>

              <h1 className="mt-4 font-display text-3xl font-extrabold text-white sm:text-4xl">
                {item.title}
              </h1>
              {item.altTitle && (
                <p className="mt-1 text-sm font-medium text-blue-200">{item.altTitle}</p>
              )}

              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-blue-100 sm:text-base">
                {item.description || item.synopsis || 'No description provided yet.'}
              </p>

              {/* Stats Grid */}
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                  <div className="flex items-center gap-1.5 text-xs text-blue-200">
                    <Star className="h-3.5 w-3.5 text-[#D4FF24]" />
                    Rating
                  </div>
                  <p className="mt-1 font-display text-base font-bold text-white">
                    {item.rating || '8.0'} / 10
                  </p>
                </div>

                <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                  <div className="flex items-center gap-1.5 text-xs text-blue-200">
                    <Calendar className="h-3.5 w-3.5 text-[#D4FF24]" />
                    Year
                  </div>
                  <p className="mt-1 font-display text-base font-bold text-white">
                    {item.releaseYear}
                  </p>
                </div>

                <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                  <div className="flex items-center gap-1.5 text-xs text-blue-200">
                    <Film className="h-3.5 w-3.5 text-[#D4FF24]" />
                    {isMovieMode ? 'Runtime' : 'Episodes'}
                  </div>
                  <p className="mt-1 font-display text-base font-bold text-white">
                    {isMovieMode
                      ? item.duration || '1h 45m'
                      : `${episodes.length} / ${item.totalEpisodes || episodes.length}`}
                  </p>
                </div>

                <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
                  <div className="flex items-center gap-1.5 text-xs text-blue-200">
                    <Languages className="h-3.5 w-3.5 text-[#D4FF24]" />
                    Languages
                  </div>
                  <p className="mt-1 truncate font-display text-sm font-bold text-white">
                    {item.languages?.join(', ') || 'Chinese, Tamil'}
                  </p>
                </div>
              </div>

              {/* Genres */}
              {item.genres?.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {item.genres.map((genre) => (
                    <Link
                      key={genre}
                      to={`/search?q=${encodeURIComponent(genre)}`}
                      className="rounded-lg border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100 transition hover:bg-white hover:text-[#030407]"
                    >
                      {genre}
                    </Link>
                  ))}
                </div>
              )}

              {/* Actions */}
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to={watchTarget}
                  className="inline-flex items-center gap-2 rounded-full bg-[#D4FF24] px-7 py-3 text-sm font-extrabold text-[#030407] shadow-lg transition hover:brightness-95"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {isMovieMode
                    ? 'Watch Donghua Movie'
                    : firstEpisode
                      ? `Watch Episode ${firstEpisode.episodeNumber}`
                      : 'Watch Donghua'}
                </Link>

                {account && account.role === 'user' && (
                  <button
                    type="button"
                    onClick={handleToggleWatchlist}
                    className={`inline-flex items-center gap-2 rounded-full border px-5 py-3 text-sm font-semibold transition ${
                      savedInWatchlist
                        ? 'border-white bg-white text-[#6DA2FF]'
                        : 'border-white/25 bg-white/10 text-white hover:bg-white hover:text-[#030407]'
                    }`}
                  >
                    {savedInWatchlist ? (
                      <>
                        <BookmarkCheck className="h-4 w-4" />
                        Saved in Watchlist
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-4 w-4" />
                        Add to Watchlist
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* High-Visibility Banner Below Hero */}
      <div className="mx-auto mt-8 max-w-7xl px-4 sm:px-6 lg:px-8">
        <ResponsiveAdBanner />
      </div>

      {/* Episodes / Movie Parts Playlist */}
      {isMovieMode ? (
        <section className="mx-auto mt-10 max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold text-white">
            Movie Playlist ({(item.parts || []).length} Parts)
          </h2>

          {(!item.parts || item.parts.length === 0) ? (
            <div className="mt-4">
              <EmptyState
                title="No movie parts added yet."
                description="An Administrator can upload movie parts for this playlist from the Admin Panel."
              />
            </div>
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {item.parts.map((part) => (
                <Link
                  key={part.id || part.partNumber}
                  to={`/watch/movie/${item.id}/${part.partNumber}`}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue transition hover:border-[#1558C9] hover:bg-[#1558C9]/15"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-xs font-bold text-[#6DA2FF]">
                        PART {String(part.partNumber).padStart(2, '0')}
                      </span>
                      {part.accessType === 'premium' ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded bg-[#030407] px-2 py-0.5 text-[10px] font-extrabold ${
                            part.coinType === 'silver' ? 'text-slate-200' : 'text-amber-300'
                          }`}
                        >
                          <Coins className="h-2.5 w-2.5" />
                          {part.coinPrice || 10} {part.coinType === 'silver' ? 'SILVER' : 'GOLD'}
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          FREE
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 truncate font-display text-sm font-semibold text-white group-hover:text-[#D4FF24]">
                      {part.title}
                    </h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#8496B8]">
                      <Clock className="h-3 w-3" />
                      {part.duration || '25m'}
                    </p>
                  </div>

                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1558C9]/15 text-[#1558C9] transition group-hover:bg-[#1558C9] group-hover:text-white">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="mx-auto mt-10 max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold text-white">
            Episodes ({episodes.length})
          </h2>

          {episodes.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No episodes added yet."
                description="An Administrator can publish episodes for this Donghua from the Admin Panel."
              />
            </div>
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {episodes.map((ep) => (
                <Link
                  key={ep.id}
                  to={`/watch/${item.id}/${ep.episodeNumber}`}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue transition hover:border-[#1558C9] hover:bg-[#1558C9]/15"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-xs font-bold text-[#6DA2FF]">
                        EP {ep.episodeNumber}
                      </span>
                      {ep.accessType === 'premium' ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded bg-[#030407] px-2 py-0.5 text-[10px] font-extrabold ${
                            ep.coinType === 'silver' ? 'text-slate-200' : 'text-amber-300'
                          }`}
                        >
                          <Coins className="h-2.5 w-2.5" />
                          {ep.coinPrice || 10} {ep.coinType === 'silver' ? 'SILVER' : 'GOLD'}
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          FREE
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 truncate font-display text-sm font-semibold text-white group-hover:text-[#D4FF24]">
                      {ep.title}
                    </h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#8496B8]">
                      <Clock className="h-3 w-3" />
                      {ep.duration || '24:00'}
                    </p>
                  </div>

                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1558C9]/15 text-[#1558C9] transition group-hover:bg-[#1558C9] group-hover:text-white">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Responsive Details Page Ad Placement */}
      <section className="mx-auto mt-10 max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <ResponsiveAdBanner />
        <div className="flex justify-center">
          <AdsterraUnit unitKey="rect300x250" />
        </div>
      </section>
    </main>
  );
}

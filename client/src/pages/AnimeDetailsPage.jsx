import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Check,
  Clock,
  Crown,
  Globe,
  Layers,
  Play,
  Search,
  Star,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { getAnimeProgress } from '../utils/storage';
import EmptyState from '../components/EmptyState';

export default function AnimeDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { account, refreshAuth } = useAuth();

  const [anime, setAnime] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [epFilter, setEpFilter] = useState('');
  const [savedInList, setSavedInList] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadDetails() {
      try {
        setLoading(true);
        setError('');
        const data = await api.getAnimeById(id);
        setAnime(data);
        setEpisodes(data.episodes || []);
      } catch (err) {
        setError(err.message || 'Title not found');
      } finally {
        setLoading(false);
      }
    }
    loadDetails();
  }, [id]);

  useEffect(() => {
    if (!anime) return;
    if (account?.watchlist) {
      setSavedInList(account.watchlist.includes(anime.id));
    } else {
      setSavedInList(false);
    }
  }, [account, anime]);

  async function handleToggleWatchlist() {
    if (!account) {
      navigate('/login', { state: { from: `/anime/${id}` } });
      return;
    }
    try {
      const res = await api.toggleWatchlist(anime.id);
      setSavedInList(Boolean(res.saved));
      await refreshAuth();
    } catch {
      // Ignore transient errors
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-[360px] w-full rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (error || !anime) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <EmptyState
          title="Title Not Found"
          description={error || 'The requested series or movie could not be loaded.'}
          actionLabel="Back to Home"
          actionTo="/"
        />
      </main>
    );
  }

  const isMovie = anime.category === 'Movie';
  const savedProgress = getAnimeProgress(anime.id);
  const firstEpisodeNumber = episodes[0]?.episodeNumber || 1;
  const resumeEpisodeNumber = savedProgress?.episodeNumber || firstEpisodeNumber;
  const watchTarget = isMovie
    ? `/watch/movie/${anime.id}`
    : `/watch/${anime.id}/${resumeEpisodeNumber}`;

  const filteredEpisodes = episodes.filter((ep) => {
    const q = epFilter.trim().toLowerCase();
    if (!q) return true;
    return String(ep.episodeNumber).includes(q) || (ep.title || '').toLowerCase().includes(q);
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <Link
        to="/"
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Home
      </Link>

      {/* Details Hero Card */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#101626] p-6 sm:p-8 lg:p-10">
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-25">
          <img
            src={anime.banner || anime.poster || '/posters/placeholder.svg'}
            alt=""
            className="h-full w-full scale-110 object-cover blur-2xl"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101626] via-[#101626]/70 to-[#0B0F19]" />
        </div>

        <div className="relative z-10 flex flex-col gap-8 md:flex-row">
          <div className="mx-auto w-56 shrink-0 md:mx-0 md:w-64">
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#0B0F19] shadow-2xl">
              <img
                src={anime.poster || '/posters/placeholder.svg'}
                alt={anime.title}
                onError={(e) => {
                  e.currentTarget.src = '/posters/placeholder.svg';
                }}
                className="aspect-[3/4] w-full object-cover"
              />
            </div>
          </div>

          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="rounded-md bg-[#2563EB] px-2.5 py-1 text-white">
                {anime.category}
              </span>
              <span
                className={`rounded-md px-2.5 py-1 ${
                  anime.status === 'Completed'
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-400/30'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                }`}
              >
                {anime.status}
              </span>
              <span className="rounded-md bg-[#7B2CFF]/25 border border-[#7B2CFF]/40 px-2.5 py-1 text-[#D4BAFF]">
                {anime.subDub}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 text-amber-300">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {anime.rating}
              </span>
              {isMovie && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                    anime.accessType === 'premium'
                      ? 'bg-amber-500/20 border border-amber-400/40 text-amber-300'
                      : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                  }`}
                >
                  {anime.accessType === 'premium' ? (
                    <>
                      <Crown className="h-3.5 w-3.5" />
                      PREMIUM MOVIE
                    </>
                  ) : (
                    'FREE MOVIE'
                  )}
                </span>
              )}
            </div>

            <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {anime.title}
            </h1>
            {anime.altTitle && (
              <p className="mt-1 text-sm font-medium text-slate-400">{anime.altTitle}</p>
            )}

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
              {anime.synopsis}
            </p>

            {/* Quick Facts */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-[#0B0F19]/75 p-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Calendar className="h-3.5 w-3.5 text-[#B48BFF]" />
                  Release Year
                </div>
                <p className="mt-1 text-sm font-bold text-white">{anime.releaseYear}</p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F19]/75 p-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Layers className="h-3.5 w-3.5 text-[#B48BFF]" />
                  {isMovie ? 'Format' : 'Episodes'}
                </div>
                <p className="mt-1 text-sm font-bold text-white">
                  {isMovie ? 'Feature Movie' : `${anime.totalEpisodes} (${episodes.length} uploaded)`}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F19]/75 p-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-[#B48BFF]" />
                  Duration
                </div>
                <p className="mt-1 text-sm font-bold text-white">{anime.duration || '24m'}</p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F19]/75 p-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Globe className="h-3.5 w-3.5 text-[#2563EB]" />
                  Status
                </div>
                <p className="mt-1 text-sm font-bold text-white">{anime.status}</p>
              </div>
            </div>

            {/* Genres */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-400">Genres:</span>
              {(anime.genres || []).map((genre) => (
                <Link
                  key={genre}
                  to={`/search?q=${encodeURIComponent(genre)}`}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-[#7B2CFF] hover:text-white"
                >
                  {genre}
                </Link>
              ))}
            </div>

            {/* Available Languages */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-400">Available Languages:</span>
              {(anime.languages || []).map((lang) => (
                <span
                  key={lang}
                  className="rounded-md border border-[#2563EB]/40 bg-[#2563EB]/15 px-2.5 py-0.5 text-xs font-semibold text-blue-300"
                >
                  {lang}
                </span>
              ))}
            </div>

            {/* Watch Now & Watchlist CTA */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {isMovie || episodes.length > 0 ? (
                <Link
                  to={watchTarget}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-7 py-3.5 text-sm font-bold text-white shadow-glow transition hover:scale-[1.02] hover:brightness-110"
                >
                  <Play className="h-4 w-4 fill-white" />
                  {isMovie
                    ? 'Watch Movie'
                    : savedProgress
                      ? `Continue Watching (EP ${savedProgress.episodeNumber})`
                      : 'Watch Now'}
                </Link>
              ) : (
                <span className="rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-slate-300">
                  No episodes uploaded yet
                </span>
              )}

              {account?.role !== 'admin' && (
                <button
                  type="button"
                  onClick={handleToggleWatchlist}
                  className={`inline-flex items-center gap-2 rounded-full border px-5 py-3.5 text-sm font-bold transition ${
                    savedInList
                      ? 'border-[#7B2CFF] bg-[#7B2CFF]/20 text-white'
                      : 'border-white/15 bg-white/5 text-slate-200 hover:border-[#7B2CFF]/60 hover:bg-white/10'
                  }`}
                >
                  {savedInList ? (
                    <>
                      <Check className="h-4 w-4 text-[#B48BFF]" />
                      In My List
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      Add to My List
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Episode List (for Series / Donghua) */}
      {!isMovie && (
        <section className="mt-10">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
                Episodes ({episodes.length})
              </h2>
              <p className="text-xs text-slate-400">
                Free episodes are open to all; Premium episodes require an active subscription
              </p>
            </div>

            {episodes.length > 0 && (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={epFilter}
                  onChange={(e) => setEpFilter(e.target.value)}
                  placeholder="Search episode number or title..."
                  className="w-full rounded-xl border border-white/10 bg-[#101626] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-[#7B2CFF]"
                />
              </div>
            )}
          </div>

          {filteredEpisodes.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEpisodes.map((ep) => {
                const isLastWatched = savedProgress?.episodeNumber === ep.episodeNumber;
                const isPremium = ep.accessType === 'premium';
                return (
                  <Link
                    key={ep.id}
                    to={`/watch/${anime.id}/${ep.episodeNumber}`}
                    className={`group flex items-center justify-between gap-3 rounded-2xl border p-4 transition ${
                      isLastWatched
                        ? 'border-[#7B2CFF] bg-[#7B2CFF]/15'
                        : 'border-white/10 bg-[#111828] hover:border-[#2563EB]/60 hover:bg-[#151E33]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                          isLastWatched
                            ? 'bg-[#7B2CFF] text-white'
                            : 'bg-white/5 text-slate-200 group-hover:bg-[#2563EB] group-hover:text-white'
                        }`}
                      >
                        {ep.episodeNumber}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-white group-hover:text-[#B48BFF]">
                            {ep.title}
                          </p>
                          {isPremium ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              <Crown className="h-2.5 w-2.5" />
                              PREMIUM
                            </span>
                          ) : (
                            <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                              FREE
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          Duration: {ep.duration || '24:00'}
                        </p>
                      </div>
                    </div>

                    <Play className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-white group-hover:fill-white" />
                  </Link>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No episodes available."
              description="Episodes uploaded by the Admin will appear here."
              actionLabel={epFilter ? 'Clear Search' : undefined}
              onAction={epFilter ? () => setEpFilter('') : undefined}
            />
          )}
        </section>
      )}
    </main>
  );
}

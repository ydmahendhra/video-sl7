import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Info,
  ListVideo,
  Lock,
  Play,
  Search,
  Star,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { getAnimeProgress, saveWatchProgress } from '../utils/storage';
import VideoPlayer from '../components/VideoPlayer';
import EmptyState from '../components/EmptyState';

export default function WatchPage({ isMovieMode = false }) {
  const { animeId, movieId, episodeNumber } = useParams();
  const targetId = isMovieMode ? movieId : animeId;
  const navigate = useNavigate();
  const { account } = useAuth();

  const [anime, setAnime] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [playback, setPlayback] = useState({
    videoProvider: 'direct',
    videoId: '',
    videoUrl: '',
    embedUrl: null,
    embedError: null,
    sources: [],
  });
  const [accessGate, setAccessGate] = useState(null); // null | { reason, message }
  const [verifyingAccess, setVerifyingAccess] = useState(true);
  const [epSearch, setEpSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Step 1: Load series metadata & public episode list (without raw URLs)
  useEffect(() => {
    async function loadMeta() {
      try {
        setLoading(true);
        setError('');
        const seriesData = await api.getAnimeById(targetId);
        setAnime(seriesData);
        setEpisodes(seriesData.episodes || []);
      } catch (err) {
        setError(err.message || 'Unable to load title');
      } finally {
        setLoading(false);
      }
    }
    loadMeta();
  }, [targetId]);

  const currentEpNum = Number(episodeNumber) || episodes[0]?.episodeNumber || 1;
  const currentIndex = episodes.findIndex((ep) => ep.episodeNumber === currentEpNum);
  const currentEpisode = currentIndex >= 0 ? episodes[currentIndex] : episodes[0] || null;
  const prevEpisode = currentIndex > 0 ? episodes[currentIndex - 1] : null;
  const nextEpisode =
    currentIndex >= 0 && currentIndex < episodes.length - 1 ? episodes[currentIndex + 1] : null;

  // Step 2: Request backend playback authorization (/api/watch/:episodeId or /api/watch/movie/:movieId)
  useEffect(() => {
    async function verifyPlaybackAccess() {
      if (!anime) return;

      setVerifyingAccess(true);
      try {
        if (isMovieMode) {
          const res = await api.watchMovie(anime.id);
          if (res.ok && res.data?.allowed) {
            setAccessGate(null);
            setPlayback({
              videoProvider: res.data.videoProvider || 'direct',
              videoId: res.data.videoId || '',
              videoUrl: res.data.videoUrl || '',
              embedUrl: res.data.embedUrl || null,
              embedError: res.data.embedError || null,
              sources: res.data.sources || [],
            });
          } else {
            setPlayback({
              videoProvider: 'direct',
              videoId: '',
              videoUrl: '',
              embedUrl: null,
              embedError: null,
              sources: [],
            });
            setAccessGate({
              reason: res.data?.reason || 'PREMIUM_REQUIRED',
              message: res.data?.message || 'Unable to play this movie.',
            });
          }
          return;
        }

        if (!currentEpisode) {
          setPlayback({
            videoProvider: 'direct',
            videoId: '',
            videoUrl: '',
            embedUrl: null,
            embedError: null,
            sources: [],
          });
          setAccessGate(null);
          return;
        }

        const res = await api.watchEpisode(currentEpisode.id);
        if (res.ok && res.data?.allowed) {
          setAccessGate(null);
          setPlayback({
            videoProvider: res.data.videoProvider || 'direct',
            videoId: res.data.videoId || '',
            videoUrl: res.data.videoUrl || '',
            embedUrl: res.data.embedUrl || null,
            embedError: res.data.embedError || null,
            sources: res.data.sources || [],
          });
        } else {
          setPlayback({
            videoProvider: 'direct',
            videoId: '',
            videoUrl: '',
            embedUrl: null,
            embedError: null,
            sources: [],
          });
          setAccessGate({
            reason: res.data?.reason || 'PREMIUM_REQUIRED',
            message: res.data?.message || 'Access restricted.',
          });
        }
      } finally {
        setVerifyingAccess(false);
      }
    }

    verifyPlaybackAccess();
  }, [anime, currentEpisode, isMovieMode, account]);

  // Save initial view progress
  useEffect(() => {
    if (!anime || accessGate) return;
    if (!isMovieMode && !currentEpisode) return;

    const epNum = isMovieMode ? 1 : currentEpisode.episodeNumber;
    const epTitle = isMovieMode ? anime.title : currentEpisode.title;

    saveWatchProgress({
      animeId: anime.id,
      animeTitle: anime.title,
      animePoster: anime.poster,
      animeCategory: anime.category,
      episodeNumber: epNum,
      episodeTitle: epTitle,
      currentTime: 0,
      duration: 0,
    });

    if (account) {
      api
        .saveWatchHistory({
          animeId: anime.id,
          animeTitle: anime.title,
          animePoster: anime.poster,
          animeCategory: anime.category,
          episodeNumber: epNum,
          episodeTitle: epTitle,
          currentTime: 0,
          duration: 0,
        })
        .catch(() => {});
    }
  }, [anime, currentEpisode, isMovieMode, accessGate, account]);

  const initialSeekTime = useMemo(() => {
    if (!anime || isMovieMode || !currentEpisode) return 0;
    const saved = getAnimeProgress(anime.id);
    return saved && saved.episodeNumber === currentEpisode.episodeNumber ? saved.currentTime : 0;
  }, [anime, currentEpisode, isMovieMode]);

  const filteredEpisodes = useMemo(() => {
    const q = epSearch.trim().toLowerCase();
    if (!q) return episodes;
    return episodes.filter(
      (ep) => String(ep.episodeNumber).includes(q) || (ep.title || '').toLowerCase().includes(q)
    );
  }, [episodes, epSearch]);

  function handleProgress(currentTime, duration) {
    if (!anime || accessGate) return;
    const epNum = isMovieMode ? 1 : currentEpisode?.episodeNumber || 1;
    const epTitle = isMovieMode ? anime.title : currentEpisode?.title || `Episode ${epNum}`;

    saveWatchProgress({
      animeId: anime.id,
      animeTitle: anime.title,
      animePoster: anime.poster,
      animeCategory: anime.category,
      episodeNumber: epNum,
      episodeTitle: epTitle,
      currentTime,
      duration,
    });

    if (account) {
      api
        .saveWatchHistory({
          animeId: anime.id,
          animeTitle: anime.title,
          animePoster: anime.poster,
          animeCategory: anime.category,
          episodeNumber: epNum,
          episodeTitle: epTitle,
          currentTime,
          duration,
        })
        .catch(() => {});
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="aspect-video w-full rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (error || !anime) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <EmptyState
          title="Stream Unavailable"
          description={error || 'This title could not be found.'}
          actionLabel="Back to Home"
          actionTo="/"
        />
      </main>
    );
  }

  const activeAccessType = isMovieMode
    ? anime.accessType
    : currentEpisode?.accessType || 'free';

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <Link to="/" className="hover:text-white">
          Home
        </Link>
        <span>/</span>
        <Link
          to={
            anime.category === 'Donghua'
              ? '/donghua'
              : anime.category === 'Movie'
                ? '/movies'
                : '/anime'
          }
          className="hover:text-white"
        >
          {anime.category}
        </Link>
        <span>/</span>
        <Link to={`/anime/${anime.id}`} className="hover:text-[#B48BFF]">
          {anime.title}
        </Link>
        {!isMovieMode && currentEpisode && (
          <>
            <span>/</span>
            <span className="font-semibold text-white">
              Episode {currentEpisode.episodeNumber}
            </span>
          </>
        )}
      </nav>

      {/* Main Player + Info Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {/* Protected Playback Gate OR Video Player */}
          {verifyingAccess ? (
            <div className="aspect-video w-full rounded-2xl skeleton-shimmer" />
          ) : accessGate ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-[#7B2CFF]/40 bg-gradient-to-br from-[#121828] via-[#0E1422] to-[#1a1033] p-6 text-center shadow-2xl">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300">
                {accessGate.reason === 'LOGIN_REQUIRED' ? (
                  <Lock className="h-8 w-8" />
                ) : (
                  <Crown className="h-8 w-8" />
                )}
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">
                {isMovieMode ? 'Premium Movie' : 'Premium Episode'}
              </h2>
              <p className="mt-2 max-w-md text-sm text-slate-300">{accessGate.message}</p>

              {accessGate.reason === 'LOGIN_REQUIRED' ? (
                <Link
                  to="/login"
                  state={{ from: window.location.pathname }}
                  className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-7 py-3 text-sm font-bold text-white shadow-glow hover:brightness-110"
                >
                  Login to Watch
                </Link>
              ) : (
                <Link
                  to="/user#subscription"
                  className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 to-[#7B2CFF] px-7 py-3 text-sm font-bold text-white shadow-glow hover:brightness-110"
                >
                  <Crown className="h-4 w-4" />
                  Subscribe Now
                </Link>
              )}
            </div>
          ) : (
            <VideoPlayer
              provider={playback.videoProvider}
              videoUrl={playback.videoUrl}
              videoId={playback.videoId}
              embedUrl={playback.embedUrl}
              embedError={playback.embedError}
              sources={playback.sources}
              poster={currentEpisode?.thumbnail || anime.banner || anime.poster}
              title={
                isMovieMode
                  ? anime.title
                  : currentEpisode
                    ? `${anime.title} - Episode ${currentEpisode.episodeNumber}`
                    : anime.title
              }
              initialTime={initialSeekTime}
              onProgress={handleProgress}
              onEnded={() => {
                if (!isMovieMode && nextEpisode) {
                  navigate(`/watch/${anime.id}/${nextEpisode.episodeNumber}`);
                }
              }}
            />
          )}

          {/* Episode Info + Prev/Next Bar */}
          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#101626] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[#7B2CFF] px-2.5 py-0.5 text-xs font-bold text-white">
                  {isMovieMode ? 'MOVIE' : `EP ${currentEpisode?.episodeNumber ?? 1}`}
                </span>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-blue-300">
                  {anime.subDub}
                </span>
                {activeAccessType === 'premium' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300">
                    <Crown className="h-3 w-3" />
                    PREMIUM
                  </span>
                ) : (
                  <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                    FREE
                  </span>
                )}
              </div>
              <h1 className="mt-1.5 truncate font-display text-lg font-extrabold text-white sm:text-xl">
                {isMovieMode
                  ? anime.title
                  : `${anime.title} — ${currentEpisode?.title || 'No Episode Available'}`}
              </h1>
            </div>

            {!isMovieMode && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!prevEpisode}
                  onClick={() =>
                    prevEpisode && navigate(`/watch/${anime.id}/${prevEpisode.episodeNumber}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161F36] px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#7B2CFF] hover:bg-[#7B2CFF]/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </button>

                <button
                  type="button"
                  disabled={!nextEpisode}
                  onClick={() =>
                    nextEpisode && navigate(`/watch/${anime.id}/${nextEpisode.episodeNumber}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-glow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Episode List Below the Player */}
          {!isMovieMode && (
            <section className="rounded-2xl border border-white/10 bg-[#101626] p-5">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <ListVideo className="h-5 w-5 text-[#B48BFF]" />
                  <h2 className="font-display text-lg font-extrabold text-white">
                    Episode List ({episodes.length})
                  </h2>
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={epSearch}
                    onChange={(e) => setEpSearch(e.target.value)}
                    placeholder="Find episode..."
                    className="w-full rounded-xl border border-white/10 bg-[#0B0F19] py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-[#7B2CFF]"
                  />
                </div>
              </div>

              {filteredEpisodes.length > 0 ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                  {filteredEpisodes.map((ep) => {
                    const isActive = currentEpisode?.id === ep.id;
                    const isPrem = ep.accessType === 'premium';
                    return (
                      <Link
                        key={ep.id}
                        to={`/watch/${anime.id}/${ep.episodeNumber}`}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border p-3 transition ${
                          isActive
                            ? 'border-[#7B2CFF] bg-[#7B2CFF]/20 shadow-glow'
                            : 'border-white/5 bg-[#0B0F19]/80 hover:border-[#2563EB]/60 hover:bg-[#141D33]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                              isActive ? 'bg-[#7B2CFF] text-white' : 'bg-white/10 text-slate-200'
                            }`}
                          >
                            {ep.episodeNumber}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-white">{ep.title}</p>
                              {isPrem && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                            </div>
                            <p className="text-[11px] text-slate-400">
                              {ep.duration || '24:00'} • {isPrem ? 'Premium' : 'Free'}
                            </p>
                          </div>
                        </div>
                        {isActive && (
                          <Play className="h-3.5 w-3.5 shrink-0 fill-[#B48BFF] text-[#B48BFF]" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="No episodes available."
                  description="Episodes added by the Admin will appear here."
                />
              )}
            </section>
          )}
        </div>

        {/* Right Sidebar: Anime / Movie Info Panel */}
        <aside className="lg:col-span-4 xl:col-span-3">
          <div className="sticky top-20 rounded-2xl border border-white/10 bg-[#101626] p-5">
            <div className="flex gap-4 lg:flex-col">
              <img
                src={anime.poster || '/posters/placeholder.svg'}
                alt={anime.title}
                onError={(e) => {
                  e.currentTarget.src = '/posters/placeholder.svg';
                }}
                className="h-32 w-24 shrink-0 rounded-xl object-cover bg-slate-800 lg:h-64 lg:w-full"
              />
              <div>
                <h2 className="font-display text-lg font-extrabold text-white">{anime.title}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="rounded bg-[#2563EB] px-2 py-0.5 text-white">
                    {anime.category}
                  </span>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-slate-200">
                    {anime.status}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    {anime.rating}
                  </span>
                </div>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-300">{anime.synopsis}</p>

            <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Release Year</span>
                <span className="font-semibold text-white">{anime.releaseYear}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">
                  {isMovieMode ? 'Duration' : 'Total Episodes'}
                </span>
                <span className="font-semibold text-white">
                  {isMovieMode ? anime.duration : anime.totalEpisodes}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Languages</span>
                <span className="text-right font-semibold text-blue-300">
                  {(anime.languages || []).join(', ')}
                </span>
              </div>
            </div>

            <Link
              to={`/anime/${anime.id}`}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white transition hover:border-[#7B2CFF] hover:bg-[#7B2CFF]/20"
            >
              <Info className="h-4 w-4" />
              View Full Details
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
}

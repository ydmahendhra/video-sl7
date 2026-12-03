import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Film,
  ListVideo,
  Lock,
  Sparkles,
  Tv,
} from 'lucide-react';
import VideoPlayer from '../components/VideoPlayer';
import DonghuaCard from '../components/DonghuaCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';

export default function WatchPage({ isMovieMode = false }) {
  const { donghuaId, episodeNumber, movieId } = useParams();
  const navigate = useNavigate();
  const { account, refreshAuth } = useAuth();

  const [item, setItem] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [related, setRelated] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError] = useState('');

  const [playablePayload, setPlayablePayload] = useState(null);
  const [verifyingAccess, setVerifyingAccess] = useState(false);
  const [accessGate, setAccessGate] = useState(null);
  const [activatingPremium, setActivatingPremium] = useState(false);
  const [savedInWatchlist, setSavedInWatchlist] = useState(false);

  const lastSavedRef = useRef(0);

  const currentEpNum = isMovieMode ? 1 : Number(episodeNumber) || episodes[0]?.episodeNumber || 1;
  const activeEpisodeMeta = useMemo(() => {
    if (isMovieMode) return null;
    return episodes.find((ep) => ep.episodeNumber === currentEpNum) || episodes[0] || null;
  }, [isMovieMode, episodes, currentEpNum]);

  useEffect(() => {
    let ignore = false;
    async function loadContentMeta() {
      setLoadingMeta(true);
      setMetaError('');
      setPlayablePayload(null);
      setAccessGate(null);
      try {
        if (isMovieMode) {
          const [movieRes, allMovies] = await Promise.all([
            api.getMovieById(movieId),
            api.getMoviesList().catch(() => []),
          ]);
          if (ignore) return;
          setItem(movieRes);
          setEpisodes([]);
          setRelated(
            (Array.isArray(allMovies) ? allMovies : [])
              .filter((entry) => entry.slug !== movieRes.slug)
              .slice(0, 6)
          );
        } else {
          const [donghuaRes, allDonghua] = await Promise.all([
            api.getDonghuaById(donghuaId),
            api.getDonghuaList().catch(() => []),
          ]);
          if (ignore) return;
          setItem(donghuaRes);
          setEpisodes(Array.isArray(donghuaRes.episodes) ? donghuaRes.episodes : []);
          setRelated(
            (Array.isArray(allDonghua) ? allDonghua : [])
              .filter((entry) => entry.slug !== donghuaRes.slug)
              .slice(0, 6)
          );
        }
      } catch (err) {
        if (!ignore) setMetaError(err.message || 'Title not found');
      } finally {
        if (!ignore) setLoadingMeta(false);
      }
    }
    loadContentMeta();
    return () => {
      ignore = true;
    };
  }, [donghuaId, movieId, isMovieMode]);

  useEffect(() => {
    if (account && item) {
      setSavedInWatchlist(Boolean(account.watchlist?.includes(item.slug)));
    } else {
      setSavedInWatchlist(false);
    }
  }, [account, item]);

  const verifyPlaybackAccess = useCallback(async () => {
    if (!item) return;

    if (isMovieMode) {
      setVerifyingAccess(true);
      setAccessGate(null);
      setPlayablePayload(null);
      try {
        const res = await api.watchMovie(movieId);
        if (res.ok) {
          setPlayablePayload(res.data);
        } else {
          setAccessGate({
            status: res.status,
            error: res.data?.error || 'Unable to verify access for this movie.',
            requiresAuth: Boolean(res.data?.requiresAuth),
            requiresPremium: Boolean(res.data?.requiresPremium),
          });
        }
      } catch {
        setAccessGate({
          status: 500,
          error: 'Could not reach streaming server. Please retry.',
        });
      } finally {
        setVerifyingAccess(false);
      }
      return;
    }

    if (!activeEpisodeMeta?.id) {
      setPlayablePayload(null);
      return;
    }

    setVerifyingAccess(true);
    setAccessGate(null);
    setPlayablePayload(null);
    try {
      const res = await api.watchEpisode(activeEpisodeMeta.id);
      if (res.ok) {
        setPlayablePayload(res.data);
      } else {
        setAccessGate({
          status: res.status,
          error: res.data?.error || 'Access restricted.',
          requiresAuth: Boolean(res.data?.requiresAuth),
          requiresPremium: Boolean(res.data?.requiresPremium),
        });
      }
    } catch {
      setAccessGate({
        status: 500,
        error: 'Could not reach streaming server. Please retry.',
      });
    } finally {
      setVerifyingAccess(false);
    }
  }, [item, isMovieMode, movieId, activeEpisodeMeta?.id]);

  useEffect(() => {
    verifyPlaybackAccess();
  }, [verifyPlaybackAccess, account?.id, account?.premiumStatus]);

  // Save initial watch history entry when playback is unlocked (also works for embeds)
  useEffect(() => {
    if (!account || !item || !playablePayload || playablePayload.playbackError) return;
    const ep = playablePayload.episode;
    api
      .saveWatchHistory({
        contentId: item.slug,
        contentTitle: item.title,
        contentPoster: item.poster,
        contentType: isMovieMode ? 'movie' : 'donghua',
        episodeNumber: isMovieMode ? 1 : ep?.episodeNumber || currentEpNum,
        episodeTitle: isMovieMode ? 'Full Donghua Movie' : ep?.title || `Episode ${currentEpNum}`,
        currentTime: 0,
        duration: 0,
      })
      .catch(() => {});
  }, [account, item, playablePayload, isMovieMode, currentEpNum]);

  function handleProgressUpdate(currentTime, duration) {
    if (!account || !item) return;
    const now = Date.now();
    if (now - lastSavedRef.current < 8000) return;
    lastSavedRef.current = now;

    api
      .saveWatchHistory({
        contentId: item.slug,
        contentTitle: item.title,
        contentPoster: item.poster,
        contentType: isMovieMode ? 'movie' : 'donghua',
        episodeNumber: isMovieMode ? 1 : currentEpNum,
        episodeTitle: isMovieMode
          ? 'Full Donghua Movie'
          : activeEpisodeMeta?.title || `Episode ${currentEpNum}`,
        currentTime,
        duration,
      })
      .catch(() => {});
  }

  async function handleQuickActivatePremium() {
    setActivatingPremium(true);
    try {
      await api.activateSubscription({ days: 30, planName: 'Monthly Donghua Tamil VIP' });
      await refreshAuth();
      await verifyPlaybackAccess();
    } finally {
      setActivatingPremium(false);
    }
  }

  async function handleToggleWatchlist() {
    if (!item || !account || account.role === 'admin') return;
    try {
      const res = await api.toggleWatchlist(item.slug);
      setSavedInWatchlist(res.saved);
      await refreshAuth();
    } catch {
      // Ignore
    }
  }

  if (loadingMeta) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="aspect-video w-full rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (metaError || !item) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-rose-500/30 bg-[#0E1016] p-8">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-4 font-display text-2xl font-bold text-white">Content Not Found</h1>
          <p className="mt-2 text-sm text-slate-400">
            {metaError || 'The requested Donghua or Donghua Movie could not be found.'}
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-6 py-2.5 text-xs font-bold text-[#050507]"
          >
            Go Back Home
          </Link>
        </div>
      </main>
    );
  }

  const currentIdx = episodes.findIndex((e) => e.episodeNumber === activeEpisodeMeta?.episodeNumber);
  const prevEp = currentIdx > 0 ? episodes[currentIdx - 1] : null;
  const nextEp =
    currentIdx >= 0 && currentIdx < episodes.length - 1 ? episodes[currentIdx + 1] : null;

  const activePlaybackDoc = isMovieMode ? playablePayload : playablePayload?.episode;
  const detailPath = isMovieMode ? `/movie/${item.id}` : `/donghua/${item.id}`;

  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <Link to="/" className="hover:text-white">
          Home
        </Link>
        <span>/</span>
        <Link to={isMovieMode ? '/movies' : '/donghua'} className="hover:text-white">
          {isMovieMode ? 'Donghua Movies' : 'Donghua'}
        </Link>
        <span>/</span>
        <Link to={detailPath} className="hover:text-[#F5B942]">
          {item.title}
        </Link>
        {!isMovieMode && activeEpisodeMeta && (
          <>
            <span>/</span>
            <span className="font-semibold text-[#38BDF8]">
              Episode {activeEpisodeMeta.episodeNumber}
            </span>
          </>
        )}
      </nav>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Player + Episode Details */}
        <div className="lg:col-span-8">
          {verifyingAccess ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0E1016]">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#F5B942] border-t-transparent" />
              <p className="mt-3 text-xs font-semibold text-slate-300">
                Verifying playback access...
              </p>
            </div>
          ) : accessGate ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-[#F5B942]/40 bg-[#0E1016] p-6 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5B942]/15 text-[#F5B942]">
                {accessGate.requiresAuth ? (
                  <Lock className="h-7 w-7" />
                ) : (
                  <Crown className="h-7 w-7" />
                )}
              </div>
              <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
                {accessGate.requiresAuth ? 'Login Required' : 'Premium Membership Required'}
              </h2>
              <p className="mt-2 max-w-md text-sm text-slate-300">{accessGate.error}</p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {accessGate.requiresAuth ? (
                  <Link
                    to="/login"
                    state={{
                      from: isMovieMode
                        ? `/watch/movie/${item.id}`
                        : `/watch/${item.id}/${currentEpNum}`,
                    }}
                    className="rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-6 py-2.5 text-xs font-extrabold text-[#050507] shadow-goldGlow"
                  >
                    Sign In to Watch
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={activatingPremium}
                    onClick={handleQuickActivatePremium}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-6 py-2.5 text-xs font-extrabold text-[#050507] shadow-goldGlow"
                  >
                    <Sparkles className="h-4 w-4" />
                    {activatingPremium ? 'Activating...' : 'Activate Premium (30 Days)'}
                  </button>
                )}
                <Link
                  to={detailPath}
                  className="rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Back to Details
                </Link>
              </div>
            </div>
          ) : activePlaybackDoc ? (
            <VideoPlayer
              provider={activePlaybackDoc.videoProvider}
              videoUrl={activePlaybackDoc.videoUrl}
              videoId={activePlaybackDoc.videoId}
              embedUrl={activePlaybackDoc.embedUrl}
              playbackError={activePlaybackDoc.playbackError}
              sources={activePlaybackDoc.sources}
              poster={item.banner || item.poster}
              title={
                isMovieMode
                  ? `${item.title} — Donghua Movie`
                  : `${item.title} — EP ${activeEpisodeMeta?.episodeNumber}`
              }
              onProgressUpdate={handleProgressUpdate}
              onRetry={verifyPlaybackAccess}
            />
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-6 text-center">
              <Tv className="h-10 w-10 text-slate-500" />
              <p className="mt-3 font-display text-base font-bold text-white">
                No Episodes Added Yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Add a Rumble or YouTube episode in the Admin Panel to start streaming.
              </p>
            </div>
          )}

          {/* Controls & Episode Metadata Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#F5B942]/15 px-2.5 py-0.5 text-xs font-bold text-[#F5B942]">
                  {isMovieMode ? 'MOVIE' : `EPISODE ${activeEpisodeMeta?.episodeNumber || 1}`}
                </span>
                {(isMovieMode ? item.accessType : activeEpisodeMeta?.accessType) === 'premium' ? (
                  <span className="inline-flex items-center gap-1 rounded bg-[#F5B942] px-2 py-0.5 text-[10px] font-extrabold text-[#050507]">
                    <Crown className="h-2.5 w-2.5" />
                    PREMIUM
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    FREE
                  </span>
                )}
                {activePlaybackDoc?.videoProvider && (
                  <span className="rounded border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#38BDF8]">
                    {activePlaybackDoc.videoProvider} Player
                  </span>
                )}
              </div>
              <h1 className="mt-2 font-display text-lg font-bold text-white sm:text-xl">
                {item.title}{' '}
                {!isMovieMode && activeEpisodeMeta ? `— ${activeEpisodeMeta.title}` : ''}
              </h1>
            </div>

            {!isMovieMode && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!prevEp}
                  onClick={() => prevEp && navigate(`/watch/${item.id}/${prevEp.episodeNumber}`)}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[#F5B942] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!nextEp}
                  onClick={() => nextEp && navigate(`/watch/${item.id}/${nextEp.episodeNumber}`)}
                  className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-3.5 py-2 text-xs font-extrabold text-[#050507] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Donghua Info + Episode Selector */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Info Card */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-5">
            <div className="flex gap-4">
              <img
                src={item.poster || '/posters/placeholder.svg'}
                alt={item.title}
                onError={(e) => {
                  e.currentTarget.src = '/posters/placeholder.svg';
                }}
                className="h-28 w-20 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#F5B942]">
                  {isMovieMode ? (
                    <>
                      <Film className="h-3 w-3" /> Donghua Movie
                    </>
                  ) : (
                    <>
                      <Tv className="h-3 w-3" /> Donghua Series
                    </>
                  )}
                </span>
                <h2 className="mt-1 line-clamp-2 font-display text-base font-bold text-white">
                  {item.title}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {item.releaseYear} • {item.subDub || 'SUB • DUB'}
                </p>
                {account && account.role === 'user' && (
                  <button
                    type="button"
                    onClick={handleToggleWatchlist}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#050507] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8]"
                  >
                    {savedInWatchlist ? (
                      <>
                        <BookmarkCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
                        Saved
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        Watchlist
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <p className="mt-4 line-clamp-4 text-xs leading-relaxed text-slate-400">
              {item.description || item.synopsis || 'No description provided.'}
            </p>
          </div>

          {/* Episode List (Series Only) */}
          {!isMovieMode && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
                  <ListVideo className="h-4 w-4 text-[#38BDF8]" />
                  Episodes ({episodes.length})
                </h3>
                <Link to={detailPath} className="text-xs font-semibold text-[#F5B942] hover:underline">
                  All Details
                </Link>
              </div>

              {episodes.length === 0 ? (
                <p className="text-xs text-slate-400">No episodes published yet.</p>
              ) : (
                <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
                  {episodes.map((ep) => {
                    const isActive = ep.episodeNumber === activeEpisodeMeta?.episodeNumber;
                    return (
                      <Link
                        key={ep.id}
                        to={`/watch/${item.id}/${ep.episodeNumber}`}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
                          isActive
                            ? 'border-[#F5B942] bg-[#F5B942]/15 text-white'
                            : 'border-white/[0.06] bg-[#050507] text-slate-300 hover:border-white/20 hover:text-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <span className="font-bold text-[#F5B942]">EP {ep.episodeNumber}</span>
                          <span className="mx-1.5 text-slate-600">•</span>
                          <span className="truncate">{ep.title}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[10px] uppercase text-slate-500">
                            {ep.videoProvider || 'youtube'}
                          </span>
                          {ep.accessType === 'premium' && (
                            <Crown className="h-3.5 w-3.5 text-[#F5B942]" />
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Related Section */}
      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-5 font-display text-xl font-bold text-white sm:text-2xl">
            {isMovieMode ? 'More Donghua Movies' : 'More Donghua to Watch'}
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {related.map((entry) => (
              <DonghuaCard key={entry.id} item={entry} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

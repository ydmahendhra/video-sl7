import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Film,
  Heart,
  ListVideo,
  Lock,
  Tv,
  Unlock,
} from 'lucide-react';
import VideoPlayer from '../components/VideoPlayer';
import DonghuaCard from '../components/DonghuaCard';
import CommentsSection from '../components/CommentsSection';
import { AdsterraUnit, ResponsiveAdBanner } from '../components/AdsterraSlot';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import { playbackSyncInterval, playbackSyncAction, storePlaybackProgress, readPlaybackProgress } from '../utils/playbackLoad';

export default function WatchPage({ isMovieMode = false }) {
  const { donghuaId, episodeNumber, movieId, partNumber } = useParams();
  const navigate = useNavigate();
  const { account, setAccount, refreshAuth, adEligibility } = useAuth();

  const [item, setItem] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [related, setRelated] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError] = useState('');

  const [playablePayload, setPlayablePayload] = useState(null);
  const [verifyingAccess, setVerifyingAccess] = useState(false);
  const [accessGate, setAccessGate] = useState(null);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [savedInWatchlist, setSavedInWatchlist] = useState(false);
  const accessRequestRef = useRef(0);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);

  const lastSavedRef = useRef(0);
  const lastLocalSavedRef = useRef(0);
  const historyStartedRef = useRef('');
  const historyCompletedRef = useRef(false);
  const trackCompletedRef = useRef(false);
  const lastTrackPingRef = useRef(0);
  const trackStartedRef = useRef('');
  const playbackSessionIdRef = useRef('');

  const getGuestId = useCallback(() => {
    try {
      let gid = localStorage.getItem('dt_guest_id');
      if (!gid) {
        gid = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem('dt_guest_id', gid);
      }
      return gid;
    } catch {
      return '';
    }
  }, []);

  useEffect(() => {
    playbackSessionIdRef.current = `ps_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    trackStartedRef.current = '';
    lastTrackPingRef.current = 0;
    lastSavedRef.current = 0;
    lastLocalSavedRef.current = 0;
    historyStartedRef.current = '';
    trackCompletedRef.current = false;
    historyCompletedRef.current = false;
  }, [isMovieMode, donghuaId, movieId, episodeNumber, partNumber, account?.id]);

  const movieParts = useMemo(
    () => (isMovieMode && Array.isArray(item?.parts) ? item.parts : []),
    [isMovieMode, item?.parts]
  );
  const currentEpNum = isMovieMode
    ? Number(partNumber) || movieParts[0]?.partNumber || 1
    : Number(episodeNumber) || episodes[0]?.episodeNumber || 1;
  const activeMoviePart = useMemo(() => {
    if (!isMovieMode) return null;
    if (partNumber !== undefined) {
      return movieParts.find((p) => p.partNumber === Number(partNumber)) || null;
    }
    return movieParts[0] || null;
  }, [isMovieMode, movieParts, partNumber]);
  const activeEpisodeMeta = useMemo(() => {
    if (isMovieMode) return null;
    if (episodeNumber !== undefined) {
      return episodes.find((ep) => ep.episodeNumber === Number(episodeNumber)) || null;
    }
    return episodes[0] || null;
  }, [isMovieMode, episodes, episodeNumber]);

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
          const partsList = Array.isArray(movieRes.parts) ? movieRes.parts : [];
          if (partNumber !== undefined && !partsList.some((p) => p.partNumber === Number(partNumber))) {
            setMetaError('This movie part is no longer available or has been removed.');
          }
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
          const epList = Array.isArray(donghuaRes.episodes) ? donghuaRes.episodes : [];
          if (
            episodeNumber !== undefined &&
            !epList.some((ep) => ep.episodeNumber === Number(episodeNumber))
          ) {
            setMetaError('This episode is no longer available or has been removed.');
          }
          setItem(donghuaRes);
          setEpisodes(epList);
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
    if (!item?.slug) return;
    const requestId = ++accessRequestRef.current;
    const isCurrent = () => accessRequestRef.current === requestId;

    if (isMovieMode) {
      setVerifyingAccess(true);
      setAccessGate(null);
      setUnlockError('');
      setPlayablePayload(null);
      try {
        const res = await api.watchMovie(movieId, currentEpNum);
        if (!isCurrent()) return;
        if (res.ok) {
          setPlayablePayload(res.data);
        } else {
          setAccessGate({
            status: res.status,
            error: res.data?.error || 'Unable to verify access for this movie.',
            requiresAuth: Boolean(res.data?.requiresAuth),
            requiresCoins: Boolean(res.data?.requiresCoins),
            coinType: res.data?.coinType === 'silver' ? 'silver' : 'gold',
            requiredCoins: Number(res.data?.requiredCoins || res.data?.coinPrice || 0),
            silverBalance: Number(res.data?.silverBalance ?? 0),
            goldBalance: Number(res.data?.goldBalance ?? res.data?.coinBalance ?? 0),
            coinBalance: Number(res.data?.coinBalance || 0),
            canAfford: Boolean(res.data?.canAfford),
          });
        }
      } catch {
        if (!isCurrent()) return;
        setAccessGate({
          status: 500,
          error: 'Could not reach streaming server. Please retry.',
        });
      } finally {
        if (isCurrent()) setVerifyingAccess(false);
      }
      return;
    }

    if (!activeEpisodeMeta?.id) {
      setPlayablePayload(null);
      return;
    }

    setVerifyingAccess(true);
    setAccessGate(null);
    setUnlockError('');
    setPlayablePayload(null);
    try {
      const res = await api.watchEpisode(activeEpisodeMeta.id);
      if (!isCurrent()) return;
      if (res.ok) {
        setPlayablePayload(res.data);
      } else {
        setAccessGate({
          status: res.status,
          error: res.data?.error || 'Access restricted.',
          requiresAuth: Boolean(res.data?.requiresAuth),
          requiresCoins: Boolean(res.data?.requiresCoins),
          coinType: res.data?.coinType === 'silver' ? 'silver' : 'gold',
          requiredCoins: Number(res.data?.requiredCoins || res.data?.coinPrice || 0),
          silverBalance: Number(res.data?.silverBalance ?? 0),
          goldBalance: Number(res.data?.goldBalance ?? res.data?.coinBalance ?? 0),
          coinBalance: Number(res.data?.coinBalance || 0),
          canAfford: Boolean(res.data?.canAfford),
        });
      }
    } catch {
      if (!isCurrent()) return;
      setAccessGate({
        status: 500,
        error: 'Could not reach streaming server. Please retry.',
      });
    } finally {
      if (isCurrent()) setVerifyingAccess(false);
    }
  }, [item?.slug, isMovieMode, movieId, currentEpNum, activeEpisodeMeta?.id]);

  useEffect(() => {
    verifyPlaybackAccess();
    return () => { accessRequestRef.current += 1; };
  }, [verifyPlaybackAccess, account?.id, account?.role]);

  const playbackProvider = isMovieMode ? playablePayload?.videoProvider : playablePayload?.episode?.videoProvider;
  const syncIntervalMs = useMemo(() => playbackSyncInterval(playbackProvider), [playbackProvider, item?.slug, currentEpNum]);
  const historyIntervalMs = useMemo(() => playbackSyncInterval('rumble'), [item?.slug, currentEpNum]);

  useEffect(() => {
    if (!account?.id || account?.isAdmin || !item?.slug || !playablePayload || playablePayload.playbackError || playablePayload.episode?.playbackError) return;
    const key = account.id + ':' + playbackSessionIdRef.current;
    if (historyStartedRef.current === key) return;
    historyStartedRef.current = key;
    lastSavedRef.current = Date.now();
    const ep = playablePayload.episode;
    const localProgress = readPlaybackProgress(account.id, isMovieMode ? 'movie' : 'donghua', item.slug, currentEpNum);
    api
      .saveWatchHistory({
        contentId: item.slug,
        contentTitle: item.title,
        contentPoster: item.poster,
        contentType: isMovieMode ? 'movie' : 'donghua',
        episodeNumber: isMovieMode ? currentEpNum : ep?.episodeNumber || currentEpNum,
        episodeTitle: isMovieMode ? activeMoviePart?.title || `Part ${currentEpNum}` : ep?.title || `Episode ${currentEpNum}`,
        currentTime: localProgress?.currentTime || 0,
        duration: localProgress?.duration || 0,
      })
      .catch(() => {});
  }, [account?.id, account?.isAdmin, item?.slug, item?.title, item?.poster, playablePayload, isMovieMode, currentEpNum, activeMoviePart?.title]);

  useEffect(() => {
    if (!item?.slug) return;
    setLikesCount(Number(item.likesCount) || 0);
    if (!account?.id) {
      setLiked(false);
      return;
    }
    api
      .getLikeStatus(isMovieMode ? 'movie' : 'donghua', item.slug)
      .then((res) => {
        setLiked(Boolean(res?.liked));
        if (typeof res?.likesCount === 'number') setLikesCount(res.likesCount);
      })
      .catch(() => {});
  }, [account?.id, item?.slug, item?.likesCount, isMovieMode]);

  useEffect(() => {
    if (!item?.slug || !playablePayload || playablePayload.playbackError || playablePayload.episode?.playbackError) return;
    const sessionId = playbackSessionIdRef.current;
    if (!sessionId || trackStartedRef.current === sessionId) return;
    trackStartedRef.current = sessionId;
    lastTrackPingRef.current = Date.now();

    api
      .trackWatchSession({
        playbackSessionId: sessionId,
        guestId: getGuestId(),
        eventType: 'start',
        contentType: isMovieMode ? 'movie' : 'donghua',
        contentId: item.id || item.slug,
        episodeId: isMovieMode ? '' : activeEpisodeMeta?.id || '',
        episodeNumber: isMovieMode ? 1 : currentEpNum,
        currentTime: 0,
        duration: 0,
        deltaSeconds: 0,
      })
      .catch(() => {});
  }, [
    item?.id,
    item?.slug,
    playablePayload,
    isMovieMode,
    activeEpisodeMeta?.id,
    currentEpNum,
    getGuestId,
  ]);

  const handleProgressUpdate = useCallback(
    (currentTime, duration) => {
      const now = Date.now();
      const pct = duration > 0 ? Math.round((currentTime / duration) * 100) : 0;
      // Browser-local progress is cheap and available even when noncritical
      // analytics are delayed. Avoid repeated local writes on rapid callbacks.
      if (item?.slug && now - lastLocalSavedRef.current >= 5000) {
        lastLocalSavedRef.current = now;
        storePlaybackProgress({ accountId: account?.id, type: isMovieMode ? 'movie' : 'donghua',
          contentId: item.slug, episodeNumber: currentEpNum, currentTime, duration, updatedAt: now });
      }

      // Rumble: 120–180s; less-used providers: 240–360s.
      // Send completion once, not every 15s after the 80% threshold.
      const trackAction = playbackSyncAction({
        now, lastAt: lastTrackPingRef.current, intervalMs: syncIntervalMs,
        progressPercent: pct, completionSent: trackCompletedRef.current,
      });
      if (item?.slug && playbackSessionIdRef.current && trackStartedRef.current && trackAction) {
        const elapsedMs = now - lastTrackPingRef.current;
        const sessionId = playbackSessionIdRef.current;
        lastTrackPingRef.current = now;
        if (trackAction === 'complete') trackCompletedRef.current = true;
        api.trackWatchSession({
          playbackSessionId: sessionId,
          guestId: getGuestId(),
          eventType: trackAction,
          contentType: isMovieMode ? 'movie' : 'donghua',
          contentId: item.id || item.slug,
          episodeId: isMovieMode ? '' : activeEpisodeMeta?.id || '',
          episodeNumber: isMovieMode ? 1 : currentEpNum,
          currentTime, duration,
          deltaSeconds: Math.min(360, Math.round(elapsedMs / 1000)),
        }).catch(() => {
          if (trackAction === 'complete' && sessionId === playbackSessionIdRef.current) trackCompletedRef.current = false;
        });
      }

      if (!account?.id || account?.isAdmin || !item?.slug || !lastSavedRef.current) return;
      const historyAction = playbackSyncAction({
        now, lastAt: lastSavedRef.current, intervalMs: historyIntervalMs,
        progressPercent: pct, completionSent: historyCompletedRef.current,
      });
      if (!historyAction) return;
      lastSavedRef.current = now;
      if (historyAction === 'complete') historyCompletedRef.current = true;

      api
        .saveWatchHistory({
          contentId: item.slug,
          contentTitle: item.title,
          contentPoster: item.poster,
          contentType: isMovieMode ? 'movie' : 'donghua',
          episodeNumber: currentEpNum,
          episodeTitle: isMovieMode
            ? activeMoviePart?.title || `Part ${currentEpNum}`
            : activeEpisodeMeta?.title || `Episode ${currentEpNum}`,
          currentTime,
          duration,
        })
        .catch(() => {
          if (historyAction === 'complete') historyCompletedRef.current = false;
        });
    },
    [account?.id, account?.isAdmin, item?.slug, item?.id, item?.title, item?.poster, isMovieMode, currentEpNum, activeEpisodeMeta?.id, activeEpisodeMeta?.title, activeMoviePart?.title, getGuestId, syncIntervalMs, historyIntervalMs]
  );

  async function handleUnlockWithCoins() {
    const targetType = isMovieMode ? 'movie' : 'episode';
    const targetId = isMovieMode
      ? activeMoviePart?.id || activeMoviePart?._id || item?._id || movieId
      : activeEpisodeMeta?.id;
    if (!targetId) return;

    setUnlocking(true);
    setUnlockError('');
    try {
      const res = await api.unlockPremiumContent({ targetType, targetId });
      if (res?.silverBalance !== undefined || res?.goldBalance !== undefined || res?.coinBalance !== undefined) {
        setAccount((prev) =>
          prev
            ? {
                ...prev,
                silverBalance: res.silverBalance ?? prev.silverBalance,
                goldBalance: res.goldBalance ?? res.coinBalance ?? prev.goldBalance,
                coinBalance: res.goldBalance ?? res.coinBalance ?? prev.coinBalance,
                totalSilverSpent: res.totalSilverSpent ?? prev.totalSilverSpent,
                totalGoldSpent: res.totalGoldSpent ?? prev.totalGoldSpent,
              }
            : prev
        );
      }
      await verifyPlaybackAccess();
    } catch (err) {
      setUnlockError(err.message || 'Unable to unlock this episode.');
      if (err?.data?.insufficientBalance) {
        setAccessGate((prev) =>
          prev
            ? {
                ...prev,
                coinBalance: err.data.coinBalance ?? prev.coinBalance,
                canAfford: false,
              }
            : prev
        );
      }
    } finally {
      setUnlocking(false);
    }
  }

  async function handleToggleLike() {
    if (!item?.slug) return;
    if (!account?.id) {
      navigate('/login');
      return;
    }
    try {
      const res = await api.toggleLike(isMovieMode ? 'movie' : 'donghua', item.slug);
      setLiked(Boolean(res?.liked));
      if (typeof res?.likesCount === 'number') setLikesCount(res.likesCount);
    } catch {
      // Ignore
    }
  }

  async function handleToggleWatchlist() {
    if (!item || !account || account.role === 'admin') return;
    try {
      const res = await api.toggleWatchlist(item.slug);
      setSavedInWatchlist(res.saved);
      if (Array.isArray(res.watchlist)) {
        setAccount((prev) => (prev ? { ...prev, watchlist: res.watchlist } : prev));
      }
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

  const requestedEpMissing =
    !isMovieMode &&
    Boolean(item) &&
    Boolean(episodeNumber) &&
    !episodes.some((ep) => ep.episodeNumber === Number(episodeNumber));

  if (metaError || !item || requestedEpMissing) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-8 shadow-cardBlue">
          <AlertCircle className="mx-auto h-10 w-10 text-[#6DA2FF]" />
          <h1 className="mt-4 font-display text-2xl font-bold text-white">
            Content Not Available
          </h1>
          <p className="mt-2 text-sm text-[#8496B8]">
            {requestedEpMissing
              ? 'This episode has been removed or is no longer available.'
              : 'This Donghua or Donghua Movie has been removed or is no longer available.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {requestedEpMissing && item?.id && (
              <Link
                to={`/donghua/${item.id}`}
                className="inline-flex rounded-full border border-[#1558C9]/50 bg-[#1558C9]/15 px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1558C9]"
              >
                View Available Episodes
              </Link>
            )}
            <Link
              to="/"
              className="inline-flex rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1045A1]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const currentIdx = episodes.findIndex((e) => e.episodeNumber === activeEpisodeMeta?.episodeNumber);
  const prevEp = currentIdx > 0 ? episodes[currentIdx - 1] : null;
  const nextEp =
    currentIdx >= 0 && currentIdx < episodes.length - 1 ? episodes[currentIdx + 1] : null;

  const currentPartIdx = movieParts.findIndex((p) => p.partNumber === activeMoviePart?.partNumber);
  const prevPart = currentPartIdx > 0 ? movieParts[currentPartIdx - 1] : null;
  const nextPart =
    currentPartIdx >= 0 && currentPartIdx < movieParts.length - 1
      ? movieParts[currentPartIdx + 1]
      : null;

  const activePlaybackDoc = isMovieMode ? playablePayload : playablePayload?.episode;
  const detailPath = isMovieMode ? `/movie/${item.id}` : `/donghua/${item.id}`;
  const currentWatchPath = isMovieMode
    ? `/watch/movie/${item.id}`
    : `/watch/${item.id}/${currentEpNum}`;
  const commentTargetType = isMovieMode ? 'movie' : 'episode';
  const commentTargetId = isMovieMode ? item.slug : activeEpisodeMeta?.id || '';

  return (
    <main className="watch-page mx-auto max-w-7xl px-3 pb-24 pt-4 sm:px-6 sm:pb-16 lg:px-8">
      <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left: Player + Episode Details + Comments */}
        <div className="min-w-0 w-full lg:col-span-8">
          {verifyingAccess ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-[#1558C9]/35 bg-[#030407] text-white">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D4FF24] border-t-transparent" />
              <p className="mt-3 text-xs font-semibold text-blue-100">
                Verifying playback access...
              </p>
            </div>
          ) : accessGate ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] p-6 text-center shadow-cardBlue">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1558C9]/15 text-[#1558C9]">
                {accessGate.requiresAuth ? (
                  <Lock className="h-7 w-7" />
                ) : (
                  <Coins className="h-7 w-7 text-amber-500" />
                )}
              </div>
              <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
                {accessGate.requiresAuth ? 'Login Required' : 'Premium Episode Locked'}
              </h2>
              <p className="mt-1.5 max-w-md text-xs text-[#94A3C0] sm:text-sm">
                {accessGate.error}
              </p>

              {accessGate.requiredCoins > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 font-extrabold ${
                      accessGate.coinType === 'silver'
                        ? 'border-slate-300/35 bg-slate-200/10 text-slate-100'
                        : 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                    }`}
                  >
                    <Coins className="h-4 w-4" />
                    Required: {accessGate.requiredCoins}{' '}
                    {accessGate.coinType === 'silver' ? 'Silver Coins' : 'Gold Coins'}
                  </span>
                  {account && (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#1C2640] bg-[#111624] px-3.5 py-2 font-bold text-[#CBD5E8]">
                      Your {accessGate.coinType === 'silver' ? 'Silver' : 'Gold'} Balance:{' '}
                      {accessGate.coinType === 'silver'
                        ? account.silverBalance ?? accessGate.silverBalance ?? 0
                        : account.goldBalance ?? account.coinBalance ?? accessGate.goldBalance ?? 0}{' '}
                      Coins
                    </span>
                  )}
                </div>
              )}

              {unlockError && (
                <p className="mt-3 text-xs font-semibold text-rose-400">{unlockError}</p>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {accessGate.requiresAuth ? (
                  <Link
                    to="/login"
                    state={{ from: currentWatchPath }}
                    className="rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1045A1]"
                  >
                    Sign In to Unlock
                  </Link>
                ) : (accessGate.coinType === 'silver'
                    ? account?.silverBalance ?? accessGate.silverBalance ?? 0
                    : account?.goldBalance ?? account?.coinBalance ?? accessGate.goldBalance ?? 0) >=
                  (accessGate.requiredCoins || 0) ? (
                  <button
                    type="button"
                    disabled={unlocking}
                    onClick={handleUnlockWithCoins}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#1045A1] to-[#1558C9] px-6 py-2.5 text-xs font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-60"
                  >
                    <Unlock className="h-4 w-4" />
                    {unlocking
                      ? 'Unlocking...'
                      : `Unlock (${accessGate.requiredCoins} ${
                          accessGate.coinType === 'silver' ? 'Silver' : 'Gold'
                        })`}
                  </button>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <p className="text-xs font-semibold text-rose-400">
                      Insufficient {accessGate.coinType === 'silver' ? 'Silver Coins' : 'Gold Coins'}.
                      {' '}Need{' '}
                      {Math.max(
                        1,
                        (accessGate.requiredCoins || 0) -
                          (accessGate.coinType === 'silver'
                            ? account?.silverBalance ?? accessGate.silverBalance ?? 0
                            : account?.goldBalance ??
                              account?.coinBalance ??
                              accessGate.goldBalance ??
                              0)
                      )}{' '}
                      more {accessGate.coinType === 'silver' ? 'Silver Coins' : 'Gold Coins'}.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {accessGate.coinType === 'silver' ? (
                        <Link
                          to="/wallet"
                          className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-6 py-2.5 text-xs font-extrabold text-[#030407] shadow-sm hover:bg-white"
                        >
                          <Coins className="h-4 w-4 text-[#030407]" />
                          Watch Ad &amp; Earn Silver
                        </Link>
                      ) : (
                        <Link
                          to="/coins"
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1045A1]"
                        >
                          <Coins className="h-4 w-4 text-[#D4FF24]" />
                          Buy Gold Coins
                        </Link>
                      )}
                      <Link
                        to="/wallet"
                        className="rounded-full border border-[#1558C9]/35 bg-[#0B0E17] px-5 py-2.5 text-xs font-semibold text-[#CBD5E8] hover:bg-[#1558C9]/20"
                      >
                        My Wallet
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : activePlaybackDoc ? (
            <VideoPlayer
                key={`${currentWatchPath}:${currentEpNum}:${activeEpisodeMeta?.id || activeMoviePart?.id || ''}`}
                showPreRollAd={Boolean(adEligibility?.canShowPreRoll && adEligibility?.canShowBannerUnits)}
                showPlaybackAd={Boolean(adEligibility?.canShowNativeBelowPlayer && adEligibility?.canShowBannerUnits)}
                episodeId={isMovieMode ? '' : activeEpisodeMeta?.id || ''}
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
            <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-6 text-center shadow-cardBlue">
              <Tv className="h-10 w-10 text-blue-300" />
              <p className="mt-3 font-display text-base font-bold text-white">
                No Episodes Added Yet
              </p>
              <p className="mt-1 text-xs text-[#8496B8]">
                Add a Rumble or YouTube episode in the Admin Panel to start streaming.
              </p>
            </div>
          )}

          {/* Bold Series & Episode Title directly below video player */}
          <h1 className="mt-4 break-words font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl lg:text-[26px]">
            <span>{item.title}</span>
            <span className="mx-2 text-[#64748B]">—</span>
            <span className="text-[#D4FF24]">
              {isMovieMode
                ? `Movie Part ${String(currentEpNum).padStart(2, '0')}`
                : `Episode ${activeEpisodeMeta?.episodeNumber || currentEpNum || 1}`}
            </span>
          </h1>

          {/* Controls & Episode Metadata Bar */}
          <div className="episode-info mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-3.5 shadow-cardBlue sm:p-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#1558C9]/20 px-2.5 py-0.5 text-xs font-bold text-[#6DA2FF]">
                  {isMovieMode
                    ? `PART ${String(currentEpNum).padStart(2, '0')}`
                    : `EPISODE ${activeEpisodeMeta?.episodeNumber || 1}`}
                </span>
                {(isMovieMode ? activeMoviePart?.accessType || item.accessType : activeEpisodeMeta?.accessType) === 'premium' ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded bg-[#030407] px-2 py-0.5 text-[10px] font-extrabold ${
                      (isMovieMode ? activeMoviePart?.coinType || item.coinType : activeEpisodeMeta?.coinType) === 'silver'
                        ? 'text-slate-200'
                        : 'text-amber-300'
                    }`}
                  >
                    <Coins className="h-2.5 w-2.5" />
                    {(isMovieMode
                      ? activeMoviePart?.coinPrice || item.coinPrice
                      : activeEpisodeMeta?.coinPrice) || 10}{' '}
                    {(isMovieMode ? activeMoviePart?.coinType || item.coinType : activeEpisodeMeta?.coinType) === 'silver'
                      ? 'SILVER'
                      : 'GOLD'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    FREE
                  </span>
                )}
                {activePlaybackDoc && (
                  <span className="rounded border border-[#1558C9]/35 bg-[#1558C9]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#1558C9]">
                    HD Stream
                  </span>
                )}
              </div>
              {!isMovieMode && activeEpisodeMeta?.title && (
                <p className="mt-1.5 text-xs font-medium text-[#8496B8]">
                  {activeEpisodeMeta.title}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleLike}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  liked
                    ? 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                    : 'border-[#1C2640] bg-[#030407] text-[#CBD5E8] hover:border-[#1558C9]/60'
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-rose-400 text-rose-400' : ''}`} />
                <span>{likesCount}</span>
              </button>

            {!isMovieMode ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!prevEp}
                  onClick={() => prevEp && navigate(`/watch/${item.id}/${prevEp.episodeNumber}`)}
                  className="inline-flex items-center gap-1 rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] px-3.5 py-2 text-xs font-semibold text-[#CBD5E8] transition hover:border-[#1558C9] hover:text-[#1558C9] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!nextEp}
                  onClick={() => nextEp && navigate(`/watch/${item.id}/${nextEp.episodeNumber}`)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#1558C9] px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-[#1045A1] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : movieParts.length > 0 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!prevPart}
                  onClick={() =>
                    prevPart && navigate(`/watch/movie/${item.id}/${prevPart.partNumber}`)
                  }
                  className="inline-flex items-center gap-1 rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] px-3.5 py-2 text-xs font-semibold text-[#CBD5E8] transition hover:border-[#1558C9] hover:text-[#1558C9] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev Part
                </button>
                <button
                  type="button"
                  disabled={!nextPart}
                  onClick={() =>
                    nextPart && navigate(`/watch/movie/${item.id}/${nextPart.partNumber}`)
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-[#1558C9] px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-[#1045A1] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next Part
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
            </div>
          </div>

          {adEligibility?.canShowNativeBelowPlayer && <ResponsiveAdBanner closeable={false} />}

          {/* Episode / Movie Parts List */}
          {isMovieMode && movieParts.length > 0 && (
            <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
                  <ListVideo className="h-4 w-4 text-[#1558C9]" />
                  Movie Playlist ({movieParts.length} Parts)
                </h3>
                <Link
                  to={detailPath}
                  className="text-xs font-semibold text-[#1558C9] hover:underline"
                >
                  All Details
                </Link>
              </div>
              <div className="grid max-h-80 gap-2 sm:grid-cols-2 overflow-y-auto pr-1">
                {movieParts.map((part) => {
                  const isActive = part.partNumber === currentEpNum;
                  return (
                    <Link
                      key={part.id || part.partNumber}
                      aria-current={isActive ? 'page' : undefined}
                      to={`/watch/movie/${item.id}/${part.partNumber}`}
                      className={`flex min-h-12 min-w-0 items-center justify-between rounded-xl border px-3 py-2.5 text-xs transition ${
                        isActive
                          ? 'border-[#1558C9] bg-[#1558C9] font-semibold text-white'
                          : 'border-[#1C2640] bg-[#111624] text-[#CBD5E8] hover:border-[#1558C9]/50 hover:bg-[#1558C9]/20'
                      }`}
                    >
                      <div className="min-w-0 flex-1 truncate pr-2">
                        <span className={isActive ? 'font-bold text-[#D4FF24]' : 'font-bold text-[#1558C9]'}>
                          PART {String(part.partNumber).padStart(2, '0')}
                        </span>
                        <span className={isActive ? 'mx-1.5 text-blue-200' : 'mx-1.5 text-[#6E7FA3]'}>
                          •
                        </span>
                        <span className="truncate">{part.title}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {!isMovieMode && (
            <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
                  <ListVideo className="h-4 w-4 text-[#1558C9]" />
                  Episodes ({episodes.length})
                </h3>
                <Link
                  to={detailPath}
                  className="text-xs font-semibold text-[#1558C9] hover:underline"
                >
                  All Details
                </Link>
              </div>

              {episodes.length === 0 ? (
                <p className="text-xs text-[#8496B8]">No episodes published yet.</p>
              ) : (
                <div className="grid max-h-80 gap-2 sm:grid-cols-2 overflow-y-auto pr-1">
                  {episodes.map((ep) => {
                    const isActive = ep.episodeNumber === activeEpisodeMeta?.episodeNumber;
                    return (
                      <Link
                        key={ep.id}
                        aria-current={isActive ? 'page' : undefined}
                        to={`/watch/${item.id}/${ep.episodeNumber}`}
                        className={`flex min-h-12 min-w-0 items-center justify-between rounded-xl border px-3 py-2.5 text-xs transition ${
                          isActive
                            ? 'border-[#1558C9] bg-[#1558C9] font-semibold text-white'
                            : 'border-[#1C2640] bg-[#111624] text-[#CBD5E8] hover:border-[#1558C9]/50 hover:bg-[#1558C9]/20'
                        }`}
                      >
                        <div className="min-w-0 flex-1 truncate pr-2">
                          <span className={isActive ? 'font-bold text-[#D4FF24]' : 'font-bold text-[#1558C9]'}>
                            EP {ep.episodeNumber}
                          </span>
                          <span className={isActive ? 'mx-1.5 text-blue-200' : 'mx-1.5 text-[#6E7FA3]'}>
                            •
                          </span>
                          <span className="truncate">{ep.title}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {ep.accessType === 'premium' && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                isActive
                                  ? 'bg-white/15 text-[#D4FF24]'
                                  : ep.coinType === 'silver'
                                    ? 'bg-slate-300/15 text-slate-200'
                                    : 'bg-amber-400/15 text-amber-300'
                              }`}
                            >
                              <Coins className="h-3 w-3" />
                              {ep.coinPrice || 10} {ep.coinType === 'silver' ? 'S' : 'G'}
                            </span>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {(isMovieMode ? movieParts.length : episodes.length) > 0 && (
            <AdsterraUnit unitKey="rect300x250" className="my-6" />
          )}

          {commentTargetId && (
            <CommentsSection
              middleSlot={<ResponsiveAdBanner />}
              targetType={commentTargetType}
              targetId={commentTargetId}
              returnPath={currentWatchPath}
            />
          )}
        </div>

        {/* Right: Donghua Info */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Info Card */}
          <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
            <div className="flex gap-4">
              <img
                src={getOptimizedImageUrl(item.poster, 240)}
                alt={item.title}
                loading="lazy"
                decoding="async"
                onError={handleImageFallback}
                className="h-28 w-20 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#1558C9]">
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
                <p className="mt-1 text-xs text-[#8496B8]">
                  {item.releaseYear} • {item.subDub || 'SUB • DUB'}
                </p>
                {account && account.role === 'user' && (
                  <button
                    type="button"
                    onClick={handleToggleWatchlist}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#1558C9]/35 bg-[#1558C9]/15 px-3 py-1.5 text-xs font-semibold text-[#6DA2FF] transition hover:bg-[#1558C9] hover:text-white"
                  >
                    {savedInWatchlist ? (
                      <>
                        <BookmarkCheck className="h-3.5 w-3.5" />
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

            <p className="mt-4 line-clamp-4 text-xs leading-relaxed text-[#94A3C0]">
              {item.description || item.synopsis || 'No description provided.'}
            </p>
          </div>

          {/* Sidebar Ads (non-intrusive, balanced with left column height) */}
          <div className="hidden flex-col items-center gap-6 pt-2 lg:flex">
            <AdsterraUnit unitKey="rect300x250" />
            <AdsterraUnit unitKey="sky160x300" className="hidden lg:flex xl:hidden" />
            <AdsterraUnit unitKey="sky160x600" className="hidden xl:flex" />
          </div>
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

      {/* Bottom Responsive Ad Banner */}
      <ResponsiveAdBanner className="mt-10" />
    </main>
  );
}



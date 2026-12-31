import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Play, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { mergeVerifiedHistoryProgress, clearLocalPlaybackProgress } from '../utils/playbackLoad';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';

export default function ContinueWatchingPage() {
  const { account } = useAuth();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    async function loadHistory() {
      setLoading(true);
      setError('');
      try {
        const res = await api.getWatchHistory();
        if (!ignore) {
          setHistory(mergeVerifiedHistoryProgress(res, account?.id));
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || 'Unable to load watch history.');
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadHistory();
    return () => {
      ignore = true;
    };
  }, [account?.id]);

  async function handleRemoveHistory(contentId) {
    try {
      const updated = await api.removeWatchHistory(contentId);
      clearLocalPlaybackProgress(account?.id, contentId);
      setHistory(mergeVerifiedHistoryProgress(updated, account?.id));
    } catch (err) {
      setError(err.message || 'Unable to update watch history. Please retry.');
    }
  }

  async function handleClearHistory() {
    try {
      await api.clearWatchHistory();
      clearLocalPlaybackProgress(account?.id);
      setHistory([]);
    } catch (err) {
      setError(err.message || 'Unable to update watch history. Please retry.');
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#1558C9]/40 bg-[#1558C9]/15 text-[#D4FF24]">
            <Clock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-extrabold text-white sm:text-2xl">
              Continue Watching ({history.length})
            </h1>
            <p className="text-xs text-[#8496B8] sm:text-sm">
              Resume your previously watched Donghua episodes and movies
            </p>
          </div>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={handleClearHistory}
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
          >
            Clear All
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-20 rounded-xl skeleton-shimmer" />
          ))}
        </div>
      ) : history.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center shadow-cardBlue">
          <Clock className="mx-auto h-10 w-10 text-[#1558C9]" />
          <h2 className="mt-3 font-display text-lg font-bold text-white">
            No watch history yet
          </h2>
          <p className="mt-1 text-sm text-[#8496B8]">
            Start watching a Donghua series or Donghua Movie to resume from here anytime.
          </p>
          <Link
            to="/library"
            className="mt-5 inline-flex items-center rounded-full bg-[#1558C9] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#1045A1]"
          >
            Explore Library
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((entry) => {
            const targetUrl =
              entry.contentType === 'movie'
                ? `/watch/movie/${entry.contentId}${Number(entry.episodeNumber) > 1 ? `/${entry.episodeNumber}` : ''}`
                : `/watch/${entry.contentId}/${entry.episodeNumber}`;
            return (
              <div
                key={entry.contentId}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#0B0E17] p-3.5 shadow-cardBlue transition hover:border-[#1558C9]/50"
              >
                <Link to={targetUrl} className="flex min-w-0 flex-1 items-center gap-3.5">
                  <img
                    src={getOptimizedImageUrl(entry.contentPoster, 120)}
                    alt={entry.contentTitle}
                    loading="lazy"
                    decoding="async"
                    onError={handleImageFallback}
                    className="h-16 w-11 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-bold text-white hover:text-[#1558C9] sm:text-base">
                      {entry.contentTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-[#8496B8]">
                      {entry.contentType === 'movie'
                        ? 'Donghua Movie'
                        : `EP ${entry.episodeNumber} • ${entry.episodeTitle}`}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  <Link
                    to={targetUrl}
                    aria-label={`Resume ${entry.contentTitle}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1558C9] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#1045A1]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span className="hidden sm:inline">Resume</span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Remove ${entry.contentTitle} from history`}
                    onClick={() => handleRemoveHistory(entry.contentId)}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[#1C2640] bg-[#111624] text-[#94A3C0] transition hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

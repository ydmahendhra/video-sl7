import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Clock,
  Crown,
  Flame,
  History,
  Play,
  Sparkles,
  Trash2,
  Tv,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { clearRecentlyWatched, getRecentlyWatched } from '../utils/storage';
import HeroBanner from '../components/HeroBanner';
import AnimeCard from '../components/AnimeCard';
import { SkeletonGrid } from '../components/SkeletonCard';
import EmptyState from '../components/EmptyState';

function SectionHeader({ icon: Icon, title, subtitle, viewAllTo, accentColor = 'text-[#B48BFF]' }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2">
          <Icon className={`h-5 w-5 ${accentColor}`} />
          <h2 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            {title}
          </h2>
        </div>
        {subtitle && <p className="mt-1 text-xs text-slate-400 sm:text-sm">{subtitle}</p>}
      </div>

      {viewAllTo && (
        <Link
          to={viewAllTo}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 transition hover:text-[#B48BFF] sm:text-sm shrink-0"
        >
          View All
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

export default function HomePage() {
  const { account } = useAuth();
  const [animeList, setAnimeList] = useState([]);
  const [recentEpisodes, setRecentEpisodes] = useState([]);
  const [recentlyWatched, setRecentlyWatched] = useState([]);
  const [latestFilter, setLatestFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchHomeData() {
      try {
        setLoading(true);
        setError('');
        const [allAnime, recentEps] = await Promise.all([
          api.getAnimeList(),
          api.getRecentEpisodes(),
        ]);
        setAnimeList(allAnime);
        setRecentEpisodes(recentEps);
      } catch (err) {
        setError(err.message || 'Failed to load catalog');
      } finally {
        setLoading(false);
      }
    }

    fetchHomeData();
  }, []);

  useEffect(() => {
    async function loadHistory() {
      if (account) {
        try {
          const hist = await api.getWatchHistory();
          setRecentlyWatched(hist);
          return;
        } catch {
          // Fall back cleanly
        }
      }
      setRecentlyWatched(getRecentlyWatched());
    }
    loadHistory();
  }, [account]);

  const featured = animeList.filter((item) => item.featured);
  const spotlightItems = featured.length ? featured : animeList.slice(0, 4);
  const trendingAnime = animeList
    .filter((item) => item.category === 'Anime' || (item.trending && item.category !== 'Donghua'))
    .slice(0, 6);
  const popularDonghua = animeList
    .filter((item) => item.category === 'Donghua' || item.popularDonghua)
    .slice(0, 6);

  const latestFiltered = animeList
    .filter((item) => {
      if (latestFilter === 'All') return true;
      if (latestFilter === 'Ongoing' || latestFilter === 'Completed') {
        return item.status === latestFilter;
      }
      return item.category === latestFilter;
    })
    .slice(0, 12);

  async function handleClearHistory() {
    if (account) {
      await api.clearWatchHistory().catch(() => {});
    }
    clearRecentlyWatched();
    setRecentlyWatched([]);
  }

  return (
    <main className="mx-auto max-w-7xl space-y-12 px-4 py-6 sm:px-6 lg:px-8">
      {/* Featured Spotlight Banner */}
      {loading ? (
        <div className="h-[400px] w-full rounded-2xl skeleton-shimmer" />
      ) : error ? (
        <EmptyState
          title="Unable to reach AniVerse Server"
          description={error}
          actionLabel="Retry"
          onAction={() => window.location.reload()}
        />
      ) : spotlightItems.length > 0 ? (
        <HeroBanner items={spotlightItems} />
      ) : (
        <EmptyState
          title="No featured anime or donghua yet"
          description="Content added by the Administrator will appear here."
          actionLabel={account?.role === 'admin' ? 'Open Admin Panel' : undefined}
          actionTo={account?.role === 'admin' ? '/admin' : undefined}
        />
      )}

      {/* Recently Watched */}
      {recentlyWatched.length > 0 && (
        <section>
          <div className="mb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-[#2563EB]" />
              <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
                Recently Watched
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyWatched.slice(0, 4).map((entry) => (
              <Link
                key={entry.animeId}
                to={
                  entry.animeCategory === 'Movie'
                    ? `/watch/movie/${entry.animeId}`
                    : `/watch/${entry.animeId}/${entry.episodeNumber}`
                }
                className="group flex items-center gap-3.5 rounded-2xl border border-white/10 bg-[#111828] p-3 transition hover:border-[#7B2CFF]/60 hover:bg-[#151F34]"
              >
                <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-800">
                  <img
                    src={entry.animePoster || '/posters/placeholder.svg'}
                    alt={entry.animeTitle}
                    onError={(e) => {
                      e.currentTarget.src = '/posters/placeholder.svg';
                    }}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                    <Play className="h-4 w-4 fill-white text-white" />
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white group-hover:text-[#B48BFF]">
                    {entry.animeTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    EP {entry.episodeNumber} • {entry.episodeTitle}
                  </p>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB]"
                      style={{ width: `${Math.max(entry.progressPercent || 12, 8)}%` }}
                    />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Trending Anime */}
      <section>
        <SectionHeader
          icon={Flame}
          title="Trending Anime"
          subtitle="Japanese Anime series added to AniVerse"
          viewAllTo="/anime"
          accentColor="text-[#7B2CFF]"
        />
        {loading ? (
          <SkeletonGrid count={6} />
        ) : trendingAnime.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {trendingAnime.map((item, idx) => (
              <AnimeCard key={item.id} anime={item} rank={idx + 1} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No anime available yet."
            description="Japanese Anime series added via the Admin Panel will appear here."
          />
        )}
      </section>

      {/* Popular Donghua */}
      <section>
        <SectionHeader
          icon={Sparkles}
          title="Popular Donghua"
          subtitle="Cultivation, martial arts & Tamil / English dubbed Donghua"
          viewAllTo="/donghua"
          accentColor="text-[#2563EB]"
        />
        {loading ? (
          <SkeletonGrid count={6} />
        ) : popularDonghua.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {popularDonghua.map((item) => (
              <AnimeCard key={item.id} anime={item} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No donghua available yet."
            description="Donghua series added via the Admin Panel will appear here."
          />
        )}
      </section>

      {/* Recently Updated Episodes */}
      <section>
        <SectionHeader
          icon={Clock}
          title="Recently Updated Episodes"
          subtitle="Jump straight into the newest uploaded episodes"
          accentColor="text-emerald-400"
        />
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-24 rounded-2xl skeleton-shimmer" />
            ))}
          </div>
        ) : recentEpisodes.length > 0 ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {recentEpisodes.slice(0, 6).map((ep) => (
              <Link
                key={ep.id}
                to={`/watch/${ep.animeId}/${ep.episodeNumber}`}
                className="group flex items-center gap-3.5 rounded-2xl border border-white/10 bg-[#111828] p-3 transition hover:border-[#2563EB]/60 hover:bg-[#151E33]"
              >
                <img
                  src={ep.animePoster || '/posters/placeholder.svg'}
                  alt={ep.animeTitle}
                  onError={(e) => {
                    e.currentTarget.src = '/posters/placeholder.svg';
                  }}
                  className="h-20 w-14 shrink-0 rounded-xl object-cover bg-slate-800"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#7B2CFF]/25 px-2 py-0.5 text-[10px] font-bold text-[#C7A6FF]">
                      EP {ep.episodeNumber}
                    </span>
                    <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
                      {ep.animeCategory}
                    </span>
                    {ep.accessType === 'premium' ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        <Crown className="h-2.5 w-2.5" />
                        PREMIUM
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        FREE
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 truncate text-sm font-bold text-white group-hover:text-[#93C5FD]">
                    {ep.animeTitle}
                  </h3>
                  <p className="truncate text-xs text-slate-400">
                    {ep.title} • {ep.duration}
                  </p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/5 text-slate-300 transition group-hover:bg-[#7B2CFF] group-hover:text-white">
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No episodes available."
            description="Uploaded episodes will appear here."
          />
        )}
      </section>

      {/* Latest Releases with Category Tabs */}
      <section>
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Tv className="h-5 w-5 text-[#B48BFF]" />
              <h2 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Latest Releases
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Explore newly added Anime, Donghua &amp; Movies
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['All', 'Anime', 'Donghua', 'Movie', 'Ongoing', 'Completed'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setLatestFilter(tab)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  latestFilter === tab
                    ? 'bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] text-white shadow-glow'
                    : 'border border-white/10 bg-[#111828] text-slate-300 hover:bg-white/10'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <SkeletonGrid count={6} />
        ) : latestFiltered.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {latestFiltered.map((item) => (
              <AnimeCard key={item.id} anime={item} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No anime available yet."
            description="No titles match this category yet."
            actionLabel={latestFilter !== 'All' ? 'Show All' : undefined}
            onAction={latestFilter !== 'All' ? () => setLatestFilter('All') : undefined}
          />
        )}
      </section>
    </main>
  );
}

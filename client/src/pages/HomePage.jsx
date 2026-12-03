import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Crown, Flame, Film, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import HeroBanner from '../components/HeroBanner';
import DonghuaCard from '../components/DonghuaCard';
import EmptyState from '../components/EmptyState';
import { SkeletonGrid } from '../components/SkeletonCard';

function SectionHeader({ icon: Icon, title, subtitle, linkTo, linkLabel = 'View All' }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F5B942]/30 bg-[#F5B942]/10 text-[#F5B942]">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400 sm:text-sm">{subtitle}</p>}
        </div>
      </div>

      {linkTo && (
        <Link
          to={linkTo}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0E1016] px-4 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-[#F5B942] hover:text-[#F5B942]"
        >
          {linkLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

export default function HomePage() {
  const { account } = useAuth();
  const [donghuaList, setDonghuaList] = useState([]);
  const [movieList, setMovieList] = useState([]);
  const [recentEpisodes, setRecentEpisodes] = useState([]);
  const [continueWatching, setContinueWatching] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [donghuas, movies, recent] = await Promise.all([
          api.getDonghuaList(),
          api.getMoviesList(),
          api.getRecentEpisodes().catch(() => []),
        ]);
        if (!ignore) {
          setDonghuaList(Array.isArray(donghuas) ? donghuas : []);
          setMovieList(Array.isArray(movies) ? movies : []);
          setRecentEpisodes(Array.isArray(recent) ? recent : []);
        }
      } catch (err) {
        if (!ignore) setError(err.message || 'Unable to load Donghua catalog');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    async function loadHistory() {
      if (!account) {
        setContinueWatching([]);
        return;
      }
      try {
        const history = await api.getWatchHistory();
        if (!ignore && Array.isArray(history)) {
          setContinueWatching(history);
        }
      } catch {
        // Ignore non-critical history failure
      }
    }
    loadHistory();
    return () => {
      ignore = true;
    };
  }, [account]);

  const featuredItems = [
    ...donghuaList.filter((item) => item.featured),
    ...movieList.filter((item) => item.featured),
  ];
  const heroItems = featuredItems.length
    ? featuredItems.slice(0, 5)
    : [...donghuaList, ...movieList].slice(0, 5);

  const popularDonghua = donghuaList.filter((item) => item.popular);
  const displayPopularDonghua = (popularDonghua.length ? popularDonghua : donghuaList).slice(0, 6);
  const displayMovies = movieList.slice(0, 6);

  return (
    <main className="mx-auto max-w-7xl space-y-14 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      {loading ? (
        <div className="h-[430px] rounded-2xl skeleton-shimmer sm:h-[490px]" />
      ) : (
        <HeroBanner items={heroItems} />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Continue Watching */}
      {account && continueWatching.length > 0 && (
        <section>
          <SectionHeader
            icon={Clock}
            title="Continue Watching"
            subtitle="Pick up right where you left off"
            linkTo="/user"
            linkLabel="Watch History"
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {continueWatching.slice(0, 4).map((entry) => {
              const targetUrl =
                entry.contentType === 'movie'
                  ? `/watch/movie/${entry.contentId}`
                  : `/watch/${entry.contentId}/${entry.episodeNumber}`;
              return (
                <Link
                  key={`${entry.contentId}-${entry.episodeNumber}`}
                  to={targetUrl}
                  className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E1016] transition hover:border-[#F5B942]/60"
                >
                  <div className="flex items-center gap-3 p-3">
                    <img
                      src={entry.contentPoster || '/posters/placeholder.svg'}
                      alt={entry.contentTitle}
                      onError={(e) => {
                        e.currentTarget.src = '/posters/placeholder.svg';
                      }}
                      className="h-20 w-14 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                        {entry.contentType === 'movie'
                          ? 'Donghua Movie'
                          : `Episode ${entry.episodeNumber}`}
                      </span>
                      <h3 className="mt-0.5 truncate font-display text-sm font-bold text-white group-hover:text-[#F5B942]">
                        {entry.contentTitle}
                      </h3>
                      <p className="mt-1 truncate text-xs text-slate-400">
                        {entry.episodeTitle}
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8]"
                          style={{ width: `${Math.max(8, entry.progressPercent || 15)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Latest Episodes */}
      {!loading && recentEpisodes.length > 0 && (
        <section>
          <SectionHeader
            icon={Sparkles}
            title="Latest Donghua Episodes"
            subtitle="Freshly updated Donghua episodes ready to stream"
            linkTo="/ongoing"
          />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {recentEpisodes.slice(0, 6).map((ep) => (
              <Link
                key={ep.id}
                to={`/watch/${ep.donghuaSlug}/${ep.episodeNumber}`}
                className="group flex items-center gap-3.5 rounded-xl border border-white/[0.08] bg-[#0E1016] p-3 transition hover:border-[#38BDF8]/60 hover:bg-[#141720]"
              >
                <img
                  src={ep.thumbnail || ep.donghuaPoster || '/posters/placeholder.svg'}
                  alt={ep.donghuaTitle}
                  onError={(e) => {
                    e.currentTarget.src = '/posters/placeholder.svg';
                  }}
                  className="h-16 w-12 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#38BDF8]/15 px-2 py-0.5 text-[10px] font-bold text-[#38BDF8]">
                      EP {ep.episodeNumber}
                    </span>
                    {ep.accessType === 'premium' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[#F5B942]/15 px-2 py-0.5 text-[10px] font-bold text-[#F5B942]">
                        <Crown className="h-2.5 w-2.5" />
                        VIP
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        FREE
                      </span>
                    )}
                    <span className="text-[11px] uppercase text-slate-400">
                      {ep.videoProvider || 'youtube'}
                    </span>
                  </div>
                  <h3 className="mt-1 truncate font-display text-sm font-bold text-white group-hover:text-[#F5B942]">
                    {ep.donghuaTitle}
                  </h3>
                  <p className="truncate text-xs text-slate-400">{ep.title}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Popular Donghua */}
      <section>
        <SectionHeader
          icon={Flame}
          title="Donghua Series"
          subtitle="Chinese cultivation, martial arts & fantasy Donghua"
          linkTo="/donghua"
        />
        {loading ? (
          <SkeletonGrid count={6} />
        ) : displayPopularDonghua.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {displayPopularDonghua.map((item) => (
              <DonghuaCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No Donghua available yet."
            description="Admins can add new Donghua series and episodes from the Admin Panel."
          />
        )}
      </section>

      {/* Donghua Movies */}
      <section>
        <SectionHeader
          icon={Film}
          title="Donghua Movies"
          subtitle="Full-length Donghua feature films"
          linkTo="/movies"
        />
        {loading ? (
          <SkeletonGrid count={6} />
        ) : displayMovies.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {displayMovies.map((movie) => (
              <DonghuaCard key={movie.id} item={movie} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No Donghua Movies available yet."
            description="Admins can add Donghua Movies with Rumble or YouTube playback links."
          />
        )}
      </section>
    </main>
  );
}

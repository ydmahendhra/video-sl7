import { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, Clock, Coins, Eye, Flame, Film, Sparkles, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import HeroBanner from '../components/HeroBanner';
import DonghuaCard from '../components/DonghuaCard';
import EmptyState from '../components/EmptyState';
import { SkeletonGrid } from '../components/SkeletonCard';
import { AdsterraUnit, ResponsiveAdBanner } from '../components/AdsterraSlot';

const SectionHeader = memo(function SectionHeader({
  icon: Icon,
  title,
  subtitle,
  linkTo,
  linkLabel = 'View All',
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1558C9]/45 bg-[#1558C9]/20 text-[#D4FF24] shadow-sm">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">{title}</h2>
          {subtitle && <p className="text-xs text-[#8496B8] sm:text-sm">{subtitle}</p>}
        </div>
      </div>

      {linkTo && (
        <Link
          to={linkTo}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#1558C9]/40 bg-[#0B0E17] px-4 py-1.5 text-xs font-bold text-[#D4FF24] shadow-sm transition hover:border-[#D4FF24] hover:bg-[#1558C9] hover:text-white"
        >
          {linkLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
});

function HomeRevealSection({ children, id }) {
  const section = useRef(null);
  useEffect(() => {
    if (!section.current || typeof IntersectionObserver !== 'function' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let motion;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      motion = entry.target.animate?.(
        [{ opacity: 0.86, transform: 'translateY(9px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 340, easing: 'cubic-bezier(.2,.7,.25,1)' }
      );
      observer.disconnect();
    }, { threshold: 0.08 });
    observer.observe(section.current);
    return () => { observer.disconnect(); motion?.cancel(); };
  }, []);
  return <section ref={section} id={id} className={id ? 'scroll-mt-24' : undefined} tabIndex={id ? -1 : undefined}>{children}</section>;
}


/* Real horizontal scroll + scroll snap keeps touch momentum and trackpad support.
   Perspective is derived from each card's distance to the viewport centre. */
function TopViewsCarousel({ items, period }) {
  const viewport = useRef(null);
  const drag = useRef(null);
  const suppressClick = useRef(0);
  const frame = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const updatePerspective = () => {
    const el = viewport.current;
    if (!el) return;
    const center = el.scrollLeft + el.clientWidth / 2;
    let nearest = 0;
    let nearestDistance = Infinity;
    const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 0;
    for (const [index, card] of Array.from(el.children).entries()) {
      const delta = (card.offsetLeft + card.offsetWidth / 2 - center) / (card.offsetWidth + gap);
      const distance = Math.abs(delta);
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
      const depth = Math.min(distance, 2.5);
      card.style.setProperty('--dt-top-rotate', `${Math.max(-38, Math.min(38, -delta * 23))}deg`);
      card.style.setProperty('--dt-top-scale', String(1 - depth * .085));
      card.style.setProperty('--dt-top-lift', `${Math.min(16, depth * 7)}px`);
      card.style.setProperty('--dt-top-dim', String(1 - depth * .10));
      card.style.zIndex = String(10 - Math.round(depth * 2));
    }
    setActiveIndex(nearest);
  };

  const schedulePerspective = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      updatePerspective();
    });
  };

  useEffect(() => {
    const el = viewport.current;
    if (!el) return undefined;
    el.scrollLeft = 0;
    setActiveIndex(0);
    schedulePerspective();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedulePerspective) : null;
    observer?.observe(el);
    window.addEventListener('resize', schedulePerspective);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', schedulePerspective);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [items, period]);

  const scrollToCard = (index, target = viewport.current) => {
    const card = target?.children[Math.max(0, Math.min(items.length - 1, index))];
    if (!card) return;
    target.scrollTo({
      left: card.offsetLeft + card.offsetWidth / 2 - target.clientWidth / 2,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const onPointerDown = (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false };
  };
  const onPointerMove = (event) => {
    const d = drag.current;
    if (!d || event.pointerId !== d.id || !(event.buttons & 1)) return;
    const dx = event.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 7) return;
    if (!d.moved) {
      d.moved = true;
      event.currentTarget.dataset.dragging = 'true';
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    event.currentTarget.scrollLeft = d.left - dx;
  };
  const finishDrag = (event) => {
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    drag.current = null;
    if (!d.moved) return;
    const el = event.currentTarget;
    suppressClick.current = Date.now() + 350;
    delete el.dataset.dragging;
    if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
    const cards = Array.from(el.children);
    const center = el.scrollLeft + el.clientWidth / 2;
    const closest = cards.reduce((best, card, index) =>
      Math.abs(card.offsetLeft + card.offsetWidth / 2 - center) <
      Math.abs(cards[best].offsetLeft + cards[best].offsetWidth / 2 - center) ? index : best, 0);
    scrollToCard(closest, el);
  };

  return (
    <div className="dt-top-views-carousel">
      <div
        ref={viewport}
        className="dt-top-views-scroll"
        aria-label="Top viewed titles, swipe or drag to browse"
        role="region"
        tabIndex={0}
        onScroll={schedulePerspective}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag}
        onPointerLeave={(event) => { if (drag.current && !drag.current.moved) drag.current = null; }}
        onClickCapture={(event) => {
          if (Date.now() < suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          scrollToCard(event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : activeIndex + (event.key === 'ArrowRight' ? 1 : -1));
        }}
      >
        {items.map((entry, idx) => {
          const targetUrl = entry.contentType === 'movie'
            ? `/movie/${entry.id || entry.slug}`
            : `/donghua/${entry.id || entry.slug}`;
          const viewsLabel = period === 'all' ? entry.viewsCount || 0 : entry.periodViews || 0;
          return (
            <div key={`${entry.contentType}-${entry.id || entry.slug}`} className="dt-top-view-slot" data-active={idx === activeIndex}>
              <Link to={targetUrl} draggable={false} className="dt-top-view-card" aria-label={`Rank ${idx + 1}: ${entry.title}, ${viewsLabel} views`}>
                <div className="dt-top-view-poster">
                  <img src={getOptimizedImageUrl(entry.poster || entry.cover, 360)} alt={entry.title} loading={idx < 3 ? 'eager' : 'lazy'} decoding="async" onError={handleImageFallback} draggable={false} />
                  <span className="dt-top-view-rank">#{idx + 1}</span>
                  <span className="dt-top-view-count"><Eye size={13} /> {viewsLabel}</span>
                </div>
                <div className="dt-top-view-info">
                  <h3>{entry.title}</h3>
                  <p>{entry.contentType === 'movie' ? 'Movie' : 'Donghua'}</p>
                </div>
              </Link>
            </div>
          );
        })}
      </div>
      {items.length > 1 && (
        <div className="dt-top-view-progress" aria-hidden="true">
          {items.map((_, idx) => <span key={idx} data-active={idx === activeIndex} />)}
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  const { account } = useAuth();
  const [heroItems, setHeroItems] = useState([]);
  const [displayPopularDonghua, setDisplayPopularDonghua] = useState([]);
  const [displayMovies, setDisplayMovies] = useState([]);
  const [recentEpisodes, setRecentEpisodes] = useState([]);
  const [continueWatching, setContinueWatching] = useState([]);
  const [topViews, setTopViews] = useState([]);
  const [topViewsReady, setTopViewsReady] = useState(false);
  const [topPeriod, setTopPeriod] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const home = await api.getHomeData();
        if (!ignore && home) {
          setHeroItems(Array.isArray(home.heroItems) ? home.heroItems : []);
          setDisplayPopularDonghua(Array.isArray(home.popularDonghua) ? home.popularDonghua : []);
          setDisplayMovies(Array.isArray(home.movies) ? home.movies : []);
          setRecentEpisodes(Array.isArray(home.recentEpisodes) ? home.recentEpisodes : []);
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
    api
      .getTopViews({ period: topPeriod, limit: 6 })
      .then((res) => {
        if (!ignore && Array.isArray(res?.items)) {
          setTopViews(res.items);
          setTopViewsReady(true);
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [topPeriod]);

  useEffect(() => {
    let ignore = false;
    async function loadHistory() {
      if (!account?.id) {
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
  }, [account?.id]);

  return (
    <main className="mx-auto max-w-7xl space-y-12 px-4 pb-12 pt-6 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      {loading ? (
        <div className="h-[430px] rounded-2xl skeleton-shimmer sm:h-[490px]" />
      ) : (
        <HeroBanner items={heroItems} />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Continue Watching */}
      {account && continueWatching.length > 0 && (
        <HomeRevealSection>
          <SectionHeader
            icon={Clock}
            title="Continue Watching"
            subtitle="Pick up right where you left off"
            linkTo="/continue-watching"
            linkLabel="Watch History"
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {continueWatching.slice(0, 4).map((entry) => {
              const targetUrl =
                entry.contentType === 'movie'
                  ? `/watch/movie/${entry.contentId}${Number(entry.episodeNumber) > 1 ? `/${entry.episodeNumber}` : ''}`
                  : `/watch/${entry.contentId}/${entry.episodeNumber}`;
              return (
                <Link
                  key={`${entry.contentId}-${entry.episodeNumber}`}
                  to={targetUrl}
                  className="group overflow-hidden rounded-2xl border border-[#1C2640] bg-[#0B0E17] shadow-cardBlue transition hover:border-[#1558C9] hover:shadow-blueGlow"
                >
                  <div className="flex items-center gap-3 p-3">
                    <img
                      src={getOptimizedImageUrl(entry.contentPoster, 160)}
                      alt={entry.contentTitle}
                      loading="lazy"
                      decoding="async"
                      onError={handleImageFallback}
                      className="h-20 w-14 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#1558C9]">
                        {entry.contentType === 'movie'
                          ? 'Donghua Movie'
                          : `Episode ${entry.episodeNumber}`}
                      </span>
                      <h3 className="mt-0.5 truncate font-display text-sm font-bold text-white group-hover:text-[#6DA2FF]">
                        {entry.contentTitle}
                      </h3>
                      <p className="mt-1 truncate text-xs text-[#8496B8]">
                        {entry.episodeTitle}
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1558C9]/20">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#1045A1] to-[#D4FF24]"
                          style={{ width: `${Math.max(8, entry.progressPercent || 15)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
          <button
            type="button"
            className="dt-home-next-section"
            aria-label="Scroll to next section"
            onClick={() => {
              const next = document.getElementById('home-latest-episodes')
                || document.getElementById('home-top-views')
                || document.getElementById('home-donghua-series');
              if (!next) return;
              next.focus({ preventScroll: true });
              next.scrollIntoView({
                block: 'start',
                behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
              });
            }}
          >
            <ArrowDown size={22} aria-hidden="true" />
          </button>
        </HomeRevealSection>
      )}

      {/* Latest Episodes */}
      {!loading && recentEpisodes.length > 0 && (
        <HomeRevealSection id="home-latest-episodes">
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
                className="group flex items-center gap-3.5 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-3 shadow-cardBlue transition hover:border-[#1558C9] hover:bg-[#1558C9]/15"
              >
                <img
                  src={getOptimizedImageUrl(ep.thumbnail || ep.donghuaPoster, 160)}
                  alt={ep.donghuaTitle}
                  loading="lazy"
                  decoding="async"
                  onError={handleImageFallback}
                  className="h-16 w-12 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-[10px] font-bold text-[#6DA2FF]">
                      EP {ep.episodeNumber}
                    </span>
                    {ep.accessType === 'premium' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[#030407] px-2 py-0.5 text-[10px] font-bold text-[#D4FF24]">
                        <Coins className="h-2.5 w-2.5" />
                        {ep.coinPrice || 10} COINS
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        FREE
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 truncate font-display text-sm font-bold text-white group-hover:text-[#D4FF24]">
                    {ep.donghuaTitle}
                  </h3>
                  <p className="truncate text-xs text-[#8496B8]">{ep.title}</p>
                </div>
              </Link>
            ))}
          </div>
        </HomeRevealSection>
      )}

      {/* Responsive Mid-Page Ad Banner */}
      <ResponsiveAdBanner />

      {/* Dynamic Top Views */}
      {topViewsReady && (
        <HomeRevealSection id="home-top-views">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1558C9]/45 bg-[#1558C9]/20 text-[#D4FF24] shadow-sm">
                <TrendingUp className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
                  Top Views
                </h2>
                <p className="text-xs text-[#8496B8] sm:text-sm">
                  Automatically ranked by real viewer playback
                </p>
              </div>
            </div>
            <div
              className="dt-top-period-toggle"
              role="group"
              aria-label="Top Views time period"
              data-period={topPeriod}
              style={{ '--dt-period-index': Math.max(0, ['all', 'today', '7d', '30d'].indexOf(topPeriod)) }}
            >
              <span className="dt-top-period-indicator" aria-hidden="true">
                <span key={topPeriod} className="dt-top-period-liquid" />
              </span>
              {[
                { id: 'all', label: 'All Time' },
                { id: 'today', label: 'Today' },
                { id: '7d', label: 'This Week' },
                { id: '30d', label: 'This Month' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTopPeriod(tab.id)}
                  aria-pressed={topPeriod === tab.id}
                  className="dt-top-period-btn"
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {topViews.length ? <TopViewsCarousel items={topViews} period={topPeriod} /> : <p className="py-8 text-center text-sm text-[#8496B8]">No views for this period yet.</p>}
        </HomeRevealSection>
      )}

      {/* Popular Donghua */}
      <HomeRevealSection id="home-donghua-series">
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
      </HomeRevealSection>

      {/* Responsive Banner Between Series & Movies */}
      <ResponsiveAdBanner />

      {/* Donghua Movies */}
      <HomeRevealSection>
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
      </HomeRevealSection>

      {/* Bottom Balanced Ad Slot */}
      <section className="flex justify-center pt-2">
        <AdsterraUnit unitKey="rect300x250" />
      </section>
    </main>
  );
}

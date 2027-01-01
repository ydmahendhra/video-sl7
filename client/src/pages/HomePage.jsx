import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Coins, Eye, Flame, Film, Sparkles, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import { mergeVerifiedHistoryProgress } from '../utils/playbackLoad';
import HeroBanner from '../components/HeroBanner';
import UserGuidance from '../components/UserGuidance';
import DonghuaCard from '../components/DonghuaCard';
import EmptyState from '../components/EmptyState';
import { SkeletonGrid } from '../components/SkeletonCard';
import { AdsterraUnit, ResponsiveAdBanner } from '../components/AdsterraSlot';
import { useCarouselTouch } from '../components/useCarouselTouch';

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

function HomeRevealSection({ children }) {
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
  return <section ref={section}>{children}</section>;
}


/* Top Views has an independent glass carousel. Actual ranking indices stay tied
   to the API; scrolling never reorders or changes view counts. */
const topMod = (n,t) => ((n%t)+t)%t;
const topClamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
const topOffset = (index,p,total) => total>2 ? topMod(index-p+total/2,total)-total/2 : index-p;

function TopViewsCarousel({items,period}) {
  const total=items.length;
  const viewport=useRef(null), positionRef=useRef(0), targetRef=useRef(0), frame=useRef(0);
  const drag=useRef(null), suppressClick=useRef(0), wheelTimer=useRef(0);
  const [position,setPosition]=useState(0);
  const [dragging,setDragging]=useState(false);
  const activeIndex=total?topMod(Math.round(position),total):0;
  const centreSlot=Math.round(position);
  const write=useCallback(value=>{positionRef.current=value;setPosition(value);},[]);
  const stop=useCallback(()=>{cancelAnimationFrame(frame.current);frame.current=0;},[]);
  const animateTo=useCallback(destination=>{
    if(total<=1)return;
    stop();
    const to=total===2?topClamp(destination,0,1):destination;
    const from=positionRef.current;
    targetRef.current=to;
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||Math.abs(to-from)<.002){write(to);return;}
    const start=performance.now();
    const duration=window.matchMedia?.('(pointer: coarse), (max-width: 767px)').matches?340:820;
    const tick=now=>{
      const t=topClamp((now-start)/duration,0,1);
      write(from+(to-from)*(1-Math.pow(1-t,3)));
      if(t<1)frame.current=requestAnimationFrame(tick);
      else {frame.current=0;write(to);}
    };
    frame.current=requestAnimationFrame(tick);
  },[total,stop,write]);
  const goTo=useCallback(index=>{
    const base=Math.round(targetRef.current);
    animateTo(total>2?base+topOffset(index,base,total):index);
  },[total,animateTo]);

  useEffect(()=>{
    stop(); clearTimeout(wheelTimer.current); drag.current=null; setDragging(false);
    targetRef.current=0;write(0);
    return ()=>{stop();clearTimeout(wheelTimer.current);};
  },[items,period,stop,write]);

  useEffect(()=>{
    const el=viewport.current;
    if(!el||total<=1)return;
    const onWheel=e=>{
      // Preserve vertical page scroll. Horizontal trackpad/wheel moves the cards.
      if(Math.abs(e.deltaX)<=Math.abs(e.deltaY)||!e.deltaX)return;
      e.preventDefault();
      if(drag.current)return;
      stop();
      const unit=(el.querySelector('.dt-top-view-slot')?.offsetWidth||280)*.90;
      const next=positionRef.current+e.deltaX*(e.deltaMode===1?16:1)/unit;
      write(total===2?topClamp(next,0,1):next);
      targetRef.current=Math.round(positionRef.current);
      clearTimeout(wheelTimer.current);
      wheelTimer.current=setTimeout(()=>animateTo(Math.round(positionRef.current)),130);
    };
    el.addEventListener('wheel',onWheel,{passive:false});
    return()=>el.removeEventListener('wheel',onWheel);
  },[total,animateTo,stop,write]);

  useCarouselTouch({stage:viewport,total,positionRef,targetRef,stop,write,animateTo,suppressClick,setDragging,cardSelector:'.dt-top-view-slot'});
  const onDown=e=>{
    if(e.pointerType==='touch'||total<=1||!e.isPrimary||e.button!==0)return;
    clearTimeout(wheelTimer.current);stop();targetRef.current=Math.round(positionRef.current);
    const unit=(viewport.current?.querySelector('.dt-top-view-slot')?.offsetWidth||280)*.90;
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,start:positionRef.current,lastX:e.clientX,lastT:performance.now(),velocity:0,unit,moved:false};
  };
  const onMove=e=>{
    const d=drag.current;
    if(!d||e.pointerId!==d.id)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moved){
      if(Math.abs(dx)<7||Math.abs(dx)<Math.abs(dy))return;
      d.moved=true;setDragging(true);e.currentTarget.setPointerCapture(e.pointerId);
    }
    const now=performance.now();
    d.velocity=d.velocity*.6+(e.clientX-d.lastX)/Math.max(8,now-d.lastT)*.4;
    d.lastT=now;d.lastX=e.clientX;
    const next=d.start-dx/d.unit;
    write(total===2?topClamp(next,0,1):next);
    e.preventDefault();
  };
  const onEnd=e=>{
    const d=drag.current;
    if(!d||e.pointerId!==d.id)return;
    drag.current=null;
    if(!d.moved){
      if(Math.abs(positionRef.current-Math.round(positionRef.current))>.002)animateTo(Math.round(positionRef.current));
      return;
    }
    setDragging(false);suppressClick.current=Date.now()+350;
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
    const v=performance.now()-d.lastT<100&&e.type==='pointerup'?d.velocity:0;
    let next=Math.round(positionRef.current+topClamp(-v*200/d.unit,-1.5,1.5));
    if(e.type==='pointerup'&&Math.abs(d.lastX-d.x)>=24&&next===Math.round(d.start))next+=d.lastX<d.x?1:-1;
    animateTo(next);
  };
  // Each title owns exactly one card. Recycle its position, never clone the title.
  // An even-numbered ring gets a slight offset so all four cards can be seen at rest.
  const compact=typeof window!=='undefined'&&window.matchMedia?.('(pointer: coarse), (max-width: 767px)').matches;
  const ringLow=-total/2+(total%2===0?.25:0);
  const slots=items.map((_,idx)=>total>2
    ?idx+Math.ceil((position+ringLow-idx)/total)*total
    :idx);
  return (
    <div className="dt-top-views-carousel">
      <div ref={viewport} className="dt-top-views-scroll" data-dragging={dragging}
        role="region" aria-label="Top viewed titles, swipe or drag to browse" tabIndex={0}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd}
        onLostPointerCapture={onEnd} onPointerLeave={()=>{if(drag.current&&!drag.current.moved)drag.current=null;}}
        onClickCapture={e=>{if(Date.now()<suppressClick.current){e.preventDefault();e.stopPropagation();}}}
        onKeyDown={e=>{
          if(e.target!==e.currentTarget||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
          e.preventDefault();
          if(e.key==='Home')goTo(0);
          else if(e.key==='End')goTo(total-1);
          else animateTo(Math.round(targetRef.current)+(e.key==='ArrowRight'?1:-1));
        }}>
        {slots.map(slot=>{
          const idx=topMod(slot,total), entry=items[idx];
          const delta=slot-position,d=Math.abs(delta), sign=Math.sign(delta);
          const active=slot===centreSlot;
          const x=sign*(Math.min(d,1)*90+Math.max(0,d-1)*74);
          const scale=1-Math.min(d,2.6)*.075,angle=-sign*Math.min(43,d*32);
          const outerFade=d>2.3?topClamp((2.65-d)/.35,0,1):1;
          // Move a card across the wrap edge only while it is transparent.
          const edgeFade=total>2?topClamp(Math.min(delta-ringLow,ringLow+total-delta)/.32,0,1):1;
          const fade=Math.min(outerFade,edgeFade);
          const visible=d<2.65&&fade>0;
          const brightness=1-Math.min(d,2)*.14;
          const targetUrl=entry.contentType==='movie'?`/movie/${entry.id||entry.slug}`:`/donghua/${entry.id||entry.slug}`;
          const viewsLabel=period==='all'?entry.viewsCount||0:entry.periodViews||0;
          const src=getOptimizedImageUrl(entry.poster||entry.cover,480);
          return (
            <div key={`${entry.contentType}-${entry.id||entry.slug||idx}`} className="dt-top-view-slot" data-active={active} aria-hidden={!visible||d>1.5}
              style={{transform:`translate3d(${x}%,0,0) perspective(1300px) rotateY(${angle}deg) scale(${scale})`,opacity:visible?(1-Math.min(d,2)*.08)*fade:0,zIndex:100-Math.round(d*20),pointerEvents:visible&&fade>.1?'auto':'none','--dt-top-brightness':brightness}}>
              <Link to={targetUrl} draggable={false} className="dt-top-view-card" tabIndex={active?0:-1} aria-label={`Rank ${idx+1}: ${entry.title}, ${viewsLabel} views`}
                onClick={e=>{if(!active&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();animateTo(slot);}}}>
                <div className="dt-top-view-poster">
                  <img className="dt-top-view-image" src={src} alt={entry.title} loading={d<=2?'eager':'lazy'} decoding="async" onError={handleImageFallback} draggable={false} />
                  {!compact&&<img className="dt-top-view-frost" src={src} alt="" aria-hidden="true" loading={d<=2?'eager':'lazy'} decoding="async" onError={handleImageFallback} draggable={false} />}
                  <div className="dt-top-view-shade" aria-hidden="true" />
                  <span className="dt-top-view-rank">#{idx+1}</span>
                  <div className="dt-top-view-info">
                    <h3 title={entry.title}>{entry.title}</h3>
                    <p>{entry.contentType==='movie'?'Movie':'Donghua'} <span className="dt-top-view-count"><Eye size={13}/> {viewsLabel}</span></p>
                  </div>
                </div>
              </Link>
            </div>
          );
        })}
      </div>
      {total>1&&<div className="dt-top-view-progress" role="group" aria-label="Top Views position">
        {items.map((item,idx)=><button key={`${item.contentType}-${item.id||item.slug}`} type="button" aria-label={`Show rank ${idx+1}`} aria-current={idx===activeIndex?'true':undefined} onClick={()=>goTo(idx)}/>)}
      </div>}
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
  const [homeRetry, setHomeRetry] = useState(0);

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
        if (!ignore) setError('Unable to load the catalog right now. Please try again.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [homeRetry]);

  useEffect(() => {
    let ignore = false;
    api
      .getTopViews({ period: topPeriod, limit: 6 })
      .then((res) => {
        if (!ignore && Array.isArray(res?.items)) {
          const seen = new Set();
          setTopViews(res.items.filter(item => {
            const key = `${item.contentType || 'donghua'}:${item.id || item.slug || item.title}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          }));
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
          setContinueWatching(mergeVerifiedHistoryProgress(history, account.id));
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
      <div className="space-y-3">
        <div className="flex justify-end">
          <UserGuidance />
        </div>
        {/* Hero Banner */}
        {loading ? (
          <div className="h-[430px] rounded-2xl skeleton-shimmer sm:h-[490px]" />
        ) : (!error || heroItems.length > 0) ? (
          <HeroBanner items={heroItems} />
        ) : null}
      </div>

      {error && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#0B0E17] p-4 text-sm text-[#8496B8]">
          <span>{error}</span>
          <button type="button" onClick={() => setHomeRetry(value => value + 1)}
            className="rounded-full bg-[#1558C9] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]">
            Try Again
          </button>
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
        </HomeRevealSection>
      )}

      {/* Latest Episodes */}
      {!loading && recentEpisodes.length > 0 && (
        <HomeRevealSection>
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
        <HomeRevealSection>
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
      <HomeRevealSection>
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, Lock, Play, Star } from 'lucide-react';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import { useTheme } from '../context/ThemeContext';
import './FeaturedGlassCarousel.css';
import { useCarouselTouch } from './useCarouselTouch';

const mod = (n, t) => ((n % t) + t) % t;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n));
const offsetFor = (i,p,t) => t > 2 ? mod(i-p+t/2,t)-t/2 : i-p;

// A single fractional position drives all glass cards, including during a drag.
export default function HeroBanner({ items = [] }) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  const bannerItems = items.filter(entry => Boolean(entry?.bannerImage || entry?.banner));
  const total = bannerItems.length;
  const [position,setPosition] = useState(0);
  const positionRef = useRef(0), targetRef = useRef(0), raf = useRef(0), pauseUntil = useRef(0);
  const stage = useRef(null), drag = useRef(null), suppressClick = useRef(0);
  const [dragging,setDragging] = useState(false);
  const activeIndex = total ? mod(Math.round(position),total) : 0;
  const write = useCallback(p => { positionRef.current=p; setPosition(p); },[]);
  const stop = useCallback(() => { cancelAnimationFrame(raf.current); raf.current=0; },[]);
  const pause = useCallback(() => { pauseUntil.current=Date.now()+6500; },[]);
  const animateTo = useCallback((destination,manual=true) => {
    if(total<=1) return;
    if(manual) pause();
    stop();
    const to=total===2 ? clamp(destination,0,1) : destination;
    const from=positionRef.current;
    targetRef.current=to;
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || Math.abs(to-from)<.002) {
      targetRef.current=to; write(to); return;
    }
    const start=performance.now();
    const duration=window.matchMedia?.('(pointer: coarse), (max-width: 767px)').matches?340:850;
    const tick=now => {
      const t=clamp((now-start)/duration,0,1);
      write(from+(to-from)*(1-Math.pow(1-t,3)));
      if(t<1) raf.current=requestAnimationFrame(tick);
      else { targetRef.current=to; write(to); raf.current=0; }
    };
    raf.current=requestAnimationFrame(tick);
  },[total,pause,stop,write]);
  const moveBy=useCallback((step,manual=true) => {
    if(total<=1) return;
    const base=Math.round(targetRef.current);
    animateTo(total===2?mod(base+step,total):base+step,manual);
  },[total,animateTo]);
  const goTo=useCallback(index => {
    const base=Math.round(targetRef.current);
    animateTo(total>2?base+offsetFor(index,base,total):index);
  },[total,animateTo]);
  useEffect(() => {
    stop(); targetRef.current=0; write(0); drag.current=null; setDragging(false);
    if(total<=1) return stop;
    const timer=setInterval(() => {
      const bounds=stage.current?.getBoundingClientRect();
      if(bounds&&bounds.bottom>0&&bounds.top<window.innerHeight&&!document.hidden && !drag.current && Date.now()>=pauseUntil.current &&
         !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) moveBy(1,false);
    },5000);
    return () => { clearInterval(timer); stop(); };
  },[total,moveBy,stop,write]);
  useCarouselTouch({stage,total,positionRef,targetRef,stop,write,animateTo,pause,suppressClick,setDragging,cardSelector:'.dt-featured-card'});
  const onDown=e => {
    if(e.pointerType==='touch'||total<=1 || !e.isPrimary || e.button!==0) return;
    pause(); stop(); targetRef.current=Math.round(positionRef.current);
    const width=stage.current?.querySelector('.dt-featured-card')?.offsetWidth || 280;
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,start:positionRef.current,lastX:e.clientX,lastT:performance.now(),velocity:0,unit:width*.90,moved:false};
  };
  const onMove=e => {
    const d=drag.current;
    if(!d || e.pointerId!==d.id) return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moved) {
      if(Math.abs(dx)<7 || Math.abs(dx)<Math.abs(dy)) return;
      stop(); d.start=positionRef.current; d.moved=true; setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const now=performance.now();
    d.velocity=d.velocity*.6+(e.clientX-d.lastX)/Math.max(8,now-d.lastT)*.4;
    d.lastX=e.clientX; d.lastT=now;
    const next=d.start-dx/d.unit;
    write(total===2?clamp(next,0,1):next);
    e.preventDefault();
  };
  const onEnd=e => {
    const d=drag.current;
    if(!d || d.id!==e.pointerId) return;
    drag.current=null;
    if(!d.moved) {
      if (Math.abs(positionRef.current-Math.round(positionRef.current))>.002) animateTo(Math.round(positionRef.current));
      return;
    }
    setDragging(false); suppressClick.current=Date.now()+350;
    if(e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const v=performance.now()-d.lastT<100 && e.type==='pointerup'?d.velocity:0;
    let next=Math.round(positionRef.current+clamp(-v*220/d.unit,-1.5,1.5));
    if(e.type==='pointerup'&&Math.abs(d.lastX-d.x)>=24&&next===Math.round(d.start))next+=d.lastX<d.x?1:-1;
    animateTo(next);
  };
  const onKeyDown=e => {
    if(e.target!==e.currentTarget || !['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault(); moveBy(e.key==='ArrowRight'?1:-1);
  };
  if (!total) {
    return (
      <section className={`featured-section hero-intro relative overflow-hidden rounded-2xl border p-8 shadow-blueGlow sm:p-12 ${isLight ? 'border-[#CBD9ED] bg-[#EAF2FF] text-[#102044]' : 'border-[#1558C9]/35 bg-gradient-to-br from-[#030407] via-[#0D3478] to-[#1558C9] text-white'}`}>
        <div className="relative max-w-2xl">
          <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${isLight ? 'border-[#B8CCE8] bg-white text-[#1045A1]' : 'border-white/25 bg-white/15 text-white'}`}>
            DONGHUA TAMIL STREAMING
          </span>
          <h1 className={`mt-4 font-display text-3xl font-extrabold sm:text-5xl ${isLight ? 'text-[#102044]' : 'text-white'}`}>
            Watch Trending Donghua &amp; Donghua Movies
          </h1>
          <p className={`mt-3 text-sm leading-relaxed sm:text-base ${isLight ? 'text-[#344966]' : 'text-blue-100'}`}>
            Curated Chinese cultivation Donghua series and feature-length Donghua Movies streamed
            directly on your Watch page in HD.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/donghua"
              className={`rounded-full px-6 py-2.5 text-sm font-bold shadow-md transition ${isLight ? 'bg-[#1558C9] text-white hover:bg-[#1045A1]' : 'bg-white text-[#030407] hover:bg-blue-100'}`}
            >
              Browse Donghua
            </Link>
            <Link
              to="/movies"
              className={`rounded-full border px-6 py-2.5 text-sm font-semibold transition ${isLight ? 'border-[#B8CCE8] bg-white text-[#1045A1] hover:bg-[#DCE8F9]' : 'border-white/30 bg-white/10 text-white hover:bg-white/20'}`}
            >
              Donghua Movies
            </Link>
          </div>
        </div>
      </section>
    );
  }


  const centreSlot=Math.round(position);
  // A rolling strip keeps the card on either edge entering/leaving naturally through a wrap.
  // Mobile never needs seven painted copies: keep one card for each title.
  const compact=typeof window!=='undefined'&&window.matchMedia?.('(pointer: coarse), (max-width: 767px)').matches;
  const ringLow=-total/2+(total%2===0?.25:0);
  const slots=total>2 ? (compact?bannerItems.map((_,idx)=>idx+Math.ceil((position+ringLow-idx)/total)*total):Array.from({length:7},(_,i)=>Math.floor(position)-3+i)) : bannerItems.map((_,i)=>i);
  const activeItem=bannerItems[activeIndex];
  return (
    <div className="featured-carousel-shell">
      <section tabIndex={0} onKeyDown={onKeyDown} aria-label="Featured Donghua 3D Carousel"
        className={`featured-section dt-featured-glass relative overflow-hidden rounded-3xl border py-4 sm:py-6 ${isLight?'border-[#DDE3EC]':'border-[#263247]'}`}>
        <div className="dt-featured-header px-4 sm:px-6">
          <h2 className={`font-display text-lg font-extrabold tracking-tight sm:text-xl ${isLight?'text-[#111827]':'text-white'}`}>Featured</h2>
          <p className={`text-xs ${isLight?'text-[#475569]':'text-[#B8C4D6]'}`}>{total} featured titles</p>
        </div>
        <div ref={stage} className="dt-featured-stage" data-dragging={dragging}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd} onLostPointerCapture={onEnd}
          onPointerLeave={() => { if(drag.current&&!drag.current.moved) drag.current=null; }}
          onClickCapture={e => { if(Date.now()<suppressClick.current) { e.preventDefault(); e.stopPropagation(); } }}>
          {slots.map(slot => {
            const idx=mod(slot,total), item=bannerItems[idx];
            const off=slot-position, d=Math.abs(off), sign=Math.sign(off);
            const isActive=slot===centreSlot, visible=d<2.65;
            const x=sign*(Math.min(d,1)*90+Math.max(0,d-1)*74);
            const scale=1-Math.min(d,2.6)*.075, angle=-sign*Math.min(43,d*32);
            const outerFade=d>2.3?clamp((2.65-d)/.35,0,1):1;
            const fade=compact&&total>2?Math.min(outerFade,clamp(Math.min(off-ringLow,ringLow+total-off)/.32,0,1)):outerFade;
            const isMovie=item.contentType==='movie'||item.category==='Donghua Movie';
            const detailPath=isMovie?`/movie/${item.id}`:`/donghua/${item.id}`;
            const watchPath=isMovie?`/watch/movie/${item.id}`:`/watch/${item.id}/1`;
            const premium=item.accessType==='premium';
            return (
              <article key={compact?`${item.id||idx}`:slot} className="dt-featured-card" data-active={isActive}
                aria-hidden={!visible||d>1.5}
                style={{transform:`translate3d(${x}%,0,0) perspective(1500px) rotateY(${angle}deg) scale(${scale})`,opacity:visible?(1-Math.min(d,2)*.10)*fade:0,zIndex:100-Math.round(d*20),pointerEvents:visible&&fade>.1?'auto':'none'}}
                onClick={() => { if(!isActive) animateTo(slot); }}>
                <img className="dt-featured-image" src={getOptimizedImageUrl(item.bannerImage||item.banner,compact?480:720)} alt={item.title} loading={d<=2?'eager':'lazy'} decoding="async" draggable={false} onError={e=>handleImageFallback(e,'/posters/placeholder.svg')} />
                {!compact&&<img className="dt-featured-frost" src={getOptimizedImageUrl(item.bannerImage||item.banner,720)} alt="" aria-hidden="true" decoding="async" draggable={false} loading={d<=2?'eager':'lazy'} onError={e=>handleImageFallback(e,'/posters/placeholder.svg')} />}
                <div className="dt-featured-shade" aria-hidden="true" />
                {isActive&&<div className="dt-featured-badges">
                  <span className="rounded-full bg-[#2563EB] px-2.5 py-1 text-[10px] font-extrabold uppercase text-white">Featured {isMovie?'Movie':'Donghua'}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] font-bold text-white"><Star className="h-3 w-3 fill-[#D4FF24] text-[#D4FF24]" />{item.rating||'8.5'}</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ${premium?'bg-amber-400 text-black':'bg-emerald-600 text-white'}`}>{premium&&<Lock className="h-3 w-3" />}{premium?'Premium':'Free'}</span>
                </div>}
                <div className="dt-featured-info">
                  <h3 title={item.title}>{item.title}</h3>
                  <p>{isMovie?item.duration||'Movie':`${item.episodeCount||item.totalEpisodes||0} Episodes`} · {item.subDub||'SUB • DUB'}</p>
                  {isActive&&<div className="dt-featured-actions">
                    <Link to={watchPath} className="dt-featured-watch"><Play size={14} fill="currentColor" /> Watch Now</Link>
                    <Link to={detailPath} className="dt-featured-details"><Info size={14} /> Details</Link>
                  </div>}
                </div>
              </article>
            );
          })}
        </div>
      </section>
      {total>1&&<div className="dt-featured-navigation" role="group" aria-label="Featured carousel navigation">
        <div className="dt-featured-controls">
          <button type="button" onClick={()=>moveBy(-1)} aria-label="Previous featured title"><ChevronLeft size={25} strokeWidth={2.4} aria-hidden="true" /></button>
          <div className="dt-featured-selected" aria-live="polite">
            <img src={getOptimizedImageUrl(activeItem.bannerImage||activeItem.banner,160)} alt="" onError={handleImageFallback} />
            <div><strong>{activeItem.title}</strong><span>{String(activeIndex+1).padStart(2,'0')} / {String(total).padStart(2,'0')}</span></div>
          </div>
          <button type="button" onClick={()=>moveBy(1)} aria-label="Next featured title"><ChevronRight size={25} strokeWidth={2.4} aria-hidden="true" /></button>
        </div>
        <div className="dt-featured-dots">{bannerItems.map((item,idx)=><button key={item.id} type="button" aria-label={`Show featured title ${idx+1}`} aria-current={idx===activeIndex?'true':undefined} onClick={()=>goTo(idx)} />)}</div>
      </div>}
    </div>
  );
}

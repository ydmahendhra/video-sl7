import { useEffect } from 'react';

// Native non-passive touchmove is deliberate: Chrome/Android's synthetic
// pointer stream may be cancelled as soon as the browser starts scrolling.
// Direction lock preserves vertical page scrolling and pinch zoom.
export function useCarouselTouch({stage,total,positionRef,targetRef,stop,write,animateTo,pause,suppressClick,setDragging,cardSelector}) {
  useEffect(() => {
    const el=stage.current;
    if(!el||total<2)return;
    let gesture=null, pending=null, frame=0;
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    const bound=n=>total===2?clamp(n,0,1):n;
    const flush=()=>{if(frame)cancelAnimationFrame(frame);frame=0;if(pending!==null){write(pending);pending=null;}};
    const schedule=n=>{pending=bound(n);if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(pending!==null){write(pending);pending=null;}});};
    const find=(list,id)=>Array.from(list).find(t=>t.identifier===id);
    const start=e=>{
      if(e.touches.length!==1){if(gesture)finish(e,true);return;}
      const t=e.touches[0];
      const width=el.querySelector(cardSelector)?.offsetWidth||220;
      gesture={id:t.identifier,x:t.clientX,y:t.clientY,base:positionRef.current,lastX:t.clientX,lastTime:performance.now(),velocity:0,unit:width*.9,horizontal:false,vertical:false};
    };
    const move=e=>{
      const g=gesture;
      if(!g||g.vertical)return;
      if(e.touches.length!==1){finish(e,true);return;}
      const t=find(e.touches,g.id);if(!t)return;
      const dx=t.clientX-g.x,dy=t.clientY-g.y,ax=Math.abs(dx),ay=Math.abs(dy);
      if(!g.horizontal){
        if(Math.max(ax,ay)<5)return;
        if(ay>ax*1.15){g.vertical=true;return;}
        if(ax<ay*1.05)return;
        g.horizontal=true;pause?.();stop();
        g.base=positionRef.current;targetRef.current=Math.round(g.base);
        setDragging(true);
      }
      if(e.cancelable)e.preventDefault();
      const now=performance.now();
      g.velocity=g.velocity*.55+(t.clientX-g.lastX)/Math.max(8,now-g.lastTime)*.45;
      g.lastX=t.clientX;g.lastTime=now;
      schedule(g.base-dx/g.unit);
    };
    function finish(e,cancel=false){
      const g=gesture;if(!g)return;
      if(!cancel&&!find(e.changedTouches,g.id))return;
      gesture=null;
      if(!g.horizontal)return;
      flush();setDragging(false);suppressClick.current=Date.now()+450;
      if(!cancel&&e.cancelable)e.preventDefault();
      const dx=g.lastX-g.x, base=Math.round(g.base);
      const velocity=performance.now()-g.lastTime<130?g.velocity:0;
      let target=Math.round(positionRef.current+clamp(-velocity*150/g.unit,-1,1));
      // Short intentional flicks must still advance one card, not snap back.
      if(!cancel&&Math.abs(dx)>=Math.min(24,g.unit*.12)&&target===base)target=base+(dx<0?1:-1);
      animateTo(cancel?Math.round(positionRef.current):bound(target));
    }
    const end=e=>finish(e);const cancel=e=>finish(e,true);
    el.addEventListener('touchstart',start,{passive:true});
    el.addEventListener('touchmove',move,{passive:false});
    el.addEventListener('touchend',end,{passive:false});
    el.addEventListener('touchcancel',cancel,{passive:false});
    return()=>{el.removeEventListener('touchstart',start);el.removeEventListener('touchmove',move);el.removeEventListener('touchend',end);el.removeEventListener('touchcancel',cancel);if(frame)cancelAnimationFrame(frame);};
  },[stage,total,positionRef,targetRef,stop,write,animateTo,pause,suppressClick,setDragging,cardSelector]);
}

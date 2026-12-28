import { Wallet, Coins, CreditCard, UserPlus, Unlock, Play, Clock, Smartphone, Users, Layers } from 'lucide-react';

const metrics = [
  ['revenue','Revenue',Wallet,'#d81859'],
  ['coins','Coins sold',Coins,'#dc6504'],
  ['purchases','Paid orders',CreditCard,'#7450da'],
  ['registrations','New users',UserPlus,'#2365ce'],
  ['unlocks','Unlocks',Unlock,'#008078'],
  ['plays','Plays',Play,'#278540'],
];
const format = n => n.toLocaleString('en-IN');
const total = (rows,key) => rows.reduce((sum,d) => sum + (d[key] || 0), 0);

function Curve({ rows, field, color, large }) {
  const w = large ? 520 : 180;
  const h = large ? 150 : 38;
  const max = Math.max(1,...rows.map(d => d[field] || 0));
  const points = rows.map((d,i) => [i*w/6,h-h*(d[field]||0)/max]);
  const path = points.map(([x,y],i) => {
    if (!i) return 'M0 '+y;
    const [px,py] = points[i-1];
    const mid = (x+px)/2;
    return 'C'+mid+' '+py+' '+mid+' '+y+' '+x+' '+y;
  }).join(' ');
  return <svg viewBox={`-3 -5 ${w+6} ${h+10}`} preserveAspectRatio="none" aria-hidden="true">
    {large && [0,.25,.5,.75,1].map(f=><path key={f} d={`M0 ${h*f}H${w}`} stroke="currentColor" strokeOpacity=".18" strokeDasharray="4 4"/>)}
    <path d={path+' V'+h+' H0 Z'} fill={color} opacity=".09"/>
    <path d={path} fill="none" stroke={color} strokeWidth={large?3:2} vectorEffect="non-scaling-stroke"/>
    {large && points.map(([x,y])=><circle key={x} cx={x} cy={y} r="3" fill={color}/>)}
  </svg>;
}

const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const slot = i => weekdays[Math.floor(i/24)]+' '+String(i%24).padStart(2,'0')+':00';
const segments = obj => Object.entries(obj || {}).sort(([a],[b])=>a.localeCompare(b)).map(([label,value],i)=>({
  label,value,color:['#dc195b','#2176dd','#784bf6','#0ba88e','#94a3b8'][i],
}));

export default function AdminInsights({ charts, overview, Donut }) {
  const { activityTrend: days=[], previousWeek: past=[], peakHours: hours=[] } = charts;
  const peak = Math.max(0,...hours);
  const revenue = total(days,'revenue');
  return <>
    {days.length===7 && days[0].revenue != null && <section className="week">
      <h3>Seven days ending {days[6].key} · IST</h3>
      <div className="pulse-grid">
        {metrics.map(([field,label,Icon,color])=>{
          const now = total(days,field), prev = total(past,field);
          const delta = prev ? (now-prev)/prev*100 : 0;
          const money = field==='revenue'?'₹':'';
          return <article key={field} style={{'--accent':color}}>
            <div><i><Icon size={19}/></i>
              {!!past.length && <b className={delta<0?'down':''}>{prev ? (delta>0?'+':'')+Number(delta.toFixed(1))+'%' : now?'New':'0%'}</b>}
            </div>
            <span>{label}</span><strong>{money}{format(now)}</strong>
            <small>{past.length?'Prior week '+money+format(prev):'No comparison'}</small>
            <Curve rows={days} field={field} color={color}/>
          </article>;
        })}
      </div>
      <div className="week-detail">
        <article className="sales-chart">
          <h3><Wallet size={18}/> Revenue overview</h3>
          <strong>₹{format(revenue)}</strong>
          <Curve rows={days} field="revenue" color="#df195e" large/>
          <div>{days.map(d=><span key={d.key} title={d.key}>{d.label}<br/>₹{format(d.revenue)}</span>)}</div>
        </article>
        <Donut title="Content by type" icon={Layers} totalLabel="Titles" segments={segments({Movies:overview.totalMovies||0,Series:overview.totalDonghua||0})}/>
      </div>
    </section>}
    {charts.loginTypes && <section className="week">
      <h3>Selected period · Account sign-up methods and viewing sessions</h3>
      <div className="audience">
        <Donut title="Linked login methods" icon={Users} totalLabel="Users" segments={segments(charts.loginTypes)}/>
        <Donut title="Devices" icon={Smartphone} totalLabel="Sessions" segments={segments(charts.devices)}/>
      </div>
      <article className="heat">
        <h3><Clock size={18}/> Peak hours · IST</h3>
        <p>{peak ? 'Busiest time · '+slot(hours.indexOf(peak))+' · '+format(peak)+' starts' : 'No viewing sessions in this period'}</p>
        <div className="heat-map">{weekdays.map((day,d)=><div key={day}>
          <span>{day}</span>
          {hours.slice(d*24,d*24+24).map((n,i)=><span key={i} title={slot(d*24+i)+' · '+n} style={{background:n?'rgba(225,25,94,'+(.23+.77*n/peak)+')':'#9299b520'}}/>)}
        </div>)}
        <div><span/>{Array.from({length:24},(_,i)=><span key={i}>{i%3===0?i:''}</span>)}</div></div>
        <small>Device and peak-hour data cover up to 30 days. Darker cells indicate more starts. Older sessions may have an unknown device.</small>
      </article>
    </section>}
  </>;
}

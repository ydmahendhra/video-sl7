import { resolveBrandLogo } from '../config/branding';

export default function BrandLockup({ logo, light = false }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <img src={resolveBrandLogo(logo)} alt="" width="40" height="40"
        onError={(e) => { if (!e.currentTarget.src.endsWith('/logo.png')) e.currentTarget.src = '/logo.png'; }}
        className="h-9 w-9 shrink-0 rounded-xl border border-blue-400/40 object-cover shadow-sm sm:h-10 sm:w-10" />
      <span className={`whitespace-nowrap font-display text-sm font-extrabold tracking-tight sm:text-xl ${light ? 'text-slate-900' : 'text-white'}`}>
        DONGHUA <span className={light ? 'text-blue-700' : 'text-blue-300'}>TAMIL</span>
      </span>
    </span>
  );
}

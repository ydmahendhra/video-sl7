import { Film } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function EmptyState({
  title = 'No results found',
  description = 'Try adjusting your search or filter criteria.',
  actionLabel,
  actionTo,
  onAction,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#101626]/60 px-6 py-14 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#7B2CFF]/15 text-[#B48BFF] border border-[#7B2CFF]/30">
        <Film className="h-7 w-7" />
      </div>
      <h3 className="font-display text-lg font-bold text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-400">{description}</p>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="mt-5 inline-flex items-center rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-5 py-2 text-xs font-bold text-white shadow-glow transition hover:brightness-110"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-5 py-2 text-xs font-bold text-white shadow-glow transition hover:brightness-110"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

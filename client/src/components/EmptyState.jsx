import { Link } from 'react-router-dom';
import { Film, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function EmptyState({
  title = 'No Donghua available yet.',
  description = 'Once administrators publish new Donghua series or episodes, they will appear here automatically.',
  showAdminLink = true,
}) {
  const { account } = useAuth();
  const isAdmin = account?.role === 'admin';

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#0E1016]/80 px-6 py-16 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5B942]/15 text-[#F5B942]">
        <Film className="h-7 w-7" />
      </div>
      <h3 className="font-display text-xl font-bold text-white">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-slate-400">{description}</p>
      {showAdminLink && isAdmin && (
        <Link
          to="/admin"
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-5 py-2.5 text-xs font-bold text-[#050507] shadow-goldGlow"
        >
          <ShieldCheck className="h-4 w-4" />
          Open Admin Panel
        </Link>
      )}
    </div>
  );
}

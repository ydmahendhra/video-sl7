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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] px-6 py-16 text-center shadow-cardBlue">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1558C9]/15 text-[#1558C9]">
        <Film className="h-7 w-7" />
      </div>
      <h3 className="font-display text-xl font-bold text-white">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-[#8496B8]">{description}</p>
      {showAdminLink && isAdmin && (
        <Link
          to="/admin"
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1558C9] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1045A1]"
        >
          <ShieldCheck className="h-4 w-4" />
          Open Admin Panel
        </Link>
      )}
    </div>
  );
}

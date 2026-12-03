import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }) {
  const { account, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16">
        <div className="h-48 rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (!account) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return children;
}

export function AdminRoute({ children }) {
  const { account, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-16">
        <div className="h-64 rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (!account) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (account.role !== 'admin') {
    return (
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h1 className="font-display text-3xl font-extrabold text-white">403 Forbidden</h1>
        <p className="mt-2 text-sm text-slate-300">
          Access Denied. This area is restricted to authenticated Administrators only.
        </p>
        <Link
          to="/"
          className="mt-6 rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-6 py-2.5 text-xs font-bold text-[#050507] shadow-goldGlow"
        >
          Return to Home
        </Link>
      </main>
    );
  }

  return children;
}

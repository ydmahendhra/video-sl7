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
    return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  }

  return children;
}

const ADMIN_ROLES = [
  'super_admin',
  'admin',
  'sub_admin',
  'content_manager',
  'moderator',
  'support_staff',
];

export function isAccountAdmin(account) {
  return Boolean(account && (account.isAdmin || ADMIN_ROLES.includes(account.role)));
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
    return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  }

  if (!isAccountAdmin(account)) {
    return (
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h1 className="font-display text-3xl font-extrabold text-white">403 Forbidden</h1>
        <p className="mt-2 text-sm text-[#94A3C0]">
          Access Denied. This area is restricted to authenticated Administrators only.
        </p>
        <Link
          to="/"
          className="mt-6 rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1045A1]"
        >
          Return to Home
        </Link>
      </main>
    );
  }

  return children;
}

export function ArtistRoute({ children }) {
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
    return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  }

  if (account.role !== 'artist' && !isAccountAdmin(account)) {
    return (
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-white">Artist Access Required</h1>
        <p className="mt-2 text-sm text-[#94A3C0]">
          Apply for an Artist account from your Profile page to upload and manage your own Donghua content.
        </p>
        <Link
          to="/user"
          className="mt-6 rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1045A1]"
        >
          Go to My Profile
        </Link>
      </main>
    );
  }

  return children;
}

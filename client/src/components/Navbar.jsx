import { Link, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { account, brandLogo, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-50 border-b border-blue-900/50 bg-[#030407]/95 text-white backdrop-blur-md shadow-md shadow-blue-950/15">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
        {/* Clean Minimal Brand Header — Donghua Tamil Logo Only */}
        <Link
          to="/"
          className="flex shrink-0 items-center transition-opacity hover:opacity-90"
        >
          <img
            src={brandLogo || '/logo.png'}
            alt="DONGHUA TAMIL"
            onError={(e) => {
              e.currentTarget.src = '/logo.png';
            }}
            className="h-7 w-auto object-contain mix-blend-screen sm:h-8"
          />
        </Link>

        {/* Minimal Right Actions (No Top Nav Links or Coin Pills) */}
        <div className="flex items-center gap-2">
          {account ? (
            <>
              {account.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#030407] shadow-sm transition hover:bg-[#1558C9]/20 hover:text-white"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1558C9]" />
                  <span>Admin</span>
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100 transition hover:bg-white hover:text-[#030407]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#030407] shadow-sm transition hover:bg-[#1558C9]/20 hover:text-white"
            >
              <LogIn className="h-3.5 w-3.5 text-[#1558C9]" />
              Login
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

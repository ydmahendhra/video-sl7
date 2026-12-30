import { Link } from 'react-router-dom';
import { LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import ThemeSwitch from './ThemeSwitch';
import BrandLockup from './BrandLockup';
import { isAccountAdmin } from './ProtectedRoute';

export default function Navbar() {
  const { account, brandLogo } = useAuth();
  const { resolvedTheme } = useTheme();

  const isLight = resolvedTheme === 'light';

  return (
    <header
      className={`sticky top-0 z-50 border-b backdrop-blur-md shadow-sm ${
        isLight
          ? 'border-[#DDE3EC] bg-white/95 text-[#111827]'
          : 'border-blue-900/50 bg-[#05070C]/95 text-white shadow-blue-950/15'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
        {/* Donghua Tamil Logo */}
        <Link
          to="/"
          className="dt-navbar-brand flex min-w-0 shrink items-center transition-opacity hover:opacity-90"
          aria-label="Donghua Tamil home"
        >
          <BrandLockup logo={brandLogo} light={isLight} />
        </Link>

        {/* Right Controls: Theme Toggle + Admin (if admin) / Login (if guest) */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeSwitch />

          {account ? (
            isAccountAdmin(account) && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#030407] shadow-sm transition hover:bg-[#1558C9]/20 hover:text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#1558C9]" />
                <span>Admin</span>
              </Link>
            )
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1E40AF] sm:px-4"
            >
              <LogIn className="h-3.5 w-3.5" />
              Login
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

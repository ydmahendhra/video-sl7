import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Crown, LogIn, LogOut, Menu, Search, ShieldCheck, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/donghua', label: 'Donghua' },
  { to: '/movies', label: 'Donghua Movies' },
  { to: '/ongoing', label: 'Ongoing' },
  { to: '/completed', label: 'Completed' },
  { to: '/search', label: 'Search' },
];

export default function Navbar() {
  const [searchInput, setSearchInput] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { account, brandLogo, logout } = useAuth();
  const navigate = useNavigate();

  function handleSearchSubmit(e) {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setMobileMenuOpen(false);
    if (!trimmed) {
      navigate('/search');
      return;
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  async function handleLogout() {
    await logout();
    setMobileMenuOpen(false);
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#050507]/95 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Custom User Logo */}
        <Link
          to="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex shrink-0 items-center transition-opacity hover:opacity-90"
        >
          <img
            src={brandLogo || '/logo.png'}
            alt="DONGHUA TAMIL"
            onError={(e) => {
              e.currentTarget.src = '/logo.png';
            }}
            className="h-8 w-auto object-contain sm:h-9"
          />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[#F5B942]/15 text-[#F5B942]'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5">
          <form onSubmit={handleSearchSubmit} className="relative hidden md:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Donghua, Movies..."
              aria-label="Search Donghua and Movies"
              className="w-44 rounded-full border border-white/10 bg-[#0E1016] py-1.5 pl-9 pr-4 text-sm text-slate-100 placeholder-slate-400 transition-all focus:w-60 focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/25"
            />
          </form>

          {account ? (
            <>
              {account.role === 'admin' ? (
                <Link
                  to="/admin"
                  className="hidden items-center gap-1.5 rounded-full border border-[#F5B942]/45 bg-[#F5B942]/15 px-3.5 py-1.5 text-xs font-bold text-[#F5B942] transition hover:bg-[#F5B942]/25 sm:inline-flex"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin Panel
                </Link>
              ) : (
                <Link
                  to="/user"
                  className="hidden items-center gap-2 rounded-full border border-white/10 bg-[#0E1016] px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-[#38BDF8]/60 sm:inline-flex"
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr ${
                      account.avatarColor || 'from-[#F5B942] to-[#38BDF8]'
                    } text-[#050507]`}
                  >
                    <User className="h-3 w-3" />
                  </span>
                  <span className="max-w-[90px] truncate">{account.displayName}</span>
                  {account.premiumStatus && (
                    <Crown className="h-3.5 w-3.5 text-[#F5B942]" title="Premium Member" />
                  )}
                </Link>
              )}

              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-400/50 hover:text-rose-300 sm:inline-flex"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="hidden items-center gap-1.5 rounded-full bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-4 py-1.5 text-xs font-bold text-[#050507] shadow-goldGlow transition hover:brightness-110 sm:inline-flex"
            >
              <LogIn className="h-3.5 w-3.5" />
              Login
            </Link>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#0E1016] text-slate-200 lg:hidden"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-white/10 bg-[#0B0C10] px-4 pb-5 pt-3 lg:hidden">
          <form onSubmit={handleSearchSubmit} className="relative mb-3 md:hidden">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Donghua & Movies..."
              className="w-full rounded-xl border border-white/10 bg-[#0E1016] py-2 pl-9 pr-4 text-sm text-white placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none"
            />
          </form>

          <nav className="grid grid-cols-2 gap-1.5">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-[#F5B942]/15 text-[#F5B942]'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
            {account ? (
              <>
                {account.role === 'admin' ? (
                  <Link
                    to="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F5B942]/20 py-2 text-xs font-bold text-[#F5B942]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Admin Panel
                  </Link>
                ) : (
                  <Link
                    to="/user"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0E1016] py-2 text-xs font-semibold text-white"
                  >
                    <User className="h-4 w-4 text-[#38BDF8]" />
                    {account.displayName}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-rose-300"
                >
                  Logout
                </button>
              </>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-2.5 text-xs font-bold text-[#050507]"
              >
                <LogIn className="h-4 w-4" />
                Login / Register
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

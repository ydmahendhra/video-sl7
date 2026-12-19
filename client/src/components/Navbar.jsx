import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Coins, LogIn, LogOut, Menu, Search, ShieldCheck, Sparkles, User, X } from 'lucide-react';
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
    <header className="sticky top-0 z-50 border-b border-blue-900/50 bg-[#030407] text-white shadow-md shadow-blue-950/15">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Custom User Logo — blends naturally into the Deep Blue navbar */}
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
            className="h-7 w-auto object-contain mix-blend-screen sm:h-8"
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
                `rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[#1558C9] text-white shadow-sm'
                    : 'text-blue-100 hover:bg-white/10 hover:text-white'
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
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-200" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Donghua, Movies..."
              aria-label="Search Donghua and Movies"
              className="w-44 rounded-full border border-blue-400/35 bg-white/10 py-1.5 pl-9 pr-4 text-sm text-white placeholder-blue-200/80 transition-all focus:w-56 focus:border-[#D4FF24] focus:bg-[#111624]/15 focus:outline-none focus:ring-2 focus:ring-[#D4FF24]/30"
            />
          </form>

          {account ? (
            <>
              {account.role === 'admin' ? (
                <Link
                  to="/admin"
                  className="hidden items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#030407] shadow-sm transition hover:bg-[#1558C9]/20 sm:inline-flex"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1558C9]" />
                  Admin Panel
                </Link>
              ) : (
                <>
                  <Link
                    to="/user?coin=silver"
                    title="Silver Coins — Watch Ads & Earn"
                    className="hidden items-center gap-1.5 rounded-full border border-slate-300/40 bg-slate-200/15 px-2.5 py-1.5 text-xs font-extrabold text-slate-100 transition hover:border-slate-200 hover:bg-slate-200/25 sm:inline-flex"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-slate-200" />
                    <span>{account.silverBalance ?? 0}</span>
                  </Link>
                  <Link
                    to="/user?coin=gold"
                    title="Gold Coins — Buy & Unlock"
                    className="hidden items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-400/15 px-2.5 py-1.5 text-xs font-extrabold text-amber-300 transition hover:border-amber-300 hover:bg-amber-400/25 sm:inline-flex"
                  >
                    <Coins className="h-3.5 w-3.5 text-amber-300" />
                    <span>{account.goldBalance ?? account.coinBalance ?? 0}</span>
                  </Link>
                  <Link
                    to="/user"
                    className="hidden items-center gap-2 rounded-full border border-blue-400/35 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white sm:inline-flex"
                  >
                    {account.avatarUrl ? (
                      <img
                        src={account.avatarUrl}
                        alt={account.displayName}
                        className="h-5 w-5 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr ${
                          account.avatarColor || 'from-[#1045A1] to-[#D4FF24]'
                        } text-white`}
                      >
                        <User className="h-3 w-3" />
                      </span>
                    )}
                    <span className="max-w-[90px] truncate">{account.displayName}</span>
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="hidden items-center gap-1 rounded-full border border-blue-400/30 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100 transition hover:bg-white hover:text-[#030407] sm:inline-flex"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="hidden items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#030407] shadow-sm transition hover:bg-[#1558C9]/20 sm:inline-flex"
            >
              <LogIn className="h-3.5 w-3.5 text-[#1558C9]" />
              Login
            </Link>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-400/30 bg-white/10 text-white lg:hidden"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-blue-800/70 bg-[#0A0D14] px-4 pb-5 pt-3 lg:hidden">
          <form onSubmit={handleSearchSubmit} className="relative mb-3 md:hidden">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-200" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Donghua & Movies..."
              className="w-full rounded-xl border border-blue-400/30 bg-white/10 py-2 pl-9 pr-4 text-sm text-white placeholder-blue-200 focus:border-[#D4FF24] focus:outline-none"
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
                  `rounded-lg px-3 py-2 text-sm font-semibold ${
                    isActive
                      ? 'bg-[#1558C9] text-white'
                      : 'text-blue-100 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="mt-3 flex flex-wrap gap-2 border-t border-blue-800/70 pt-3">
            {account ? (
              <>
                {account.role === 'admin' ? (
                  <Link
                    to="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-[#030407]"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#1558C9]" />
                    Admin Panel
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/user?coin=silver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300/40 bg-slate-200/15 px-3 py-2 text-xs font-extrabold text-slate-100"
                    >
                      <Sparkles className="h-4 w-4 text-slate-200" />
                      {account.silverBalance ?? 0}
                    </Link>
                    <Link
                      to="/user?coin=gold"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3 py-2 text-xs font-extrabold text-amber-300"
                    >
                      <Coins className="h-4 w-4 text-amber-300" />
                      {account.goldBalance ?? account.coinBalance ?? 0}
                    </Link>
                    <Link
                      to="/user"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2 text-xs font-semibold text-white"
                    >
                      <User className="h-4 w-4 text-[#D4FF24]" />
                      {account.displayName}
                    </Link>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-xl border border-blue-400/30 px-4 py-2 text-xs font-semibold text-blue-100 hover:bg-white hover:text-[#030407]"
                >
                  Logout
                </button>
              </>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2.5 text-xs font-bold text-[#030407]"
              >
                <LogIn className="h-4 w-4 text-[#1558C9]" />
                Login / Register
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

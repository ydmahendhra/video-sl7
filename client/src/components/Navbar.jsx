import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Crown, LogIn, LogOut, Menu, Play, Search, ShieldCheck, User, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Anime', to: '/anime' },
  { label: 'Donghua', to: '/donghua' },
  { label: 'Movies', to: '/movies' },
  { label: 'Ongoing', to: '/ongoing' },
  { label: 'Completed', to: '/completed' },
];

export default function Navbar() {
  const { account, logout } = useAuth();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const searchBoxRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const results = await api.searchAnime(trimmed);
        setSuggestions(results.slice(0, 5));
      } catch {
        setSuggestions([]);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSearchSubmit(e) {
    e.preventDefault();
    const trimmed = query.trim();
    setShowDropdown(false);
    setMobileOpen(false);
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  }

  async function handleLogout() {
    await logout();
    setMobileOpen(false);
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0B0F19]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Logo + Primary Links */}
        <div className="flex items-center gap-6">
          <Link to="/" className="group flex items-center gap-2.5 shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#7B2CFF] to-[#2563EB] shadow-glow transition-transform duration-200 group-hover:scale-105">
              <Play className="h-4 w-4 fill-white text-white ml-0.5" />
            </div>
            <span className="font-display text-xl font-extrabold tracking-tight text-white">
              Ani<span className="text-[#9B5CFF]">Verse</span>
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#7B2CFF]/20 text-white border border-[#7B2CFF]/40'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Search Bar + Role-Based Auth Controls */}
        <div className="flex items-center gap-2.5 flex-1 justify-end max-w-md lg:max-w-md">
          <div ref={searchBoxRef} className="relative hidden sm:block flex-1">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onFocus={() => setShowDropdown(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowDropdown(true);
                }}
                placeholder="Search anime or donghua..."
                aria-label="Search anime or donghua"
                className="w-full rounded-xl border border-white/10 bg-[#121828] py-2 pl-9 pr-4 text-sm text-white placeholder-slate-400 outline-none transition focus:border-[#7B2CFF] focus:ring-2 focus:ring-[#7B2CFF]/30"
              />
            </form>

            {showDropdown && query.trim() && (
              <div className="absolute left-0 right-0 top-12 overflow-hidden rounded-xl border border-white/10 bg-[#121828] shadow-2xl">
                {suggestions.length > 0 ? (
                  <div className="divide-y divide-white/5">
                    {suggestions.map((item) => (
                      <Link
                        key={item.id}
                        to={`/anime/${item.id}`}
                        onClick={() => setShowDropdown(false)}
                        className="flex items-center gap-3 p-2.5 transition hover:bg-white/5"
                      >
                        <img
                          src={item.poster || '/posters/placeholder.svg'}
                          alt={item.title}
                          onError={(e) => {
                            e.currentTarget.src = '/posters/placeholder.svg';
                          }}
                          className="h-12 w-9 rounded object-cover bg-slate-800 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-white">{item.title}</p>
                          <p className="text-xs text-slate-400">
                            {item.category} • {item.releaseYear} • {item.status}
                          </p>
                        </div>
                      </Link>
                    ))}
                    <button
                      type="button"
                      onClick={handleSearchSubmit}
                      className="block w-full bg-[#7B2CFF]/15 px-3 py-2 text-center text-xs font-semibold text-[#B48BFF] hover:bg-[#7B2CFF]/25"
                    >
                      View all results for &ldquo;{query.trim()}&rdquo;
                    </button>
                  </div>
                ) : (
                  <div className="px-4 py-3 text-xs text-slate-400">
                    No matching anime or donghua found.
                  </div>
                )}
              </div>
            )}
          </div>

          {!account ? (
            <Link
              to="/login"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-glow transition hover:brightness-110 shrink-0"
            >
              <LogIn className="h-4 w-4" />
              Login
            </Link>
          ) : (
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              {account.role === 'admin' ? (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2563EB]/40 bg-[#2563EB]/15 px-3 py-2 text-xs font-bold text-blue-300 transition hover:bg-[#2563EB]/30 hover:text-white"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Admin Panel
                </Link>
              ) : (
                <Link
                  to="/user"
                  title="User Profile & Subscription"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#7B2CFF]/40 bg-[#7B2CFF]/15 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-[#7B2CFF]/30"
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br ${account.avatarColor || 'from-[#7B2CFF] to-[#2563EB]'} text-[10px] font-bold text-white`}
                  >
                    {(account.displayName || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-[84px] truncate">{account.displayName || 'Profile'}</span>
                  {account.premiumStatus && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                </Link>
              )}

              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                aria-label="Logout"
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#121828] px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="inline-flex lg:hidden items-center justify-center rounded-xl border border-white/10 bg-[#121828] p-2 text-slate-200 hover:bg-white/10"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#0E1422] px-4 py-4 lg:hidden">
          <form onSubmit={handleSearchSubmit} className="relative mb-3 sm:hidden">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search anime or donghua..."
              className="w-full rounded-xl border border-white/10 bg-[#141C30] py-2.5 pl-9 pr-4 text-sm text-white placeholder-slate-400 outline-none focus:border-[#7B2CFF]"
            />
          </form>

          <div className="grid grid-cols-2 gap-2">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-[#7B2CFF]/25 text-white border border-[#7B2CFF]/40'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}

            {!account ? (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-3 py-2.5 text-sm font-bold text-white"
              >
                <LogIn className="h-4 w-4" />
                Login / Register
              </Link>
            ) : (
              <>
                {account.role === 'admin' ? (
                  <Link
                    to="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-xl border border-[#2563EB]/40 bg-[#2563EB]/15 px-3 py-2.5 text-sm font-semibold text-blue-300"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Admin Panel
                  </Link>
                ) : (
                  <Link
                    to="/user"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-xl border border-[#7B2CFF]/40 bg-[#7B2CFF]/15 px-3 py-2.5 text-sm font-semibold text-slate-100"
                  >
                    <User className="h-4 w-4" />
                    My Profile
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-sm font-semibold text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

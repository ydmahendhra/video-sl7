import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LogIn, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const THEME_OPTIONS = [
  { id: 'light', label: 'Light Mode', icon: Sun },
  { id: 'dark', label: 'Dark Mode', icon: Moon },
  { id: 'system', label: 'System Default', icon: Monitor },
];

export default function Navbar() {
  const { account, brandLogo } = useAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [themeOpen, setThemeOpen] = useState(false);

  const isLight = resolvedTheme === 'light';
  const ActiveIcon = theme === 'system' ? Monitor : isLight ? Sun : Moon;

  return (
    <header
      className={`sticky top-0 z-50 border-b backdrop-blur-md shadow-sm ${
        isLight
          ? 'border-[#DDE3EC] bg-white/95 text-[#111827]'
          : 'border-blue-900/50 bg-[#05070C]/95 text-white shadow-blue-950/15'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
        {/* Donghua Tamil Logo */}
        <Link
          to="/"
          className={`flex shrink-0 items-center transition-opacity hover:opacity-90 ${
            isLight ? 'rounded-xl bg-[#05070C] px-2.5 py-1 shadow-sm' : ''
          }`}
        >
          <img
            src={brandLogo || '/logo.png'}
            alt="DONGHUA TAMIL"
            onError={(e) => {
              e.currentTarget.src = '/logo.png';
            }}
            className="h-6 w-auto object-contain sm:h-7"
          />
        </Link>

        {/* Right Controls: Theme Toggle + Admin (if admin) / Login (if guest) */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setThemeOpen((v) => !v)}
              title="Switch Theme"
              aria-label="Switch Theme"
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold transition ${
                isLight
                  ? 'border-[#DDE3EC] bg-[#EEF2F7] text-[#111827] hover:border-[#1D4ED8]'
                  : 'border-white/15 bg-[#101522] text-white hover:border-[#D4FF00]'
              }`}
            >
              <ActiveIcon className={`h-3.5 w-3.5 ${isLight ? 'text-[#1D4ED8]' : 'text-[#D4FF00]'}`} />
              <span className="hidden sm:inline capitalize">{theme}</span>
            </button>

            {themeOpen && (
              <div
                onMouseLeave={() => setThemeOpen(false)}
                className={`absolute right-0 top-10 z-50 w-40 overflow-hidden rounded-xl border p-1 shadow-2xl ${
                  isLight
                    ? 'border-[#DDE3EC] bg-white text-[#111827]'
                    : 'border-[#263247] bg-[#101522] text-white'
                }`}
              >
                {THEME_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTheme(opt.id);
                        setThemeOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                        active
                          ? 'bg-[#1D4ED8] text-white'
                          : isLight
                            ? 'text-[#111827] hover:bg-[#EEF2F7]'
                            : 'text-[#B8C4D6] hover:bg-white/10'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {account ? (
            account.role === 'admin' && (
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

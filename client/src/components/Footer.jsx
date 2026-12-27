import { Link } from 'react-router-dom';
import { Mail, Send, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function Footer() {
  const { brandLogo } = useAuth();
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';

  return (
    <footer className="mt-20 border-t border-blue-900/40 bg-[#080D17] text-[#CBD5E1]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div>
            <Link
              to="/"
              className={`inline-flex items-center transition-opacity hover:opacity-90 ${
                isLight ? 'rounded-xl bg-[#05070D] px-2.5 py-1 shadow-sm' : ''
              }`}
            >
              <img
                src={brandLogo || '/logo.png'}
                alt="DONGHUA TAMIL"
                onError={(e) => {
                  e.currentTarget.src = '/logo.png';
                }}
                className="h-7 w-auto object-contain"
              />
            </Link>
            <p className="mt-4 text-xs leading-relaxed text-blue-100/80">
              The premier destination for watching trending Chinese animations (Donghua) and
              Donghua Movies with high-quality Tamil dubbing and multi-subtitles.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <a
                href="https://t.me/TANGSAN_SL"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Telegram (@TANGSAN_SL)"
                title="Telegram: @TANGSAN_SL"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-blue-400/30 bg-white/10 text-white transition hover:border-white hover:bg-[#1558C9]"
              >
                <Send className="h-4 w-4" />
              </a>
              <a
                href="https://whatsapp.com/channel/0029VaVt8r1BlHpUWOoSRC3O"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp Channel — Donghua Tamil ✅"
                title="WhatsApp Channel — Donghua Tamil ✅"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-blue-400/30 bg-white/10 text-white transition hover:border-white hover:bg-[#1558C9]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M12.031 2C6.508 2 2.031 6.477 2.031 12c0 1.768.462 3.493 1.341 5.013L2 22l5.119-1.343A9.953 9.953 0 0 0 12.031 22c5.523 0 10-4.477 10-10S17.554 2 12.031 2Zm5.803 14.122c-.244.688-1.412 1.314-1.954 1.394-.503.074-1.139.105-1.838-.118-.425-.135-.97-.315-1.671-.618-2.941-1.27-4.861-4.236-5.008-4.432-.146-.195-1.196-1.592-1.196-3.037 0-1.445.756-2.155 1.025-2.448.268-.293.585-.366.781-.366.195 0 .39.002.561.01.18.009.422-.068.66.503.244.585.83 2.024.903 2.171.073.146.122.317.024.512-.097.195-.146.317-.293.488-.146.171-.308.382-.439.512-.146.146-.299.305-.129.598.171.293.759 1.252 1.63 2.028 1.12.998 2.065 1.307 2.358 1.454.293.146.464.122.634-.073.171-.195.732-.854.927-1.147.195-.293.39-.244.659-.146.268.098 1.708.805 2.001.952.293.146.488.22.561.341.073.122.073.708-.171 1.396Z" />
                </svg>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-widest text-white">
              QUICK LINKS
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/" className="text-blue-200 transition hover:text-white">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/donghua" className="text-blue-200 transition hover:text-white">
                  Donghua Library
                </Link>
              </li>
              <li>
                <Link to="/movies" className="text-blue-200 transition hover:text-white">
                  Donghua Movies
                </Link>
              </li>
              <li>
                <Link to="/ongoing" className="text-blue-200 transition hover:text-white">
                  Ongoing Donghua
                </Link>
              </li>
              <li>
                <Link to="/completed" className="text-blue-200 transition hover:text-white">
                  Completed Series
                </Link>
              </li>
              <li>
                <Link to="/coins" className="text-blue-200 transition hover:text-white">
                  Coin Packages
                </Link>
              </li>
              <li>
                <Link to="/user" className="text-blue-200 transition hover:text-white">
                  My Wallet &amp; Watchlist
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal & Policies */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-widest text-white">
              LEGAL &amp; POLICIES
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/dmca" className="font-semibold text-[#D4FF24] transition hover:text-white">
                  DMCA &amp; Copyright Policy
                </Link>
              </li>
              <li>
                <Link
                  to="/privacy"
                  className="font-semibold text-[#D4FF24] transition hover:text-white"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/refund" className="text-blue-200 transition hover:text-white">
                  Refund &amp; Cancellation Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="text-blue-200 transition hover:text-white">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-blue-200 transition hover:text-white">
                  About Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Community & Help */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-widest text-white">
              COMMUNITY &amp; HELP
            </h3>
            <p className="mt-4 text-xs leading-relaxed text-blue-100/80">
              Join our community channels for daily Donghua release schedules, Tamil dub updates,
              and announcements.
            </p>
            <Link
              to="/contact"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#030407] shadow-sm transition hover:bg-[#1558C9]/20"
            >
              <Mail className="h-3.5 w-3.5 text-[#1558C9]" />
              Need Support? Contact Us
            </Link>
          </div>
        </div>

        {/* Disclaimer Bar */}
        <div className="mt-10 rounded-xl border border-blue-800/70 bg-[#07090F] px-4 py-3.5">
          <div className="flex flex-col gap-2 text-xs text-blue-200 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 leading-relaxed sm:items-center">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D4FF24] sm:mt-0" />
              <span>
                <strong className="text-white">Disclaimer:</strong> This site{' '}
                <strong className="text-white">DONGHUA TAMIL</strong> does not host or store any
                third-party video files on its server. All external streams are served via official
                embedded players.
              </span>
            </p>
            <span className="shrink-0 text-[11px] text-blue-300/80">
              © {new Date().getFullYear()} DONGHUA TAMIL
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

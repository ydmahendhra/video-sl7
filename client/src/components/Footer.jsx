import { Link } from 'react-router-dom';
import { Mail, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Footer() {
  const { brandLogo } = useAuth();

  return (
    <footer className="mt-20 border-t border-white/[0.07] bg-[#050507] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div>
            <Link to="/" className="inline-flex items-center">
              <img
                src={brandLogo || '/logo.png'}
                alt="DONGHUA TAMIL"
                onError={(e) => {
                  e.currentTarget.src = '/logo.png';
                }}
                className="h-9 w-auto object-contain"
              />
            </Link>
            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              The premier destination for watching trending Chinese animations (Donghua) and
              Donghua Movies with high-quality Tamil dubbing and multi-subtitles.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <Link
                to="/contact"
                aria-label="Telegram Community"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#0E1016] text-slate-300 transition hover:border-[#38BDF8]/60 hover:text-[#38BDF8]"
              >
                <Send className="h-4 w-4" />
              </Link>
              <Link
                to="/contact"
                aria-label="Discord Community"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#0E1016] text-slate-300 transition hover:border-[#F5B942]/60 hover:text-[#F5B942]"
              >
                <MessageSquare className="h-4 w-4" />
              </Link>
              <Link
                to="/contact"
                aria-label="Support Email"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#0E1016] text-slate-300 transition hover:border-[#A855F7]/60 hover:text-[#A855F7]"
              >
                <Mail className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-widest text-white">
              QUICK LINKS
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/" className="text-slate-400 transition hover:text-white">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/donghua" className="text-slate-400 transition hover:text-white">
                  Donghua Library
                </Link>
              </li>
              <li>
                <Link to="/movies" className="text-slate-400 transition hover:text-white">
                  Donghua Movies
                </Link>
              </li>
              <li>
                <Link to="/ongoing" className="text-slate-400 transition hover:text-white">
                  Ongoing Donghua
                </Link>
              </li>
              <li>
                <Link to="/completed" className="text-slate-400 transition hover:text-white">
                  Completed Series
                </Link>
              </li>
              <li>
                <Link to="/user" className="text-slate-400 transition hover:text-white">
                  My Watchlist &amp; Premium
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
                <Link
                  to="/dmca"
                  className="font-semibold text-[#F5B942] transition hover:text-[#FFD166]"
                >
                  DMCA &amp; Copyright Policy
                </Link>
              </li>
              <li>
                <Link
                  to="/privacy"
                  className="font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="text-slate-400 transition hover:text-white">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-slate-400 transition hover:text-white">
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
            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              Join our community channels for daily Donghua release schedules, Tamil dub updates,
              and announcements.
            </p>
            <Link
              to="/contact"
              className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0E1016] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#A855F7]/60 hover:bg-[#141720]"
            >
              <Mail className="h-3.5 w-3.5 text-[#A855F7]" />
              Need Support? Contact Us
            </Link>
          </div>
        </div>

        {/* Disclaimer Bar */}
        <div className="mt-10 rounded-xl border border-white/[0.08] bg-[#0B0C10] px-4 py-3.5">
          <div className="flex flex-col gap-2 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 leading-relaxed sm:items-center">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B942] sm:mt-0" />
              <span>
                <strong className="text-white">Disclaimer:</strong> This site{' '}
                <strong className="text-white">DONGHUA TAMIL</strong> does not host or store any
                third-party platform video files on its server. All external streams are served via
                official embedded players.
              </span>
            </p>
            <span className="shrink-0 text-[11px] text-slate-500">
              © {new Date().getFullYear()} DONGHUA TAMIL
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

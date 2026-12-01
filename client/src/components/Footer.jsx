import { Link } from 'react-router-dom';
import { Play } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-white/10 bg-[#080B12]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-md space-y-2">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#7B2CFF] to-[#2563EB]">
                <Play className="h-3.5 w-3.5 fill-white text-white ml-0.5" />
              </div>
              <span className="font-display text-lg font-extrabold text-white">
                Ani<span className="text-[#9B5CFF]">Verse</span>
              </span>
            </Link>
            <p className="text-xs leading-relaxed text-slate-400">
              A clean, fast Anime &amp; Donghua streaming platform featuring Sub, English Dub, and
              Tamil Dub collections using authorized video sources.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-300">
            <Link to="/anime" className="transition hover:text-white">
              Anime
            </Link>
            <Link to="/donghua" className="transition hover:text-white">
              Donghua
            </Link>
            <Link to="/about" className="transition hover:text-[#B48BFF]">
              About
            </Link>
            <Link to="/contact" className="transition hover:text-[#B48BFF]">
              Contact
            </Link>
            <Link to="/privacy" className="transition hover:text-[#B48BFF]">
              Privacy Policy
            </Link>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/5 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} AniVerse Streaming. Built for fans.</p>
          <p>Authorized &amp; user-provided media sources only.</p>
        </div>
      </div>
    </footer>
  );
}

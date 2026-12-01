import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail, Shield, Sparkles } from 'lucide-react';

export default function InfoPage({ type = 'about' }) {
  const [sent, setSent] = useState(false);

  if (type === 'contact') {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>

        <div className="rounded-2xl border border-white/10 bg-[#101626] p-6 sm:p-8">
          <div className="mb-4 flex items-center gap-2.5">
            <Mail className="h-6 w-6 text-[#B48BFF]" />
            <h1 className="font-display text-2xl font-extrabold text-white">Contact Us</h1>
          </div>
          <p className="text-sm text-slate-300">
            Have a question, feedback, or an authorized series request? Send us a message below.
          </p>

          {sent ? (
            <div className="mt-6 flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-sm text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              Thanks for reaching out! Your message has been recorded.
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSent(true);
              }}
              className="mt-6 space-y-4"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Name</label>
                <input
                  required
                  type="text"
                  placeholder="Your name"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Email</label>
                <input
                  required
                  type="email"
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Message</label>
                <textarea
                  required
                  rows={4}
                  placeholder="How can we help?"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-6 py-2.5 text-sm font-bold text-white shadow-glow hover:brightness-110"
              >
                Send Message
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  if (type === 'privacy') {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>

        <div className="rounded-2xl border border-white/10 bg-[#101626] p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-6 w-6 text-[#2563EB]" />
            <h1 className="font-display text-2xl font-extrabold text-white">Privacy Policy</h1>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            AniVerse respects your privacy. This application does not require user accounts,
            passwords, or payment information.
          </p>
          <p className="text-sm leading-relaxed text-slate-300">
            Your &ldquo;Recently Watched&rdquo; history and episode playback timestamps are stored
            exclusively in your browser&apos;s local storage (`localStorage`) so you can resume
            watching seamlessly. You may clear this history at any time from the Homepage.
          </p>
          <p className="text-sm leading-relaxed text-slate-300">
            All video streams played through AniVerse must use authorized or user-provided media
            URLs.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link
        to="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Home
      </Link>

      <div className="rounded-2xl border border-white/10 bg-[#101626] p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-6 w-6 text-[#B48BFF]" />
          <h1 className="font-display text-2xl font-extrabold text-white">About AniVerse</h1>
        </div>
        <p className="text-sm leading-relaxed text-slate-300">
          AniVerse is a modern, fast, and responsive Anime &amp; Donghua streaming web application
          featuring Sub, English Dub, and Tamil Dub catalogs with a dark-mode cinema interface.
        </p>
        <p className="text-sm leading-relaxed text-slate-300">
          Built with React, Tailwind CSS, and Node.js + Express, AniVerse makes it easy to browse
          trending anime, explore popular Chinese Donghua, resume recently watched episodes, and
          manage your authorized media catalog through the built-in Admin Studio.
        </p>
      </div>
    </main>
  );
}

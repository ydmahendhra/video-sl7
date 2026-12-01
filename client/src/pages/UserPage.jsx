import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Crown,
  Edit3,
  Globe,
  History,
  Play,
  Save,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import AnimeCard from '../components/AnimeCard';
import EmptyState from '../components/EmptyState';

const AVATAR_THEMES = [
  { label: 'Violet & Blue', value: 'from-[#7B2CFF] to-[#2563EB]' },
  { label: 'Crimson & Purple', value: 'from-rose-500 to-[#7B2CFF]' },
  { label: 'Cyan & Blue', value: 'from-cyan-500 to-[#2563EB]' },
  { label: 'Emerald & Teal', value: 'from-emerald-500 to-teal-600' },
];

export default function UserPage() {
  const { account, refreshAuth } = useAuth();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    displayName: account?.displayName || 'Anime Fan',
    bio: account?.bio || '',
    preferredLanguage: account?.preferredLanguage || 'Tamil',
    avatarColor: account?.avatarColor || 'from-[#7B2CFF] to-[#2563EB]',
  });

  const [subscription, setSubscription] = useState(null);
  const [watchlist, setWatchlist] = useState([]);
  const [history, setHistory] = useState([]);
  const [activeTab, setActiveTab] = useState('watchlist');
  const [savedBanner, setSavedBanner] = useState('');
  const [busySub, setBusySub] = useState(false);

  async function loadUserData() {
    try {
      const [subData, listData, histData] = await Promise.all([
        api.getSubscription(),
        api.getWatchlist(),
        api.getWatchHistory(),
      ]);
      setSubscription(subData);
      setWatchlist(listData);
      setHistory(histData);
    } catch {
      // Ignore transient errors
    }
  }

  useEffect(() => {
    if (account) {
      setForm({
        displayName: account.displayName || 'Anime Fan',
        bio: account.bio || '',
        preferredLanguage: account.preferredLanguage || 'Tamil',
        avatarColor: account.avatarColor || 'from-[#7B2CFF] to-[#2563EB]',
      });
      loadUserData();
    }
  }, [account]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    try {
      await api.updateUserProfile(form);
      await refreshAuth();
      setEditing(false);
      setSavedBanner('Profile saved to your account.');
      setTimeout(() => setSavedBanner(''), 3000);
    } catch {
      setSavedBanner('Could not save profile.');
    }
  }

  async function handleActivateSubscription() {
    try {
      setBusySub(true);
      await api.activateSubscription({ days: 30, planName: 'Monthly Premium' });
      await refreshAuth();
      await loadUserData();
      setSavedBanner('Premium subscription activated for 30 days!');
      setTimeout(() => setSavedBanner(''), 4000);
    } finally {
      setBusySub(false);
    }
  }

  async function handleRemoveWatchlist(anime) {
    await api.toggleWatchlist(anime.id);
    setWatchlist((prev) => prev.filter((item) => item.id !== anime.id));
    await refreshAuth();
  }

  async function handleRemoveHistory(animeId) {
    const next = await api.removeWatchHistory(animeId);
    setHistory(next);
  }

  async function handleClearHistory() {
    await api.clearWatchHistory();
    setHistory([]);
  }

  if (!account) return null;

  const initials = (account.displayName || 'U')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const isPremiumActive = Boolean(subscription?.active || account.premiumStatus);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Profile Hero Card */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#101626] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#7B2CFF]/20 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div
              className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${account.avatarColor || 'from-[#7B2CFF] to-[#2563EB]'} text-2xl font-extrabold text-white shadow-glow`}
            >
              {initials || <User className="h-9 w-9" />}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                  {account.displayName}
                </h1>
                <span className="rounded-full border border-white/15 bg-white/5 px-3 py-0.5 text-xs font-semibold text-slate-300">
                  {account.mobileNumber}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#2563EB]/40 bg-[#2563EB]/15 px-3 py-0.5 text-xs font-semibold text-blue-300">
                  <Globe className="h-3.5 w-3.5" />
                  {account.preferredLanguage || 'Tamil'}
                </span>
                {isPremiumActive && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-0.5 text-xs font-bold text-amber-300">
                    <Crown className="h-3.5 w-3.5" />
                    PREMIUM
                  </span>
                )}
              </div>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                {account.bio || 'Exploring Anime & Donghua on AniVerse.'}
              </p>

              <div className="mt-4 flex flex-wrap gap-3 text-xs">
                <div className="rounded-xl border border-white/10 bg-[#0B0F19]/80 px-3.5 py-2">
                  <span className="text-slate-400">Watchlist: </span>
                  <span className="font-bold text-white">{watchlist.length}</span>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0B0F19]/80 px-3.5 py-2">
                  <span className="text-slate-400">Recently Watched: </span>
                  <span className="font-bold text-white">{history.length}</span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditing((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#7B2CFF] hover:bg-[#7B2CFF]/25 md:self-center"
          >
            {editing ? <X className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
            {editing ? 'Close Editor' : 'Edit Profile'}
          </button>
        </div>

        {savedBanner && (
          <div className="relative z-10 mt-5 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {savedBanner}
          </div>
        )}

        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="relative z-10 mt-6 grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#0B0F19]/85 p-5 sm:grid-cols-2"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Display Name
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Preferred Language
              </label>
              <select
                value={form.preferredLanguage}
                onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
              >
                <option value="Tamil">Tamil</option>
                <option value="English">English</option>
                <option value="Japanese">Japanese</option>
                <option value="Chinese">Chinese</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">Bio</label>
              <input
                type="text"
                maxLength={140}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-2 block text-xs font-semibold text-slate-300">
                Avatar Color Theme
              </label>
              <div className="flex flex-wrap gap-2.5">
                {AVATAR_THEMES.map((theme) => (
                  <button
                    key={theme.value}
                    type="button"
                    onClick={() => setForm({ ...form, avatarColor: theme.value })}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      form.avatarColor === theme.value
                        ? 'border-white bg-white/15 text-white'
                        : 'border-white/10 bg-[#101626] text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <span className={`h-4 w-4 rounded-full bg-gradient-to-br ${theme.value}`} />
                    {theme.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-5 py-2.5 text-xs font-bold text-white shadow-glow transition hover:brightness-110"
              >
                <Save className="h-4 w-4" />
                Save Profile
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Subscription Status Card */}
      <section
        id="subscription"
        className="rounded-3xl border border-[#7B2CFF]/30 bg-gradient-to-r from-[#121828] via-[#151A30] to-[#101626] p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Crown className={`h-5 w-5 ${isPremiumActive ? 'text-amber-400' : 'text-slate-400'}`} />
              <h2 className="font-display text-lg font-extrabold text-white">
                Subscription Status: {isPremiumActive ? 'Active Premium' : 'Free Plan'}
              </h2>
            </div>
            {isPremiumActive ? (
              <p className="mt-1 text-xs text-slate-300">
                Enjoy unlimited access to all Free &amp; Premium Anime, Donghua episodes, and Movies.
                {subscription?.subscriptionEnd && (
                  <>
                    {' '}
                    Valid until{' '}
                    <span className="font-semibold text-white">
                      {new Date(subscription.subscriptionEnd).toLocaleDateString()}
                    </span>
                    .
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-400">
                Upgrade to Premium to unlock Premium episodes and Premium movies.
              </p>
            )}
          </div>

          {!isPremiumActive && account.role === 'user' && (
            <button
              type="button"
              disabled={busySub}
              onClick={handleActivateSubscription}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-500 to-[#7B2CFF] px-6 py-2.5 text-xs font-bold text-white shadow-glow transition hover:brightness-110 disabled:opacity-50"
            >
              <Crown className="h-4 w-4" />
              {busySub ? 'Activating...' : 'Subscribe Now'}
            </button>
          )}
        </div>
      </section>

      {/* Tabs: My Watchlist & Watch History */}
      <section>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('watchlist')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                activeTab === 'watchlist'
                  ? 'bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] text-white shadow-glow'
                  : 'bg-[#101626] text-slate-300 hover:bg-white/10'
              }`}
            >
              <Bookmark className="h-4 w-4" />
              My Watchlist ({watchlist.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                activeTab === 'history'
                  ? 'bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] text-white shadow-glow'
                  : 'bg-[#101626] text-slate-300 hover:bg-white/10'
              }`}
            >
              <History className="h-4 w-4" />
              Watch History ({history.length})
            </button>
          </div>

          {activeTab === 'history' && history.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#101626] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All History
            </button>
          )}
        </div>

        {activeTab === 'watchlist' &&
          (watchlist.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {watchlist.map((item) => (
                <div key={item.id}>
                  <AnimeCard anime={item} />
                  <button
                    type="button"
                    onClick={() => handleRemoveWatchlist(item)}
                    className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl border border-white/10 bg-[#111828] py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Your Watchlist is Empty"
              description="Open any Anime, Donghua, or Movie page and click 'Add to My List' to save titles here."
              actionLabel="Explore Catalog"
              actionTo="/search"
            />
          ))}

        {activeTab === 'history' &&
          (history.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {history.map((entry) => (
                <div
                  key={entry.animeId}
                  className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-[#111828] p-3.5 transition hover:border-[#7B2CFF]/50"
                >
                  <Link
                    to={
                      entry.animeCategory === 'Movie'
                        ? `/watch/movie/${entry.animeId}`
                        : `/watch/${entry.animeId}/${entry.episodeNumber}`
                    }
                    className="relative h-24 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-800"
                  >
                    <img
                      src={entry.animePoster || '/posters/placeholder.svg'}
                      alt={entry.animeTitle}
                      onError={(e) => {
                        e.currentTarget.src = '/posters/placeholder.svg';
                      }}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition hover:opacity-100">
                      <Play className="h-5 w-5 fill-white text-white" />
                    </div>
                  </Link>

                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/anime/${entry.animeId}`}
                      className="block truncate text-sm font-bold text-white hover:text-[#B48BFF]"
                    >
                      {entry.animeTitle}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-slate-400">
                      EP {entry.episodeNumber} • {entry.episodeTitle}
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB]"
                        style={{ width: `${Math.max(entry.progressPercent || 12, 8)}%` }}
                      />
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <Link
                        to={
                          entry.animeCategory === 'Movie'
                            ? `/watch/movie/${entry.animeId}`
                            : `/watch/${entry.animeId}/${entry.episodeNumber}`
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#B48BFF] hover:text-white"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Resume
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleRemoveHistory(entry.animeId)}
                        className="text-xs text-slate-400 hover:text-rose-400"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No Watch History Yet"
              description="Start watching any Anime, Donghua, or Movie and your progress will appear here."
              actionLabel="Browse Home"
              actionTo="/"
            />
          ))}
      </section>
    </main>
  );
}

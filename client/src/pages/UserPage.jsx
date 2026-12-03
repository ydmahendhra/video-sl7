import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Crown,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import DonghuaCard from '../components/DonghuaCard';

const AVATAR_THEMES = [
  'from-[#F5B942] to-[#38BDF8]',
  'from-[#F5B942] to-[#A855F7]',
  'from-[#38BDF8] to-indigo-500',
  'from-emerald-400 to-[#38BDF8]',
];

export default function UserPage() {
  const { account, setAccount, refreshAuth } = useAuth();

  const [displayName, setDisplayName] = useState(account?.displayName || '');
  const [bio, setBio] = useState(account?.bio || '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    account?.preferredLanguage || 'Tamil'
  );
  const [avatarColor, setAvatarColor] = useState(
    account?.avatarColor || AVATAR_THEMES[0]
  );

  const [subscription, setSubscription] = useState(null);
  const [history, setHistory] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [saving, setSaving] = useState(false);
  const [activating, setActivating] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!account) return;
    setDisplayName(account.displayName || '');
    setBio(account.bio || '');
    setPreferredLanguage(account.preferredLanguage || 'Tamil');
    setAvatarColor(account.avatarColor || AVATAR_THEMES[0]);
  }, [account]);

  useEffect(() => {
    let ignore = false;
    async function loadUserData() {
      try {
        const [subRes, histRes, watchRes] = await Promise.all([
          api.getSubscription(),
          api.getWatchHistory(),
          api.getWatchlist(),
        ]);
        if (!ignore) {
          setSubscription(subRes);
          setHistory(Array.isArray(histRes) ? histRes : []);
          setWatchlist(Array.isArray(watchRes) ? watchRes : []);
        }
      } catch {
        // Non-critical user tab fetch failure handled smoothly
      }
    }
    loadUserData();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const res = await api.updateUserProfile({
        displayName,
        bio,
        preferredLanguage,
        avatarColor,
      });
      if (res.user) setAccount(res.user);
      setMessage('Profile updated successfully.');
    } catch (err) {
      setMessage(err.message || 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleActivatePremium(days = 30) {
    setActivating(true);
    setMessage('');
    try {
      const res = await api.activateSubscription({
        days,
        planName: days >= 365 ? 'Annual Donghua Tamil VIP' : 'Monthly Donghua Tamil VIP',
      });
      if (res.user) setAccount(res.user);
      const subRes = await api.getSubscription();
      setSubscription(subRes);
      await refreshAuth();
      setMessage('Premium membership activated!');
    } catch (err) {
      setMessage(err.message || 'Failed to activate Premium');
    } finally {
      setActivating(false);
    }
  }

  async function handleRemoveHistory(contentId) {
    try {
      const updated = await api.removeWatchHistory(contentId);
      setHistory(Array.isArray(updated) ? updated : []);
    } catch {
      // Ignore
    }
  }

  async function handleClearHistory() {
    try {
      await api.clearWatchHistory();
      setHistory([]);
    } catch {
      // Ignore
    }
  }

  const isPremium = Boolean(account?.premiumStatus);

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0E1016] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr ${avatarColor} text-[#050507] shadow-lg`}
            >
              <User className="h-8 w-8" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold text-white">
                  {account?.displayName}
                </h1>
                {account?.role === 'admin' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F5B942]/20 px-2.5 py-0.5 text-xs font-bold text-[#F5B942]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin
                  </span>
                ) : isPremium ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F5B942] px-2.5 py-0.5 text-xs font-extrabold text-[#050507]">
                    <Crown className="h-3.5 w-3.5" />
                    Premium VIP
                  </span>
                ) : (
                  <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                    Free Plan
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400">Mobile: {account?.mobileNumber}</p>
            </div>
          </div>

          {account?.role === 'user' && (
            <div className="rounded-2xl border border-white/10 bg-[#050507] p-4 sm:min-w-[280px]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">Membership Status</span>
                <span
                  className={`text-xs font-bold ${
                    isPremium ? 'text-[#F5B942]' : 'text-[#38BDF8]'
                  }`}
                >
                  {subscription?.planName || (isPremium ? 'Donghua Tamil Premium' : 'Free Plan')}
                </span>
              </div>
              {subscription?.subscriptionEnd && isPremium && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Valid until {new Date(subscription.subscriptionEnd).toLocaleDateString()}
                </p>
              )}
              {!isPremium && (
                <button
                  type="button"
                  disabled={activating}
                  onClick={() => handleActivatePremium(30)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-2 text-xs font-extrabold text-[#050507] shadow-goldGlow transition hover:brightness-110"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {activating ? 'Activating...' : 'Upgrade to Premium (30 Days)'}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {message}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Profile Form */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-white">Profile Settings</h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2.5 text-sm text-white focus:border-[#F5B942] focus:outline-none"
              />
            </div>

            {account?.role === 'user' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Preferred Language
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2.5 text-sm text-white focus:border-[#38BDF8] focus:outline-none"
                  >
                    <option value="Tamil">Tamil</option>
                    <option value="Chinese">Chinese</option>
                    <option value="English">English</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">Bio</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2.5 text-sm text-white focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-300">
                    Avatar Theme
                  </label>
                  <div className="flex gap-2.5">
                    {AVATAR_THEMES.map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => setAvatarColor(theme)}
                        className={`h-8 w-8 rounded-full bg-gradient-to-tr ${theme} ring-2 transition ${
                          avatarColor === theme ? 'ring-white scale-110' : 'ring-transparent opacity-70'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] px-5 py-2.5 text-xs font-extrabold text-[#050507] shadow-goldGlow transition hover:brightness-110"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </section>

        {/* Continue Watching History */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
              <Clock className="h-5 w-5 text-[#38BDF8]" />
              Continue Watching ({history.length})
            </h2>
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="text-xs font-semibold text-rose-400 hover:underline"
              >
                Clear All
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <p className="mt-6 text-sm text-slate-400">
              No watch history yet. Start watching a Donghua series or Donghua Movie!
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {history.map((entry) => {
                const targetUrl =
                  entry.contentType === 'movie'
                    ? `/watch/movie/${entry.contentId}`
                    : `/watch/${entry.contentId}/${entry.episodeNumber}`;
                return (
                  <div
                    key={entry.contentId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#050507] p-3"
                  >
                    <Link to={targetUrl} className="flex min-w-0 flex-1 items-center gap-3">
                      <img
                        src={entry.contentPoster || '/posters/placeholder.svg'}
                        alt={entry.contentTitle}
                        onError={(e) => {
                          e.currentTarget.src = '/posters/placeholder.svg';
                        }}
                        className="h-14 w-10 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold text-white hover:text-[#F5B942]">
                          {entry.contentTitle}
                        </p>
                        <p className="text-xs text-slate-400">
                          {entry.contentType === 'movie'
                            ? 'Donghua Movie'
                            : `EP ${entry.episodeNumber} • ${entry.episodeTitle}`}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2">
                      <Link
                        to={targetUrl}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5B942]/15 text-[#F5B942] hover:bg-[#F5B942] hover:text-[#050507]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleRemoveHistory(entry.contentId)}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Watchlist */}
      <section>
        <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-bold text-white">
          <Bookmark className="h-5 w-5 text-[#F5B942]" />
          My Saved Watchlist ({watchlist.length})
        </h2>
        {watchlist.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-8 text-center text-sm text-slate-400">
            Save your favorite Donghua and Donghua Movies to see them here.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {watchlist.map((item) => (
              <DonghuaCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

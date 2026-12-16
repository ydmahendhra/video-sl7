import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Coins,
  Play,
  Save,
  ShieldCheck,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import DonghuaCard from '../components/DonghuaCard';
import CoinTransactionHistory from '../components/CoinTransactionHistory';

const AVATAR_THEMES = [
  'from-[#1045A1] to-[#D4FF24]',
  'from-[#030407] to-[#1558C9]',
  'from-[#1558C9] to-[#3B7BE8]',
  'from-[#0284C7] to-[#D4FF24]',
];

export default function UserPage() {
  const { account, setAccount } = useAuth();

  const [displayName, setDisplayName] = useState(account?.displayName || '');
  const [bio, setBio] = useState(account?.bio || '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    account?.preferredLanguage || 'Tamil'
  );
  const [avatarColor, setAvatarColor] = useState(
    account?.avatarColor || AVATAR_THEMES[0]
  );

  const [wallet, setWallet] = useState(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [history, setHistory] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [saving, setSaving] = useState(false);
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
        const [walletRes, histRes, watchRes] = await Promise.all([
          api.getCoinWallet(),
          api.getWatchHistory(),
          api.getWatchlist(),
        ]);
        if (!ignore) {
          setWallet(walletRes);
          setHistory(Array.isArray(histRes) ? histRes : []);
          setWatchlist(Array.isArray(watchRes) ? watchRes : []);
        }
      } catch {
        // Non-critical user tab fetch failure handled smoothly
      } finally {
        if (!ignore) setWalletLoading(false);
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

  const silverBalance = wallet?.silverBalance ?? account?.silverBalance ?? 0;
  const goldBalance = wallet?.goldBalance ?? wallet?.coinBalance ?? account?.goldBalance ?? account?.coinBalance ?? 0;
  const totalPurchased = wallet?.totalGoldPurchased ?? wallet?.totalCoinsPurchased ?? account?.totalGoldPurchased ?? 0;
  const totalSpent = wallet?.totalGoldSpent ?? wallet?.totalCoinsSpent ?? account?.totalGoldSpent ?? 0;

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[#1558C9]/35 bg-gradient-to-r from-[#030407] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr ${avatarColor} text-white shadow-lg ring-2 ring-white/30`}
            >
              <User className="h-8 w-8" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold text-white">
                  {account?.displayName}
                </h1>
                {account?.role === 'admin' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-[#030407]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#1558C9]" />
                    Admin
                  </span>
                ) : (
                  <Link
                    to="/wallet"
                    className="inline-flex items-center gap-1 rounded-full border border-[#D4FF24]/45 bg-[#D4FF24]/15 px-2.5 py-0.5 text-xs font-extrabold text-[#D4FF24] transition hover:bg-[#D4FF24]/30"
                  >
                    <Coins className="h-3.5 w-3.5 text-[#D4FF24]" />
                    {goldBalance} Gold · {silverBalance} Silver
                  </Link>
                )}
              </div>
              <p className="mt-1 text-xs text-blue-200">Mobile: {account?.mobileNumber}</p>
            </div>
          </div>

          {account?.role === 'user' && (
            <div className="flex flex-col gap-3 rounded-2xl border border-white/20 bg-white/10 p-4 sm:min-w-[300px]">
              <Link
                to="/wallet"
                className="group flex items-center justify-between gap-3 rounded-xl bg-white/10 p-2.5 transition hover:bg-white/20"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4FF24] text-[#030407] shadow">
                    <Coins className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-200">
                      Dual Coin Wallet
                    </p>
                    <p className="font-display text-sm font-extrabold text-white">
                      {goldBalance} Gold • {silverBalance} Silver
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white group-hover:bg-white group-hover:text-[#030407]">
                  <Wallet className="h-3 w-3" />
                  Open
                </span>
              </Link>

              <div className="grid grid-cols-2 gap-2 text-center text-[11px]">
                <div className="rounded-lg bg-white/10 px-2.5 py-1.5">
                  <span className="block text-blue-200">Purchased</span>
                  <strong className="text-white">{totalPurchased}</strong>
                </div>
                <div className="rounded-lg bg-white/10 px-2.5 py-1.5">
                  <span className="block text-blue-200">Spent</span>
                  <strong className="text-white">{totalSpent}</strong>
                </div>
              </div>

              <Link
                to="/coins"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4FF24] py-2 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95"
              >
                <Coins className="h-3.5 w-3.5 text-[#030407]" />
                Buy Coins
              </Link>
            </div>
          )}
        </div>
      </section>

      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {message}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Profile Form */}
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-white">Profile Settings</h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>

            {account?.role === 'user' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                    Preferred Language
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                  >
                    <option value="Tamil">Tamil</option>
                    <option value="Chinese">Chinese</option>
                    <option value="English">English</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Bio</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#CBD5E8]">
                    Avatar Theme
                  </label>
                  <div className="flex gap-2.5">
                    {AVATAR_THEMES.map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => setAvatarColor(theme)}
                        className={`h-8 w-8 rounded-full bg-gradient-to-tr ${theme} ring-2 transition ${
                          avatarColor === theme
                            ? 'scale-110 ring-[#1558C9] ring-offset-2'
                            : 'ring-transparent opacity-75'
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
              className="inline-flex items-center gap-2 rounded-xl bg-[#1558C9] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#1045A1]"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </section>

        {/* Continue Watching History */}
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
              <Clock className="h-5 w-5 text-[#1558C9]" />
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
            <p className="mt-6 text-sm text-[#8496B8]">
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
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#111624] p-3"
                  >
                    <Link to={targetUrl} className="flex min-w-0 flex-1 items-center gap-3">
                      <img
                        src={getOptimizedImageUrl(entry.contentPoster, 120)}
                        alt={entry.contentTitle}
                        loading="lazy"
                        decoding="async"
                        onError={handleImageFallback}
                        className="h-14 w-10 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold text-white hover:text-[#1558C9]">
                          {entry.contentTitle}
                        </p>
                        <p className="text-xs text-[#8496B8]">
                          {entry.contentType === 'movie'
                            ? 'Donghua Movie'
                            : `EP ${entry.episodeNumber} • ${entry.episodeTitle}`}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2">
                      <Link
                        to={targetUrl}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1558C9]/20 text-[#1558C9] hover:bg-[#1558C9] hover:text-white"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleRemoveHistory(entry.contentId)}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-[#1C2640] bg-[#0B0E17] text-[#94A3C0] hover:text-rose-400"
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

      {/* Coin Wallet & Transaction History Section inside Profile */}
      {account?.role === 'user' && (
        <CoinTransactionHistory wallet={wallet} loading={walletLoading} />
      )}

      {/* Watchlist */}
      <section>
        <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-bold text-white">
          <Bookmark className="h-5 w-5 text-[#1558C9]" />
          My Saved Watchlist ({watchlist.length})
        </h2>
        {watchlist.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-8 text-center text-sm text-[#8496B8] shadow-cardBlue">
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

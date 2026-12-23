import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Globe,
  LogOut,
  Play,
  Save,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';
import DonghuaCard from '../components/DonghuaCard';
import CoinTransactionHistory from '../components/CoinTransactionHistory';
import WatchAdEarnCard from '../components/WatchAdEarnCard';
import CashfreeCheckoutModal from '../components/CashfreeCheckoutModal';

const AVATAR_THEMES = [
  'from-[#1045A1] to-[#D4FF24]',
  'from-[#030407] to-[#1558C9]',
  'from-[#1558C9] to-[#3B7BE8]',
  'from-[#0284C7] to-[#D4FF24]',
];

export default function UserPage() {
  const { account, setAccount, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeCoinFocus = searchParams.get('coin');
  const activeSection = searchParams.get('section');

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
  const [packages, setPackages] = useState([]);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [paymentCountry, setPaymentCountry] = useState('IN');
  const [buyingPkgId, setBuyingPkgId] = useState('');
  const [checkoutData, setCheckoutData] = useState(null);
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
        const [walletRes, histRes, watchRes, pkgRes, cfgRes] = await Promise.all([
          api.getCoinWallet(),
          api.getWatchHistory(),
          api.getWatchlist(),
          api.getCoinPackages().catch(() => []),
          api.getPaymentConfig().catch(() => null),
        ]);
        if (!ignore) {
          setWallet(walletRes);
          setHistory(Array.isArray(histRes) ? histRes : []);
          setWatchlist(Array.isArray(watchRes) ? watchRes : []);
          setPackages(Array.isArray(pkgRes) ? pkgRes : []);
          if (cfgRes) setPaymentConfig(cfgRes);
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

  useEffect(() => {
    if (walletLoading) return;
    const adStatus = searchParams.get('adStatus');
    if (adStatus === 'verified' || activeCoinFocus === 'silver') {
      document.getElementById('silver-coins-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!activeSection) return;
    const targetId =
      activeSection === 'favourites'
        ? 'favourites-section'
        : activeSection === 'continue'
          ? 'continue-watching-section'
          : '';
    if (!targetId) return;
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeSection, activeCoinFocus, searchParams, walletLoading]);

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

  useEffect(() => {
    if (activeCoinFocus === 'silver') {
      document.getElementById('silver-coins-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (activeCoinFocus === 'gold') {
      document.getElementById('gold-coins-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeCoinFocus]);

  const silverBalance = wallet?.silverBalance ?? account?.silverBalance ?? 0;
  const totalSilverEarned = wallet?.totalSilverEarned ?? account?.totalSilverEarned ?? 0;
  const totalSilverSpent = wallet?.totalSilverSpent ?? account?.totalSilverSpent ?? 0;
  const goldBalance = wallet?.goldBalance ?? wallet?.coinBalance ?? account?.goldBalance ?? account?.coinBalance ?? 0;
  const totalPurchased = wallet?.totalGoldPurchased ?? wallet?.totalCoinsPurchased ?? account?.totalGoldPurchased ?? 0;
  const totalSpent = wallet?.totalGoldSpent ?? wallet?.totalCoinsSpent ?? account?.totalGoldSpent ?? 0;
  const sriLankaCurrency = paymentConfig?.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD';

  async function handleAdCoinsEarned(res) {
    setAccount((prev) =>
      prev
        ? {
            ...prev,
            silverBalance: res.silverBalance,
            totalSilverEarned: res.totalSilverEarned,
          }
        : prev
    );
    try {
      const fresh = await api.getCoinWallet();
      setWallet(fresh);
    } catch {
      // ignore
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  async function handleBuyGoldPackage(pkg) {
    if (!pkg || buyingPkgId) return;
    setBuyingPkgId(pkg.id);
    setMessage('');
    try {
      const res = await api.createCoinOrder({ packageId: pkg.id, paymentCountry });
      setCheckoutData(res);
    } catch (err) {
      setMessage(err.message || 'Unable to start Gold Coin checkout.');
    } finally {
      setBuyingPkgId('');
    }
  }

  const handleCheckoutSuccess = useCallback(
    async (completedOrder, newBalance) => {
      setAccount((prev) =>
        prev
          ? {
              ...prev,
              goldBalance: newBalance ?? (prev.goldBalance || 0) + completedOrder.coins,
              coinBalance: newBalance ?? (prev.coinBalance || 0) + completedOrder.coins,
            }
          : prev
      );
      setMessage(`+${completedOrder.coins} Gold Coins credited to your wallet!`);
      setTimeout(() => setCheckoutData(null), 1500);
      try {
        const fresh = await api.getCoinWallet();
        setWallet(fresh);
      } catch {
        // ignore
      }
    },
    [setAccount]
  );

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {message}
        </div>
      )}

      {/* Main Profile Card */}
      <section className="relative overflow-hidden rounded-3xl border border-[#1558C9]/50 bg-gradient-to-br from-[#040711] via-[#071636] to-[#0B3B99] p-5 shadow-[0_0_40px_rgba(21,88,201,0.22)] sm:p-7">
        <div className="flex items-start gap-4 sm:gap-5">
          {/* Left Avatar Box */}
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[#3B82F6]/45 bg-gradient-to-br from-[#0B2252] to-[#06122E] shadow-[0_0_20px_rgba(21,88,201,0.35)] sm:h-24 sm:w-24">
            <User className="h-10 w-10 text-white sm:h-12 sm:w-12" />
          </div>

          {/* Right User Info & Coin Badges */}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {account?.displayName || account?.username || 'Member'}
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              {account?.mobile
                ? `Mobile: ${account.mobile}`
                : account?.phone
                  ? `Mobile: ${account.phone}`
                  : account?.email || `@${account?.username || 'user'}`}
            </p>

            {account?.role === 'user' && (
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('silver-coins-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/60 bg-gradient-to-r from-slate-600/45 via-slate-300/35 to-slate-500/45 px-3.5 py-1 text-xs font-bold text-white shadow-[0_0_14px_rgba(226,232,240,0.25)] transition hover:brightness-110"
                >
                  <Sparkles className="h-3.5 w-3.5 text-slate-100" />
                  <span>{silverBalance} Silver Coins</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('gold-coins-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-gradient-to-r from-amber-700/45 via-amber-500/35 to-amber-700/45 px-3.5 py-1 text-xs font-bold text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.3)] transition hover:brightness-110"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>{goldBalance} Gold Coins</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Inner Wallet & Primary Actions Container */}
        <div className="mt-6 space-y-3 rounded-2xl border border-white/10 bg-[#050B1A]/55 p-4 backdrop-blur-sm">
          {account?.role === 'user' && (
            <>
              <div className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#1B3363]/55 px-4 py-3">
                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                  <span className="absolute left-0 top-0.5 h-6 w-6 rounded-full border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-400 shadow" />
                  <span className="absolute bottom-0.5 right-0 h-6 w-6 rounded-full border border-amber-200 bg-gradient-to-br from-amber-300 to-amber-500 shadow" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    DUAL COIN WALLET
                  </p>
                  <p className="font-display text-base font-extrabold text-white">
                    {silverBalance} Silver • {goldBalance} Gold
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById('gold-coins-section')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4FF24] py-3 text-sm font-extrabold text-[#030407] shadow-[0_0_18px_rgba(212,255,36,0.3)] transition hover:brightness-95"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>Buy Coins</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] py-3 text-sm font-extrabold text-white shadow-[0_0_16px_rgba(220,38,38,0.28)] transition hover:bg-[#B91C1C]"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </section>

      {/* 2. Side-by-Side Silver Coins & Gold Coins Cards */}
      {account?.role === 'user' && (
        <section className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
          {/* Silver Coins Card */}
          <div className="relative rounded-2xl border border-slate-300/45 bg-gradient-to-br from-[#1b2232] via-[#2b3446] to-[#111624] p-4 shadow-lg sm:p-5">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-300/40 bg-[#1c2433] px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-100 shadow">
              100% FREE • DAILY REWARDS
            </span>
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300/40 bg-slate-200/15 text-slate-100">
                  <Coins className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    SILVER COINS
                  </p>
                  <p className="font-display text-lg font-extrabold text-white sm:text-xl">
                    {silverBalance} Silver Coins
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-slate-300/30 bg-slate-200/15 px-2.5 py-1 text-[10px] font-extrabold text-slate-100">
                +5 Free
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#070B14]/75 px-3 py-2">
                <span className="block text-[10px] text-slate-400">Total Earned</span>
                <strong className="text-slate-100">{totalSilverEarned} Silver</strong>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#070B14]/75 px-3 py-2">
                <span className="block text-[10px] text-slate-400">Total Spent</span>
                <strong className="text-slate-100">{totalSilverSpent} Silver</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('silver-coins-section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="mt-3.5 w-full rounded-xl bg-gradient-to-r from-slate-200 via-white to-slate-200 py-2.5 text-xs font-extrabold text-[#030407] shadow transition hover:brightness-95"
            >
              Earn Free Coins Now
            </button>
          </div>

          {/* Gold Coins Card */}
          <div className="relative rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#1a150b] via-[#231b0b] to-[#0B0E17] p-4 shadow-lg sm:p-5">
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 text-amber-300">
                  <Coins className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    GOLD COINS
                  </p>
                  <p className="font-display text-lg font-extrabold text-amber-300 sm:text-xl">
                    {goldBalance} Gold Coins
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-[10px] font-extrabold text-amber-300">
                Buy Coins
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-amber-400/15 bg-[#070B14]/75 px-3 py-2">
                <span className="block text-[10px] text-slate-400">Total Purchased</span>
                <strong className="text-amber-200">{totalPurchased} Gold</strong>
              </div>
              <div className="rounded-xl border border-amber-400/15 bg-[#070B14]/75 px-3 py-2">
                <span className="block text-[10px] text-slate-400">Total Spent</span>
                <strong className="text-amber-200">{totalSpent} Gold</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('gold-coins-section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="mt-3.5 w-full rounded-xl bg-gradient-to-r from-[#5a4210] via-[#7b5b16] to-[#5a4210] py-2.5 text-xs font-extrabold text-amber-200 border border-amber-400/35 shadow transition hover:brightness-110"
            >
              Buy Coins
            </button>
          </div>
        </section>
      )}

      {/* 3. Continue Watching History */}
      <section
        id="continue-watching-section"
        className="scroll-mt-24 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue sm:p-6"
      >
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

      {/* Watch Ads & Earn Silver, Buy Gold Coins, and Coin Transaction History */}
      {account?.role === 'user' && (
        <section className="space-y-6">
          {/* Watch Ads & Earn Silver Coins */}
          <div id="silver-coins-section" className="scroll-mt-24">
            <WatchAdEarnCard onCoinsEarned={handleAdCoinsEarned} />
          </div>

          {/* Buy Gold Coins directly inside User Panel */}
          <div
            id="gold-coins-section"
            className="scroll-mt-24 rounded-2xl border border-amber-400/35 bg-[#0B0E17] p-6 shadow-cardBlue"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                  <Coins className="h-5 w-5 text-amber-300" />
                  Buy Gold Coins
                </h2>
                <p className="mt-0.5 text-xs text-[#8496B8]">
                  Select a Gold Coin package to complete your purchase securely
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-[#1C2640] bg-[#030407] p-1">
                <button
                  type="button"
                  onClick={() => setPaymentCountry('IN')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    paymentCountry === 'IN'
                      ? 'bg-[#1558C9] text-white'
                      : 'text-[#94A3C0] hover:text-white'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5 text-amber-300" />
                  India (INR ₹)
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentCountry('LK')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    paymentCountry === 'LK'
                      ? 'bg-[#1558C9] text-white'
                      : 'text-[#94A3C0] hover:text-white'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5 text-amber-300" />
                  Sri Lanka ({sriLankaCurrency})
                </button>
              </div>
            </div>

            {packages.length === 0 ? (
              <p className="mt-4 text-xs text-[#8496B8]">
                No Gold Coin packages are active yet.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {packages.map((pkg) => {
                  const displayPrice =
                    paymentCountry === 'LK'
                      ? sriLankaCurrency === 'USD'
                        ? `$${Number(pkg.priceUsd || pkg.priceInr / 84).toFixed(2)}`
                        : `LKR ${Number(pkg.priceLkr || Math.round(pkg.priceInr * 3.55)).toLocaleString()}`
                      : `₹${Number(pkg.priceInr).toLocaleString()}`;
                  const bonus = Number(pkg.bonusCoins) || 0;
                  const base = Number(pkg.baseCoins) > 0 ? Number(pkg.baseCoins) : Math.max(0, pkg.coins - bonus);
                  const isBestValue = pkg.badge === 'Best Value' || Number(pkg.priceInr) === 119;
                  return (
                    <div
                      key={pkg.id}
                      className={`relative flex flex-col justify-between rounded-2xl border p-5 transition ${
                        isBestValue
                          ? 'border-amber-400/70 bg-gradient-to-b from-amber-400/10 to-[#111624] shadow-lg'
                          : 'border-amber-400/25 bg-[#111624] hover:border-amber-400/50'
                      }`}
                    >
                      {(pkg.badge || isBestValue) && (
                        <span
                          className={`absolute -top-2.5 right-3 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            isBestValue
                              ? 'bg-gradient-to-r from-amber-400 to-[#D4FF24] text-[#030407]'
                              : 'border border-amber-400/40 bg-amber-400/20 text-amber-300'
                          }`}
                        >
                          {isBestValue ? 'Best Value' : pkg.badge}
                        </span>
                      )}
                      <div>
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold uppercase tracking-wider text-amber-200/80">
                            {pkg.name}
                          </p>
                          <span className="font-display text-xl font-extrabold text-white">
                            {displayPrice}
                          </span>
                        </div>
                        <p className="mt-1.5 font-display text-xl font-extrabold text-amber-300">
                          {pkg.coins} Gold Coins
                        </p>
                        <div className="mt-3 space-y-1.5 rounded-xl border border-white/10 bg-[#030407]/50 p-2.5 text-[11px]">
                          <div className="flex items-center justify-between text-[#94A3C0]">
                            <span>Base Coins</span>
                            <span className="font-bold text-white">{base}</span>
                          </div>
                          <div className="flex items-center justify-between text-[#94A3C0]">
                            <span>Bonus Coins</span>
                            <span className={`font-extrabold ${bonus > 0 ? 'text-[#D4FF24]' : 'text-[#64748B]'}`}>
                              {bonus > 0 ? `+${bonus} Bonus` : '0'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 border-t border-white/10 pt-3">
                        <button
                          type="button"
                          disabled={buyingPkgId === pkg.id}
                          onClick={() => handleBuyGoldPackage(pkg)}
                          className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-[#030407] transition hover:brightness-95 disabled:opacity-50"
                        >
                          {buyingPkgId === pkg.id ? 'Preparing...' : 'Buy Now'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <CoinTransactionHistory wallet={wallet} loading={walletLoading} />
        </section>
      )}

      {checkoutData && (
        <CashfreeCheckoutModal
          checkoutData={checkoutData}
          onClose={() => setCheckoutData(null)}
          onPaymentSuccess={handleCheckoutSuccess}
          onOrderUpdated={(updated, bal) => {
            if (updated?.status === 'completed' && bal !== undefined) {
              setAccount((prev) => (prev ? { ...prev, goldBalance: bal, coinBalance: bal } : prev));
            }
          }}
        />
      )}

      {/* Watchlist / Favourites */}
      <section id="favourites-section" className="scroll-mt-24">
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

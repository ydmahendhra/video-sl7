import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Coins,
  CreditCard,
  Globe,
  LogOut,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../api/client';
import CoinTransactionHistory from '../components/CoinTransactionHistory';
import WatchAdEarnCard from '../components/WatchAdEarnCard';
import CashfreeCheckoutModal from '../components/CashfreeCheckoutModal';

const AVATAR_THEMES = [
  'from-[#1045A1] to-[#D4FF24]',
  'from-[#030407] to-[#1558C9]',
  'from-[#1558C9] to-[#3B7BE8]',
  'from-[#0284C7] to-[#D4FF24]',
];

function ArtistApplyBox() {
  const [open, setOpen] = useState(false);
  const [appStatus, setAppStatus] = useState(null);
  const [artistName, setArtistName] = useState('');
  const [bio, setBio] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api
      .getArtistApplication()
      .then((res) => setAppStatus(res?.application || null))
      .catch(() => {});
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setMsg('');
    try {
      const res = await api.applyForArtist({ artistName, bio, portfolioUrl });
      setAppStatus(res?.application || null);
      setOpen(false);
      setMsg('Application submitted! Admin will review your request.');
    } catch (err) {
      setMsg(err.message || 'Failed to submit application');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="artist-apply-light rounded-xl border border-[#1558C9]/35 bg-[#0B1633]/65 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-white">Creator / Artist Program</p>
          <p className="text-[11px] text-[#94A3C0]">
            {appStatus?.status === 'pending'
              ? `Application pending review (${appStatus.artistName})`
              : appStatus?.status === 'rejected'
                ? `Previous request rejected${appStatus.reviewNote ? `: ${appStatus.reviewNote}` : ''}`
                : 'Apply to upload your own Donghua & Movies'}
          </p>
        </div>
        {appStatus?.status !== 'pending' && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-lg border border-[#1558C9]/60 bg-[#1558C9]/20 px-3 py-1.5 text-xs font-bold text-[#6DA2FF] hover:bg-[#1558C9] hover:text-white"
          >
            {open ? 'Close' : 'Apply as Artist'}
          </button>
        )}
      </div>
      {msg && <p className="mt-2 text-xs font-semibold text-[#D4FF24]">{msg}</p>}
      {open && (
        <form onSubmit={handleSubmit} className="mt-3 space-y-2 border-t border-white/10 pt-3">
          <input
            type="text"
            required
            placeholder="Artist / Studio Name"
            value={artistName}
            onChange={(e) => setArtistName(e.target.value)}
            className="w-full rounded-lg border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <input
            type="url"
            placeholder="Portfolio / Channel URL (optional)"
            value={portfolioUrl}
            onChange={(e) => setPortfolioUrl(e.target.value)}
            className="w-full rounded-lg border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <textarea
            rows={2}
            placeholder="Tell us about your Donghua / Anime content..."
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-lg border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#1558C9] py-2 text-xs font-extrabold text-white hover:bg-[#1045A1] disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Artist Application'}
          </button>
        </form>
      )}
    </div>
  );
}

export default function UserPage() {
  const { account, setAccount, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeCoinFocus = searchParams.get('coin');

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
        const [walletRes, pkgRes, cfgRes] = await Promise.all([
          api.getCoinWallet(),
          api.getCoinPackages().catch(() => []),
          api.getPaymentConfig().catch(() => null),
        ]);
        if (!ignore) {
          setWallet(walletRes);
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
    }
  }, [activeCoinFocus, searchParams, walletLoading]);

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

  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 pb-24 pt-6 sm:px-6 sm:pb-12 lg:px-8">
      {message && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {message}
        </div>
      )}

      {/* Main Profile Card */}
      <section className="profile-card-light relative overflow-hidden rounded-3xl border border-[#1558C9]/50 bg-gradient-to-br from-[#040711] via-[#071636] to-[#0B3B99] p-5 shadow-[0_0_40px_rgba(21,88,201,0.22)] sm:p-7">
        <div className="flex items-start gap-4 sm:gap-5">
          {/* Left Avatar Box */}
          <div
            className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border sm:h-24 sm:w-24 ${
              isLight
                ? 'border-[#CBD5E1] bg-[#1D4ED8] text-white shadow-sm'
                : 'border-[#3B82F6]/45 bg-gradient-to-br from-[#0B2252] to-[#06122E] text-white shadow-[0_0_20px_rgba(21,88,201,0.35)]'
            }`}
          >
            <User className="h-10 w-10 sm:h-12 sm:w-12" style={{ color: '#FFFFFF' }} />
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

            {(account?.role === 'user' || account?.role === 'artist') && (
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('silver-coins-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold transition hover:brightness-95 ${
                    isLight
                      ? 'border-[#CBD5E1] bg-[#F1F5F9] text-[#0F172A]'
                      : 'border-slate-200/60 bg-gradient-to-r from-slate-600/45 via-slate-300/35 to-slate-500/45 text-white shadow-[0_0_14px_rgba(226,232,240,0.25)]'
                  }`}
                >
                  <Sparkles className={`h-3.5 w-3.5 ${isLight ? 'text-[#475569]' : 'text-slate-100'}`} />
                  <span>{silverBalance} Silver Coins</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('gold-coins-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold transition hover:brightness-95 ${
                    isLight
                      ? 'border-amber-400 bg-amber-50 text-[#92400E]'
                      : 'border-amber-400/70 bg-gradient-to-r from-amber-700/45 via-amber-500/35 to-amber-700/45 text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.3)]'
                  }`}
                >
                  <Sparkles className={`h-3.5 w-3.5 ${isLight ? 'text-[#92400E]' : 'text-amber-300'}`} />
                  <span>{goldBalance} Gold Coins</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Inner Wallet & Primary Actions Container */}
        <div className="profile-inner-light mt-6 space-y-3 rounded-2xl border border-white/10 bg-[#050B1A]/55 p-4 backdrop-blur-sm">
          {(account?.role === 'user' || account?.role === 'artist') && (
            <>
              <div className="profile-card-light flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#1B3363]/55 px-4 py-3">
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

          {account?.role === 'artist' && (
            <Link
              to="/artist"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4FF24]/50 bg-[#D4FF24]/15 py-3 text-sm font-extrabold text-[#D4FF24] transition hover:bg-[#D4FF24]/25"
            >
              <Sparkles className="h-4 w-4" />
              <span>Open Artist Studio Dashboard</span>
            </Link>
          )}

          {account?.role === 'user' && (
            <ArtistApplyBox />
          )}

          <button
            type="button"
            onClick={handleLogout}
            style={{ color: '#FFFFFF' }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] py-3 text-sm font-extrabold text-white shadow-[0_0_16px_rgba(220,38,38,0.28)] transition hover:bg-[#B91C1C]"
          >
            <LogOut className="h-4 w-4" style={{ color: '#FFFFFF' }} />
            <span>Logout</span>
          </button>
        </div>
      </section>

      {/* 2. Side-by-Side Silver Coins & Gold Coins Cards */}
      {account?.role === 'user' && (
        <section className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
          {/* Silver Coins Card */}
          <div className="silver-card-light relative rounded-2xl border border-slate-300/45 bg-gradient-to-br from-[#1b2232] via-[#2b3446] to-[#111624] p-4 shadow-lg sm:p-5">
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
          <div className="gold-card-light relative rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#1a150b] via-[#231b0b] to-[#0B0E17] p-4 shadow-lg sm:p-5">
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
              className={`mt-3.5 w-full rounded-xl py-2.5 text-xs font-extrabold border shadow transition hover:brightness-95 ${
                isLight
                  ? 'bg-amber-400 text-[#0F172A] border-amber-500'
                  : 'bg-gradient-to-r from-[#5a4210] via-[#7b5b16] to-[#5a4210] text-amber-200 border-amber-400/35'
              }`}
            >
              Buy Coins
            </button>
          </div>
        </section>
      )}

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
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#1558C9] px-3 py-1.5 text-xs font-bold text-white">
                  <CreditCard className="h-3.5 w-3.5 text-amber-300" />
                  India (INR ₹)
                </span>
              </div>
            </div>

            {packages.length === 0 ? (
              <p className="mt-4 text-xs text-[#8496B8]">
                No Gold Coin packages are active yet.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {packages.map((pkg) => {
                  const displayPrice = `₹${Number(pkg.priceInr).toLocaleString()}`;
                  const bonus = Number(pkg.bonusCoins) || 0;
                  const base = Number(pkg.baseCoins) > 0 ? Number(pkg.baseCoins) : Math.max(0, pkg.coins - bonus);
                  const silverTotal = Number(pkg.silverCoins) || 0;
                  const silverBase = Number(pkg.baseSilverCoins) > 0 ? Number(pkg.baseSilverCoins) : silverTotal;
                  const silverBonus = Number(pkg.bonusSilverCoins) || 0;
                  const hasAdFree = Boolean(pkg.adFree || pkg.adFreeEnabled || Number(pkg.adFreeDays) > 0);
                  const adFreeDays = Number(pkg.adFreeDays) > 0 ? Number(pkg.adFreeDays) : 30;
                  const isBestValue = pkg.badge === 'Best Value' || pkg.badge === 'TOP PICK';
                  return (
                    <div
                      key={pkg.id}
                      className={`relative flex flex-col justify-between rounded-2xl border p-5 transition ${
                        isLight
                          ? isBestValue
                            ? 'border-[#F59E0B] bg-[#FFFBEB] shadow-sm'
                            : 'border-[#E2E8F0] bg-[#FFFFFF] shadow-sm hover:border-[#CBD5E1]'
                          : isBestValue
                            ? 'border-amber-400/70 bg-gradient-to-b from-amber-400/10 to-[#111624] shadow-lg'
                            : 'border-amber-400/25 bg-[#111624] hover:border-amber-400/50'
                      }`}
                    >
                      {(pkg.badge || isBestValue) && (
                        <span
                          className={`absolute -top-2.5 right-3 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            isLight
                              ? isBestValue
                                ? 'bg-amber-400 text-[#0F172A] shadow-sm'
                                : 'border border-[#F59E0B]/50 bg-[#FEF3C7] text-[#92400E]'
                              : isBestValue
                                ? 'bg-gradient-to-r from-amber-400 to-[#D4FF24] text-[#030407]'
                                : 'border border-amber-400/40 bg-amber-400/20 text-amber-300'
                          }`}
                        >
                          {pkg.badge || 'Best Value'}
                        </span>
                      )}
                      <div>
                        <div className="flex items-center justify-between">
                          <p
                            className={`text-xs font-bold uppercase tracking-wider ${
                              isLight ? 'text-[#92400E]' : 'text-amber-200/80'
                            }`}
                          >
                            {pkg.name}
                          </p>
                          <span
                            className={`font-display text-xl font-extrabold ${
                              isLight ? 'text-[#0F172A]' : 'text-white'
                            }`}
                          >
                            {displayPrice}
                          </span>
                        </div>
                        <p
                          className={`mt-1.5 font-display text-xl font-extrabold ${
                            isLight ? 'text-[#854D0E]' : 'text-amber-300'
                          }`}
                        >
                          {pkg.coins} Gold Coins
                          {silverTotal > 0 && (
                            <span
                              className={`text-base font-bold ${
                                isLight ? 'text-[#334155]' : 'text-slate-200'
                              }`}
                            >
                              {' '}
                              + {silverTotal} Silver Coins
                            </span>
                          )}
                        </p>
                        <div
                          className={`mt-3 space-y-1.5 rounded-xl border p-2.5 text-[11px] ${
                            isLight
                              ? 'border-[#E2E8F0] bg-[#F8FAFC]'
                              : 'border-white/10 bg-[#030407]/50'
                          }`}
                        >
                          <div
                            className={`flex items-center justify-between ${
                              isLight ? 'text-[#475569]' : 'text-[#94A3C0]'
                            }`}
                          >
                            <span>{silverTotal > 0 ? 'Base Gold Coins' : 'Base Coins'}</span>
                            <span className={`font-bold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                              {base}
                            </span>
                          </div>
                          <div
                            className={`flex items-center justify-between ${
                              isLight ? 'text-[#475569]' : 'text-[#94A3C0]'
                            }`}
                          >
                            <span>{silverTotal > 0 ? 'Bonus Gold Coins' : 'Bonus Coins'}</span>
                            <span
                              className={`font-extrabold ${
                                bonus > 0
                                  ? isLight
                                    ? 'text-[#047857]'
                                    : 'text-[#D4FF24]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {bonus > 0 ? `+${bonus} Bonus` : '0'}
                            </span>
                          </div>
                          {silverTotal > 0 && (
                            <>
                              <div
                                className={`flex items-center justify-between border-t pt-1.5 ${
                                  isLight
                                    ? 'border-[#E2E8F0] text-[#475569]'
                                    : 'border-white/10 text-[#94A3C0]'
                                }`}
                              >
                                <span>{silverBonus > 0 ? 'Base Silver Coins' : 'Silver Coins'}</span>
                                <span
                                  className={`font-bold ${
                                    isLight ? 'text-[#334155]' : 'text-slate-200'
                                  }`}
                                >
                                  {silverBase}
                                </span>
                              </div>
                              {silverBonus > 0 && (
                                <div
                                  className={`flex items-center justify-between ${
                                    isLight ? 'text-[#475569]' : 'text-[#94A3C0]'
                                  }`}
                                >
                                  <span>Bonus Silver Coins</span>
                                  <span
                                    className={`font-extrabold ${
                                      isLight ? 'text-[#047857]' : 'text-[#D4FF24]'
                                    }`}
                                  >
                                    +{silverBonus} Bonus
                                  </span>
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {/* Dedicated Ad Blocker Benefit Row */}
                        <div
                          className={`mt-2.5 flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] ${
                            hasAdFree
                              ? isLight
                                ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
                                : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                              : isLight
                                ? 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'
                                : 'border-white/10 bg-[#030407]/40 text-[#94A3C0]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 font-bold">
                            <ShieldCheck
                              className={`h-4 w-4 shrink-0 ${
                                hasAdFree
                                  ? isLight
                                    ? 'text-[#166534]'
                                    : 'text-emerald-400'
                                  : isLight
                                    ? 'text-[#475569]'
                                    : 'text-slate-500'
                              }`}
                            />
                            Ad Blocker
                          </span>
                          {hasAdFree ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                                isLight
                                  ? 'border-[#86EFAC] bg-white/80 text-[#166534]'
                                  : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              ✅ {adFreeDays} Days Ad-Free
                            </span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                isLight ? 'text-[#B91C1C]' : 'text-[#64748B]'
                              }`}
                            >
                              ❌ Not Included
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={`mt-4 border-t pt-3 ${
                          isLight ? 'border-[#E2E8F0]' : 'border-white/10'
                        }`}
                      >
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
    </main>
  );
}

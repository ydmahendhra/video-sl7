import { getHostedTestLink, hostedTestPackages, useHostedLinkTestMode } from '../utils/hostedLinkTest';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  CreditCard,
  Globe,
  Lock,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import CashfreeCheckoutModal from '../components/CashfreeCheckoutModal';

function detectDefaultCountry() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.toLowerCase().includes('colombo')) return 'LK';
  } catch {
    // ignore
  }
  return 'IN';
}

export default function CoinPurchasePage() {
  const { account, setAccount, refreshAuth, hasAdFreeAccess } = useAuth();
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const testMode = useHostedLinkTestMode();

  const [livePackages, setPackages] = useState([]);
  const packages = testMode ? hostedTestPackages : livePackages;
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedPkg, setSelectedPkg] = useState(null);
  const [paymentCountry, setPaymentCountry] = useState(() => detectDefaultCountry());
  const [submitting, setSubmitting] = useState(false);
  const [checkoutData, setCheckoutData] = useState(null);
  const [successBanner, setSuccessBanner] = useState('');
  const [error, setError] = useState(() => {
    if (searchParams.get('payment') === 'failed') {
      return searchParams.get('reason') || 'Payment was not completed. No coins were credited.';
    }
    return '';
  });

  useEffect(() => {
    setCheckoutData(null);
    setSuccessBanner('');
    if (testMode) {
      setPaymentCountry('IN');
      setSelectedPkg(hostedTestPackages[1]);
      setLoading(false);
      setError('');
      return;
    }
    setLoading(true);
    setSelectedPkg(null);
    let ignore = false;
    Promise.all([api.getCoinPackages(), api.getPaymentConfig().catch(() => null)])
      .then(([list, cfg]) => {
        if (ignore) return;
        if (Array.isArray(list)) {
          setPackages(list);
          setSelectedPkg((prev) => prev || list[2] || list[0] || null);
        }
        if (cfg) {
          setPaymentConfig(cfg);
          setPaymentCountry((prev) => {
            if (prev === 'LK' && cfg.sriLankaEnabled === false && cfg.indiaEnabled !== false) return 'IN';
            if (prev === 'IN' && cfg.indiaEnabled === false && cfg.sriLankaEnabled !== false) return 'LK';
            return prev;
          });
        }
      })
      .catch((err) => {
        if (!ignore) setError(err.message || 'Unable to load coin packages.');
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [testMode]);

  const sriLankaCurrency = paymentConfig?.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD';

  function formatPkgPrice(pkg) {
    if (!pkg) return '';
    if (paymentCountry === 'LK') {
      if (sriLankaCurrency === 'USD') {
        return `$${Number(pkg.priceUsd || pkg.priceInr / 84).toFixed(2)}`;
      }
      return `LKR ${Number(pkg.priceLkr || Math.round(pkg.priceInr * 3.55)).toLocaleString()}`;
    }
    return `₹${Number(pkg.priceInr).toLocaleString()}`;
  }

  function formatPerCoin(pkg) {
    if (!pkg) return '';
    if (paymentCountry === 'LK') {
      if (sriLankaCurrency === 'USD') {
        return `$${((pkg.priceUsd || pkg.priceInr / 84) / pkg.coins).toFixed(3)} / coin`;
      }
      return `LKR ${((pkg.priceLkr || pkg.priceInr * 3.55) / pkg.coins).toFixed(2)} / coin`;
    }
    return `₹${(pkg.priceInr / pkg.coins).toFixed(2)} / coin`;
  }

  async function handleStartAirpayCheckout(pkgOverride = null) {
    const pkg = pkgOverride || selectedPkg;
    if (!pkg || testMode || String(pkg.id).startsWith('test-')) return;
    if (pkgOverride) setSelectedPkg(pkgOverride);

    if (!account) {
      navigate('/login', { state: { from: '/coins' } });
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccessBanner('');
    try {
      const res = await api.createCoinOrder({ packageId: pkg.id, paymentCountry });
      setCheckoutData(res);
    } catch (err) {
      setError(err.message || 'Unable to create payment order.');
    } finally {
      setSubmitting(false);
    }
  }

  const handlePaymentSuccess = useCallback(
    (completedOrder, newBalance) => {
      setAccount((prev) =>
        prev
          ? {
              ...prev,
              coinBalance: newBalance ?? (prev.coinBalance || 0) + (completedOrder.goldCoins ?? completedOrder.coins ?? 0),
              goldBalance: newBalance ?? (prev.goldBalance || 0) + (completedOrder.goldCoins ?? completedOrder.coins ?? 0),
              silverBalance: (prev.silverBalance || 0) + (completedOrder.silverCoins || 0),
              totalCoinsPurchased: (prev.totalCoinsPurchased || 0) + (completedOrder.goldCoins ?? completedOrder.coins ?? 0),
              ...(completedOrder.adFree ? { hasAdFreeAccess: true } : {}),
            }
          : prev
      );
      void refreshAuth();
      const parts = [];
      if ((completedOrder.goldCoins ?? completedOrder.coins) > 0) {
        parts.push(`+${completedOrder.goldCoins ?? completedOrder.coins} Gold Coins`);
      }
      if ((completedOrder.silverCoins || 0) > 0) {
        parts.push(`+${completedOrder.silverCoins} Silver Coins`);
      }
      if (completedOrder.adFree) {
        parts.push(`${completedOrder.adFreeDays || 30} Days Ad-Free Access`);
      }
      setSuccessBanner(`Payment Successful! ${parts.join(' • ')} activated.`);
      setTimeout(() => {
        setCheckoutData(null);
        navigate('/wallet');
      }, 1600);
    },
    [navigate, refreshAuth, setAccount]
  );

  const handleOrderUpdated = useCallback(
    (updatedOrder, newBalance) => {
      if (updatedOrder?.status === 'completed' && newBalance !== undefined) {
        setAccount((prev) => (prev ? { ...prev, coinBalance: newBalance } : prev));
      }
    },
    [setAccount]
  );

  return (
    <main className="coin-shop mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Header Banner */}
      <section className="coin-store-banner relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#030407] via-[#0E1E3F] to-[#1558C9] p-6 text-white shadow-blueGlow sm:p-10">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Donghua Tamil Gold Coin Store
            </span>
            <h1 className="mt-3 font-display text-3xl font-extrabold sm:text-4xl">
              Buy Gold Coins
            </h1>
            <p className="mt-2 max-w-xl text-sm text-blue-100">
              Select a Gold Coin package, complete your payment securely, and unlock Premium Donghua
              episodes.
            </p>
          </div>

          {account && account.role !== 'admin' ? (
            <Link
              to="/wallet"
              className="inline-flex items-center gap-3 rounded-2xl border border-white/20 bg-white/10 px-5 py-3.5 transition hover:bg-white/20"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4FF24]/15 text-[#D4FF24]">
                <Wallet className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-200">
                  Current Balance
                </p>
                <p className="font-display text-xl font-extrabold text-white">
                  {account.goldBalance ?? account.coinBalance ?? 0} Gold • {account.silverBalance ?? 0} Silver
                </p>
                {hasAdFreeAccess && (
                  <p className="mt-0.5 text-[11px] font-bold text-[#D4FF24]">
                    Ad-Free Active ({account.adFreeSubscription?.remainingDays || 30}d left)
                  </p>
                )}
              </div>
            </Link>
          ) : (
            !account && (
              <Link
                to="/login"
                state={{ from: '/coins' }}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-extrabold text-[#030407] shadow-md hover:bg-[#1558C9]/20"
              >
                Sign In to Purchase Coins
              </Link>
            )
          )}
        </div>
      </section>

      {successBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          {successBanner}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {testMode && (
        <p className="rounded-xl border border-amber-400/30 bg-[#111624] p-3 text-sm text-amber-200">
          Sandbox checkout · no real payment, coins or ad-free credit. <Link className="underline" to="/coins?testLinks=0">Exit sandbox</Link>
        </p>
      )}

      {/* Coin Packages Grid */}
      <section>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              Select a Coin Package
            </h2>
            <p className="mt-0.5 text-xs text-[#8496B8]">
              India — INR ₹
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[#1C2640] bg-[#0B0E17] p-1">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1558C9] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm">
              <CreditCard className="h-3.5 w-3.5 text-[#D4FF24]" />
              India (INR ₹)
            </span>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-72 rounded-2xl skeleton-shimmer" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {packages.map((pkg) => {
              const isSelected = selectedPkg?.id === pkg.id;
              const testLink = testMode ? getHostedTestLink(pkg.priceInr) : null;
              const bonus = Number(pkg.bonusCoins) || 0;
              const base = Number(pkg.baseCoins) > 0 ? Number(pkg.baseCoins) : Math.max(0, pkg.coins - bonus);
              const silverTotal = Number(pkg.silverCoins) || 0;
              const silverBase = Number(pkg.baseSilverCoins) > 0 ? Number(pkg.baseSilverCoins) : silverTotal;
              const silverBonus = Number(pkg.bonusSilverCoins) || 0;
              const isTopPick =
                String(pkg.badge || '').toUpperCase().includes('TOP PICK') ||
                Number(pkg.priceInr) === 69;
              const hasAdFree = Boolean(pkg.adFree || pkg.adFreeEnabled || Number(pkg.adFreeDays) > 0);
              const adFreeDays = Number(pkg.adFreeDays) > 0 ? Number(pkg.adFreeDays) : 30;
              return (
                <div
                  key={pkg.id}
                  onClick={() => setSelectedPkg(pkg)}
                  className={`relative flex cursor-pointer flex-col justify-between rounded-2xl border p-6 transition ${
                    isLight
                      ? isSelected
                        ? 'border-[#F59E0B] bg-[#FFFBEB] ring-2 ring-[#F59E0B]/40 shadow-sm'
                        : isTopPick
                          ? 'border-[#F59E0B] bg-[#FFFBEB] shadow-sm hover:border-[#D97706]'
                          : 'border-[#E2E8F0] bg-[#FFFFFF] shadow-sm hover:border-[#CBD5E1]'
                      : isSelected
                        ? 'border-amber-400 bg-gradient-to-b from-amber-400/15 to-[#0B0E17] ring-2 ring-amber-400/40 shadow-lg'
                        : isTopPick
                          ? 'border-[#D4FF24]/60 bg-gradient-to-b from-[#1558C9]/15 to-[#0B0E17] shadow-cardBlue hover:border-[#D4FF24]'
                          : 'border-[#1C2640] bg-[#0B0E17] shadow-cardBlue hover:border-amber-400/50'
                  }`}
                >
                  {/* Top Badges — never overlap, supports multiple badges simultaneously */}
                  {(pkg.badge || hasAdFree) && (
                    <div className="mb-3 flex flex-wrap items-center justify-end gap-1.5">
                      {pkg.badge && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                            isLight
                              ? isTopPick
                                ? 'bg-amber-400 text-[#0F172A] shadow-sm'
                                : 'border border-[#F59E0B]/50 bg-[#FEF3C7] text-[#92400E]'
                              : isTopPick
                                ? 'bg-gradient-to-r from-amber-400 to-[#D4FF24] text-[#030407] shadow'
                                : 'border border-amber-400/50 bg-amber-400/20 text-amber-300 shadow'
                          }`}
                        >
                          {pkg.badge}
                        </span>
                      )}
                      {hasAdFree && !String(pkg.badge || '').toUpperCase().includes('AD-FREE') && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                            isLight
                              ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
                              : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300 shadow'
                          }`}
                        >
                          <ShieldCheck className="h-3 w-3" />
                          {pkg.adFreeDays || 30}-DAY AD-FREE
                        </span>
                      )}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <div
                        className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${
                          isLight
                            ? 'border-[#F59E0B]/40 bg-[#FEF3C7] text-[#92400E]'
                            : 'border-amber-400/35 bg-gradient-to-br from-amber-400/20 to-[#030407] text-amber-300 shadow-md'
                        }`}
                      >
                        <Coins className="h-6 w-6" />
                      </div>
                      <span
                        className={`font-display text-3xl font-extrabold ${
                          isLight ? 'text-[#0F172A]' : 'text-white'
                        }`}
                      >
                        {formatPkgPrice(pkg)}
                      </span>
                    </div>

                    <h3
                      className={`mt-4 font-display text-2xl font-extrabold ${
                        isLight ? 'text-[#92400E]' : 'text-amber-300'
                      }`}
                    >
                      {pkg.name}
                    </h3>

                    {hasAdFree ? (
                      <div
                        className={`mt-2.5 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold ${
                          isLight
                            ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
                            : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        <ShieldCheck
                          className={`h-4 w-4 shrink-0 ${
                            isLight ? 'text-[#166534]' : 'text-emerald-400'
                          }`}
                        />
                        <span>{pkg.adFreeDays || 30} Days Website-Wide Ad-Free Access</span>
                      </div>
                    ) : (
                      <div
                        className={`mt-2.5 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          isLight
                            ? 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'
                            : 'border-[#1C2640] bg-[#030407]/50 text-[#64748B]'
                        }`}
                      >
                        <span>Standard Ad-Supported Access (No Ad-Free)</span>
                      </div>
                    )}

                    <div
                      className={`mt-4 space-y-2 rounded-xl border p-3 text-xs ${
                        isLight
                          ? 'border-[#E2E8F0] bg-[#F8FAFC]'
                          : 'border-white/10 bg-[#030407]/60'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between ${
                          isLight ? 'text-[#475569]' : 'text-[#94A3C0]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Coins className={`h-3.5 w-3.5 ${isLight ? 'text-[#854D0E]' : 'text-amber-400'}`} />
                          Base Gold Coins
                        </span>
                        <span className={`font-bold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                          {base}
                        </span>
                      </div>
                      <div
                        className={`flex items-center justify-between ${
                          isLight ? 'text-[#475569]' : 'text-[#94A3C0]'
                        }`}
                      >
                        <span>Bonus Gold Coins</span>
                        <span
                          className={`font-extrabold ${
                            bonus > 0
                              ? isLight
                                ? 'text-[#047857]'
                                : 'text-[#D4FF24]'
                              : 'text-[#64748B]'
                          }`}
                        >
                          {bonus > 0 ? `+${bonus}` : '0'}
                        </span>
                      </div>
                      <div
                        className={`flex items-center justify-between border-t pt-2 font-bold ${
                          isLight ? 'border-[#E2E8F0]' : 'border-white/10'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            isLight ? 'text-[#854D0E]' : 'text-amber-200'
                          }`}
                        >
                          <Coins className={`h-3.5 w-3.5 ${isLight ? 'text-[#854D0E]' : 'text-amber-300'}`} />
                          Total Gold Coins
                        </span>
                        <span className={isLight ? 'text-[#854D0E]' : 'text-amber-300'}>
                          {pkg.coins} Gold
                        </span>
                      </div>

                      {silverTotal > 0 ? (
                        <>
                          <div
                            className={`flex items-center justify-between border-t pt-2 ${
                              isLight
                                ? 'border-[#E2E8F0] text-[#475569]'
                                : 'border-white/10 text-[#94A3C0]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Coins className={`h-3.5 w-3.5 ${isLight ? 'text-[#475569]' : 'text-slate-300'}`} />
                              Base Silver Coins
                            </span>
                            <span className={`font-bold ${isLight ? 'text-[#334155]' : 'text-slate-200'}`}>
                              {silverBase}
                            </span>
                          </div>
                          <div
                            className={`flex items-center justify-between ${
                              isLight ? 'text-[#475569]' : 'text-[#94A3C0]'
                            }`}
                          >
                            <span>Bonus Silver Coins</span>
                            <span
                              className={`font-extrabold ${
                                silverBonus > 0
                                  ? isLight
                                    ? 'text-[#047857]'
                                    : 'text-[#D4FF24]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {silverBonus > 0 ? `+${silverBonus}` : '0'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between font-bold">
                            <span
                              className={`inline-flex items-center gap-1.5 ${
                                isLight ? 'text-[#334155]' : 'text-slate-200'
                              }`}
                            >
                              <Coins className={`h-3.5 w-3.5 ${isLight ? 'text-[#334155]' : 'text-slate-200'}`} />
                              Total Silver Coins
                            </span>
                            <span className={isLight ? 'text-[#334155]' : 'text-white'}>
                              {silverTotal} Silver
                            </span>
                          </div>
                        </>
                      ) : (
                        <div
                          className={`flex items-center justify-between border-t pt-2 text-[#64748B] ${
                            isLight ? 'border-[#E2E8F0]' : 'border-white/10'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Coins className="h-3.5 w-3.5 text-slate-500" />
                            Silver Coins
                          </span>
                          <span>0</span>
                        </div>
                      )}
                    </div>

                    {/* Dedicated Ad Blocker Benefit Row */}
                    <div
                      className={`mt-3 flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${
                        hasAdFree
                          ? isLight
                            ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
                            : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                          : isLight
                            ? 'border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]'
                            : 'border-white/10 bg-[#030407]/50 text-[#94A3C0]'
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
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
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

                  <div className="mt-5">
                    {testMode ? (
                      testLink ? <a href={testLink} rel="noreferrer" onClick={(e) => e.stopPropagation()}
                        className="block w-full rounded-xl bg-amber-400 py-3 text-center text-xs font-extrabold text-[#030407] hover:brightness-95">Buy Now</a>
                      : <p className="text-xs text-amber-200">Link unavailable</p>
                    ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartAirpayCheckout(pkg);
                      }}
                      className={`w-full rounded-xl py-3 text-xs font-extrabold transition ${
                        isSelected || isTopPick
                          ? 'bg-amber-400 text-[#030407] hover:brightness-95'
                          : 'bg-[#1558C9] text-white hover:bg-[#1045A1]'
                      }`}
                    >
                      {submitting && isSelected ? 'Processing Payment...' : 'Buy Now'}
                    </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Checkout Summary Card */}
      {selectedPkg && (
        <section className="rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] p-6 shadow-cardBlue sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1558C9]/20 text-[#D4FF24]">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Payment Details ({paymentCountry === 'LK' ? 'Sri Lanka' : 'India'})
                  </h2>
                  <p className="text-xs text-[#8496B8]">
                    Fast and secure Gold Coin checkout
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-[#1C2640] bg-[#111624] p-5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3C0]">Selected Package</span>
                  <span className="font-bold text-white">{selectedPkg.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3C0]">Total Gold Coins</span>
                  <span className="inline-flex items-center gap-1 font-extrabold text-amber-300">
                    <Coins className="h-4 w-4 text-amber-300" />+{selectedPkg.coins} Gold Coins
                    {Number(selectedPkg.bonusCoins) > 0 && (
                      <span className="ml-1 rounded bg-[#D4FF24]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#D4FF24]">
                        +{selectedPkg.bonusCoins} Bonus
                      </span>
                    )}
                  </span>
                </div>
                {!testMode && account && account.role !== 'admin' && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3C0]">Wallet After Verification</span>
                    <span className="font-bold text-white">
                      {account.coinBalance ?? 0} →{' '}
                      <span className="text-emerald-400">
                        {(account.coinBalance ?? 0) + selectedPkg.coins} Coins
                      </span>
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#1558C9]/35 pt-3">
                  <span className="font-semibold text-white">Total Payable</span>
                  <span className="font-display text-2xl font-extrabold text-[#D4FF24]">
                    {formatPkgPrice(selectedPkg)}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 p-4 text-xs text-[#CBD5E8]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <p>
                  {testMode ? 'Sandbox payments do not credit your wallet.' : 'All payments are verified securely before Gold Coins are credited to your wallet.'}
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[#1C2640] bg-[#111624] p-5 lg:col-span-5">
              <div>
                <h3 className="font-display text-sm font-bold text-white">Payment Summary</h3>
                <p className="mt-1 text-xs text-[#8496B8]">
                  {paymentCountry === 'LK'
                    ? 'International cards & supported methods'
                    : 'UPI, Debit/Credit Cards, NetBanking & Wallets'}
                </p>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#1558C9] bg-[#0B0E17] px-4 py-3 text-xs font-bold text-white">
                    <span className="inline-flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-amber-300" />
                      Secure Online Payment
                    </span>
                    <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-[10px] text-[#6DA2FF]">
                      {testMode ? 'Sandbox' : paymentConfig?.razorpayConfigured && paymentConfig.indiaEnabled ? 'Ready' : 'Unavailable'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5">
                {testMode ? (
                  getHostedTestLink(selectedPkg.priceInr) ? <a href={getHostedTestLink(selectedPkg.priceInr)} rel="noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-extrabold text-[#030407] hover:brightness-95">
                    <CreditCard className="h-4 w-4" /> Pay Now — {formatPkgPrice(selectedPkg)}
                  </a> : <p className="text-xs text-amber-200">Link unavailable</p>
                ) : !account ? (
                  <Link
                    to="/login"
                    state={{ from: '/coins' }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1558C9] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#1045A1]"
                  >
                    <Lock className="h-4 w-4" />
                    Sign In to Buy Gold Coins
                  </Link>
                ) : account.role === 'admin' ? (
                  <p className="rounded-xl border border-[#1558C9]/35 bg-[#0B0E17] p-3 text-center text-xs font-semibold text-[#94A3C0]">
                    Admin accounts already have unrestricted episode access.
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleStartAirpayCheckout()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95 disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    {submitting
                      ? 'Processing Payment...'
                      : `Pay Now — ${formatPkgPrice(selectedPkg)} (${selectedPkg.coins} Gold Coins)`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Payment Modal */}
      {!testMode && checkoutData && (
        <CashfreeCheckoutModal
          checkoutData={checkoutData}
          onClose={() => setCheckoutData(null)}
          onPaymentSuccess={handlePaymentSuccess}
          onOrderUpdated={handleOrderUpdated}
        />
      )}
    </main>
  );
}

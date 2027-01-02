import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Coins, ShoppingBag, Sparkles, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import CoinTransactionHistory from '../components/CoinTransactionHistory';
import WatchAdEarnCard from '../components/WatchAdEarnCard';
import { hostedPaymentReturn, clearHostedCheckout, regularPaymentReturn, clearRegularCheckout } from '../utils/hostedPayment';

export default function CoinWalletPage() {
  const { account, setAccount, adEligibility } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paymentNotice, setPaymentNotice] = useState('');

  const orderId = searchParams.get('order_id') || searchParams.get('razorpay_payment_link_reference_id') || regularPaymentReturn(account?.id);
  useEffect(() => {
    if (!account?.id) return;
    let ignore = false, busy = false, pending = account.role === 'user', lastRecovery = 0;
    let orderChecked = false;
    let checkingOrder = Boolean(orderId);
    const refresh = async () => {
      if (ignore || busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        // On return from a hosted payment page, recover a verified capture on
        // the server before displaying the wallet. Never credit from query params.
        if (pending && Date.now() - lastRecovery >= 10000) {
          lastRecovery = Date.now();
          try {
            const recovered = await api.recoverLiveGoldPayment(hostedPaymentReturn(account.id));
            pending = recovered?.pending === true;
            if (recovered?.completed && !ignore) {
              clearHostedCheckout(account.id, recovered.orderId);
              setPaymentNotice('Payment verified! Your wallet and plan benefits have been updated.');
            }
          } catch { /* retry temporary recovery failures */ }
        }
        if (orderId && checkingOrder && !ignore) {
          try {
            let statusRes;
            for (let attempt = 0; attempt < 4 && !ignore; attempt++) {
              statusRes = await api.getCoinOrderStatus(orderId);
              if (!['pending', 'processing'].includes(statusRes?.order?.status) || attempt === 3) break;
              await new Promise(resolve => setTimeout(resolve, 2000));
            }
            if (!ignore && statusRes?.order?.status === 'completed') {
              orderChecked = true;
              checkingOrder = false;
              const order = statusRes.order;
              clearRegularCheckout(account.id, order.orderId);
              setPaymentNotice(`Payment verified! +${order.goldCoins ?? order.coins} Gold${order.silverCoins > 0 ? ` · +${order.silverCoins} Silver` : ''}${order.adFree ? ` · ${order.adFreeDays || 30} days Ad-Free` : ''}`);
            } else if (!ignore) {
              const state = statusRes?.order?.status;
              // Keep checking delayed captures; stop for a confirmed failure
              // or cancellation, not merely an unfinished callback.
              if (state === 'failed' || state === 'cancelled' || state === 'expired') {
                orderChecked = true; checkingOrder = false;
                clearRegularCheckout(account.id, statusRes.order.orderId);
              }
              setPaymentNotice('Payment not confirmed yet. Check your wallet before trying again.');
            }
          } catch {
            if (!ignore) setPaymentNotice('Unable to confirm payment. Check your wallet before trying again.');
          }
        }
        const fresh = await api.getCoinWallet();
        if (!ignore) {
          setWallet(fresh);
          setAccount(prev => prev?.id === account.id && fresh.role === 'user' ? {
            ...prev, goldBalance: fresh.goldBalance, coinBalance: fresh.coinBalance, silverBalance: fresh.silverBalance,
            totalGoldPurchased: fresh.totalGoldPurchased, totalSilverEarned: fresh.totalSilverEarned,
            hasAdFreeAccess: fresh.hasAdFreeAccess, adFreeSubscription: fresh.adFreeSubscription,
          } : prev);
          if (orderId && orderChecked) setSearchParams({}, { replace: true });
        }
      } catch { /* retry on focus or while payment recovery is pending */ }
      finally { busy = false; if (!ignore) setLoading(false); }
    };
    const onReturn = () => { pending = account.role === 'user'; void refresh(); };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    void refresh();
    const poll = setInterval(() => { if (pending || checkingOrder) void refresh(); }, 15000);
    const stop = setTimeout(() => clearInterval(poll), 180000);
    return () => {
      ignore = true;
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
      clearInterval(poll);
      clearTimeout(stop);
    };
  }, [orderId, account?.id, account?.role, setSearchParams, setAccount]);

  const silverBalance = wallet?.silverBalance ?? account?.silverBalance ?? 0;
  const totalSilverEarned = wallet?.totalSilverEarned ?? account?.totalSilverEarned ?? 0;
  const totalSilverSpent = wallet?.totalSilverSpent ?? account?.totalSilverSpent ?? 0;
  const goldBalance = wallet?.goldBalance ?? wallet?.coinBalance ?? account?.goldBalance ?? account?.coinBalance ?? 0;
  const totalGoldPurchased = wallet?.totalGoldPurchased ?? wallet?.totalCoinsPurchased ?? account?.totalGoldPurchased ?? 0;
  const totalGoldSpent = wallet?.totalGoldSpent ?? wallet?.totalCoinsSpent ?? account?.totalGoldSpent ?? 0;

  async function handleAdCoinsEarned(res) {
    // Use the server-confirmed balance immediately, even if wallet refresh fails.
    setWallet(prev => prev ? {
      ...prev,
      silverBalance: res.silverBalance,
      totalSilverEarned: res.totalSilverEarned,
      transactions: res.transaction
        ? [res.transaction, ...(prev.transactions || []).filter(tx => tx.id !== res.transaction.id)].slice(0, 80)
        : prev.transactions,
    } : prev);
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

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/user"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6DA2FF] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Profile
        </Link>
        <Link
          to="/coins"
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#1045A1] to-[#1558C9] px-5 py-2.5 text-xs font-extrabold text-white shadow-blueGlow transition hover:brightness-110"
        >
          <ShoppingBag className="h-4 w-4" />
          Buy Coin Packages
        </Link>
      </div>

      {paymentNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          {paymentNotice}
        </div>
      )}

      {/* Dual Coin Wallet Hero */}
      <section className="profile-card-light rounded-3xl border border-[#1558C9]/35 bg-gradient-to-r from-[#030407] via-[#0B2C66] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D4FF24]/45 bg-[#D4FF24]/15 text-[#D4FF24] shadow-lg">
              <Wallet className="h-8 w-8" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#D4FF24]">
                Donghua Tamil Dual Coin Wallet
              </span>
              <h1 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
                {goldBalance} Gold · {silverBalance} Silver
              </h1>
              <p className="mt-1 text-xs text-blue-100">
                Earn Silver Coins free by watching ads • Buy Gold Coins to unlock premium episodes
              </p>
            </div>
          </div>

          <Link
            to="/coins"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D4FF24] px-6 py-3 text-sm font-extrabold text-[#030407] shadow-md transition hover:brightness-95"
          >
            <Coins className="h-4 w-4 text-[#030407]" />
            Buy Gold Coins
          </Link>
        </div>

        {/* Separate Silver & Gold Summary Cards */}
        <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="silver-card-light rounded-2xl border border-slate-300/25 bg-white/10 p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
                <Sparkles className="h-4 w-4 text-slate-200" />
                Silver Coins (Free Ad Rewards)
              </span>
              <span className="font-display text-2xl font-extrabold text-white">
                {silverBalance}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#030407]/45 px-3 py-2">
                <span className="block text-slate-300">Total Earned</span>
                <strong className="text-sm text-white">{totalSilverEarned} Silver</strong>
              </div>
              <div className="rounded-xl bg-[#030407]/45 px-3 py-2">
                <span className="block text-slate-300">Total Spent</span>
                <strong className="text-sm text-white">{totalSilverSpent} Silver</strong>
              </div>
            </div>
          </div>

          <div className="gold-card-light rounded-2xl border border-amber-400/40 bg-white/10 p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Coins className="h-4 w-4 text-amber-300" />
                Gold Coins (Paid Premium)
              </span>
              <span className="font-display text-2xl font-extrabold text-amber-300">
                {goldBalance}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#030407]/45 px-3 py-2">
                <span className="block text-blue-200">Total Purchased</span>
                <strong className="text-sm text-white">{totalGoldPurchased} Gold</strong>
              </div>
              <div className="rounded-xl bg-[#030407]/45 px-3 py-2">
                <span className="block text-blue-200">Total Spent</span>
                <strong className="text-sm text-white">{totalGoldSpent} Gold</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {adEligibility.canShowRewardShortener && <WatchAdEarnCard onCoinsEarned={handleAdCoinsEarned} />}

      <CoinTransactionHistory wallet={wallet} loading={loading} />
    </main>
  );
}

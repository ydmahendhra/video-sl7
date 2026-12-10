import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Coins, ShoppingBag, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import CoinTransactionHistory from '../components/CoinTransactionHistory';

export default function CoinWalletPage() {
  const { account, setAccount } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paymentNotice, setPaymentNotice] = useState('');

  useEffect(() => {
    let ignore = false;
    const orderId = searchParams.get('order_id');

    async function load() {
      if (orderId) {
        try {
          const statusRes = await api.getCoinOrderStatus(orderId);
          if (!ignore && statusRes?.order?.status === 'completed') {
            setPaymentNotice(
              `Payment verified! +${statusRes.order.coins} Coins credited to your wallet.`
            );
            setAccount((prev) =>
              prev ? { ...prev, coinBalance: statusRes.coinBalance } : prev
            );
          }
        } catch {
          // Proceed to load wallet anyway
        } finally {
          if (!ignore) {
            setSearchParams({}, { replace: true });
          }
        }
      }

      try {
        const res = await api.getCoinWallet();
        if (!ignore) setWallet(res);
      } catch {
        // ignore
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    load();
    return () => {
      ignore = true;
    };
  }, [searchParams, setSearchParams, setAccount]);

  const currentBalance = wallet?.coinBalance ?? account?.coinBalance ?? 0;
  const totalPurchased = wallet?.totalCoinsPurchased ?? account?.totalCoinsPurchased ?? 0;
  const totalSpent = wallet?.totalCoinsSpent ?? account?.totalCoinsSpent ?? 0;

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

      {/* Wallet Hero */}
      <section className="rounded-3xl border border-[#1558C9]/35 bg-gradient-to-r from-[#030407] via-[#0B2C66] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D4FF24]/45 bg-[#D4FF24]/15 text-[#D4FF24] shadow-lg">
              <Wallet className="h-8 w-8" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#D4FF24]">
                Donghua Tamil Coin Wallet
              </span>
              <h1 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">
                {currentBalance} Coins
              </h1>
              <p className="mt-1 text-xs text-blue-100">
                Current Available Balance • Unlock premium episodes permanently
              </p>
            </div>
          </div>

          <Link
            to="/coins"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D4FF24] px-6 py-3 text-sm font-extrabold text-[#030407] shadow-md transition hover:brightness-95"
          >
            <Coins className="h-4 w-4 text-[#030407]" />
            Add More Coins
          </Link>
        </div>

        {/* Summary Cards */}
        <div className="mt-7 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-100">
              <Coins className="h-4 w-4 text-[#D4FF24]" />
              Available Balance
            </div>
            <p className="mt-1.5 font-display text-2xl font-extrabold text-white">
              {currentBalance} Coins
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-100">
              <TrendingUp className="h-4 w-4 text-emerald-300" />
              Total Purchased
            </div>
            <p className="mt-1.5 font-display text-2xl font-extrabold text-white">
              {totalPurchased} Coins
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-100">
              <TrendingDown className="h-4 w-4 text-[#D4FF24]" />
              Coins Spent
            </div>
            <p className="mt-1.5 font-display text-2xl font-extrabold text-white">
              {totalSpent} Coins
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-100">
              <Wallet className="h-4 w-4 text-[#D4FF24]" />
              Unlocked Episodes
            </div>
            <p className="mt-1.5 font-display text-2xl font-extrabold text-white">
              {wallet?.unlockedCount ?? 0}
            </p>
          </div>
        </div>
      </section>

      <CoinTransactionHistory wallet={wallet} loading={loading} />
    </main>
  );
}

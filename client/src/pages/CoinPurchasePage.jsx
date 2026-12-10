import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  CreditCard,
  Lock,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { initiateCoinCheckoutOrder } from '../utils/paymentGateway';

export default function CoinPurchasePage() {
  const { account } = useAuth();
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedPkg, setSelectedPkg] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    api
      .getCoinPackages()
      .then((list) => {
        if (!ignore && Array.isArray(list)) {
          setPackages(list);
          setSelectedPkg((prev) => prev || list[2] || list[0] || null);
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
  }, []);

  async function handleConfirmOrder() {
    if (!selectedPkg) return;
    setSubmitting(true);
    setError('');
    setCheckoutResult(null);
    try {
      const result = await initiateCoinCheckoutOrder(selectedPkg);
      setCheckoutResult(result);
    } catch (err) {
      setError(err.message || 'Unable to prepare purchase checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <section className="rounded-3xl border border-[#1558C9]/35 bg-gradient-to-r from-[#030407] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-bold text-[#D4FF24]">
              <Sparkles className="h-3.5 w-3.5" />
              DONGHUA TAMIL COIN STORE
            </span>
            <h1 className="mt-3 font-display text-3xl font-extrabold text-white sm:text-4xl">
              Purchase Coin Packages
            </h1>
            <p className="mt-2 max-w-xl text-sm text-blue-100">
              Buy coins once and unlock individual Premium Donghua episodes permanently. No monthly
              renewal required.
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
                  {account.coinBalance ?? 0} Coins
                </p>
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

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Coin Packages Grid */}
      <section>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
            Select a Coin Package
          </h2>
          <span className="text-xs font-medium text-[#8496B8]">INR Pricing • Instant Unlock Ready</span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-56 rounded-2xl skeleton-shimmer" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {packages.map((pkg) => {
              const isSelected = selectedPkg?.id === pkg.id;
              return (
                <div
                  key={pkg.id}
                  onClick={() => {
                    setSelectedPkg(pkg);
                    setCheckoutResult(null);
                  }}
                  className={`relative flex cursor-pointer flex-col justify-between rounded-2xl border p-5 transition ${
                    isSelected
                      ? 'border-[#1558C9] bg-[#1558C9]/15 ring-2 ring-[#1558C9]/25 shadow-blueGlow'
                      : 'border-[#1C2640] bg-[#0B0E17] shadow-cardBlue hover:border-[#1558C9]'
                  }`}
                >
                  {pkg.badge && (
                    <span className="absolute -top-2.5 right-4 rounded-full bg-[#1558C9] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow">
                      {pkg.badge}
                    </span>
                  )}

                  <div>
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1558C9] to-[#030407] text-white shadow-md">
                      <Coins className="h-6 w-6" />
                    </div>
                    <p className="mt-4 text-xs font-semibold text-[#8496B8]">{pkg.name}</p>
                    <h3 className="mt-1 font-display text-2xl font-extrabold text-white">
                      {pkg.coins} Coins
                    </h3>
                    <p className="mt-1 text-xs font-medium text-[#6DA2FF]">
                      ₹{(pkg.priceInr / pkg.coins).toFixed(2)} / coin
                    </p>
                  </div>

                  <div className="mt-5 border-t border-[#1C2640] pt-4">
                    <div className="mb-3 flex items-baseline justify-between">
                      <span className="text-xs text-[#8496B8]">Price</span>
                      <span className="font-display text-2xl font-extrabold text-[#D4FF24]">
                        ₹{pkg.priceInr}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPkg(pkg);
                        setCheckoutResult(null);
                      }}
                      className={`w-full rounded-xl py-2.5 text-xs font-extrabold transition ${
                        isSelected
                          ? 'bg-[#D4FF24] text-[#030407]'
                          : 'bg-[#1558C9] text-white hover:bg-[#1045A1]'
                      }`}
                    >
                      {isSelected ? 'Selected Package' : 'Buy Now'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Checkout & Payment Confirmation UI */}
      {selectedPkg && (
        <section className="rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] p-6 shadow-cardBlue sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Order Summary */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1558C9]/15 text-[#1558C9]">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Checkout Confirmation
                  </h2>
                  <p className="text-xs text-[#8496B8]">
                    Review your coin package before proceeding to payment
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-[#1C2640] bg-[#111624] p-5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3C0]">Selected Package</span>
                  <span className="font-bold text-white">{selectedPkg.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3C0]">Coins to Credit</span>
                  <span className="inline-flex items-center gap-1 font-extrabold text-[#D4FF24]">
                    <Coins className="h-4 w-4 text-[#D4FF24]" />
                    +{selectedPkg.coins} Coins
                  </span>
                </div>
                {account && account.role !== 'admin' && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3C0]">Wallet After Payment</span>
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
                    ₹{selectedPkg.priceInr}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 p-4 text-xs text-[#CBD5E8]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1558C9]" />
                <p>
                  Coins are credited only after verified payment confirmation from the connected
                  payment gateway. Your existing coin balance and purchase orders remain securely
                  synced in your Coin Wallet.
                </p>
              </div>
            </div>

            {/* Payment Gateway Integration Slot */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#1C2640] bg-[#111624] p-5 lg:col-span-5">
              <div>
                <h3 className="font-display text-sm font-bold text-white">Payment Method</h3>
                <p className="mt-1 text-xs text-[#8496B8]">
                  Payment gateway integration module ready (UPI / Cards / NetBanking)
                </p>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#1558C9] bg-[#0B0E17] px-4 py-3 text-xs font-bold text-[#E8EEFF]">
                    <span>UPI / Debit &amp; Credit Card / Wallets</span>
                    <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-[10px] text-[#6DA2FF]">
                      Gateway Pending
                    </span>
                  </div>
                </div>

                {checkoutResult && (
                  <div className="mt-4 rounded-xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-3.5 text-xs text-[#E8EEFF]">
                    <div className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4 text-[#D4FF24]" />
                      Order Created ({checkoutResult.order?.packageName})
                    </div>
                    <p className="mt-1 leading-relaxed">{checkoutResult.message}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#D4FF24]">
                      Order ID: {checkoutResult.order?.id} • Status: {checkoutResult.status}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5">
                {!account ? (
                  <Link
                    to="/login"
                    state={{ from: '/coins' }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1558C9] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#1045A1]"
                  >
                    <Lock className="h-4 w-4" />
                    Sign In to Confirm Package
                  </Link>
                ) : account.role === 'admin' ? (
                  <p className="rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] p-3 text-center text-xs font-semibold text-[#94A3C0]">
                    Admin accounts already have unrestricted episode access.
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmOrder}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-xs font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    {submitting
                      ? 'Preparing Checkout...'
                      : `Proceed to Pay ₹${selectedPkg.priceInr} (${selectedPkg.coins} Coins)`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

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
      <section className="rounded-3xl border border-blue-200 bg-gradient-to-r from-[#030407] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-8">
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
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-extrabold text-[#030407] shadow-md hover:bg-blue-50"
              >
                Sign In to Purchase Coins
              </Link>
            )
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Coin Packages Grid */}
      <section>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900 sm:text-2xl">
            Select a Coin Package
          </h2>
          <span className="text-xs font-medium text-slate-500">INR Pricing • Instant Unlock Ready</span>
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
                      ? 'border-[#1558C9] bg-blue-50/70 ring-2 ring-[#1558C9]/25 shadow-blueGlow'
                      : 'border-blue-100 bg-white shadow-cardBlue hover:border-[#1558C9]'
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
                    <p className="mt-4 text-xs font-semibold text-slate-500">{pkg.name}</p>
                    <h3 className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                      {pkg.coins} Coins
                    </h3>
                    <p className="mt-1 text-xs font-medium text-[#1558C9]">
                      ₹{(pkg.priceInr / pkg.coins).toFixed(2)} / coin
                    </p>
                  </div>

                  <div className="mt-5 border-t border-blue-100 pt-4">
                    <div className="mb-3 flex items-baseline justify-between">
                      <span className="text-xs text-slate-500">Price</span>
                      <span className="font-display text-2xl font-extrabold text-[#030407]">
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
                          ? 'bg-[#030407] text-white'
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
        <section className="rounded-3xl border border-blue-200 bg-white p-6 shadow-cardBlue sm:p-8">
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Order Summary */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1558C9]">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Checkout Confirmation
                  </h2>
                  <p className="text-xs text-slate-500">
                    Review your coin package before proceeding to payment
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-blue-100 bg-[#F4F7FB] p-5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Selected Package</span>
                  <span className="font-bold text-slate-900">{selectedPkg.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Coins to Credit</span>
                  <span className="inline-flex items-center gap-1 font-extrabold text-[#1045A1]">
                    <Coins className="h-4 w-4 text-amber-500" />
                    +{selectedPkg.coins} Coins
                  </span>
                </div>
                {account && account.role !== 'admin' && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Wallet After Payment</span>
                    <span className="font-bold text-slate-900">
                      {account.coinBalance ?? 0} →{' '}
                      <span className="text-emerald-600">
                        {(account.coinBalance ?? 0) + selectedPkg.coins} Coins
                      </span>
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-blue-200 pt-3">
                  <span className="font-semibold text-slate-900">Total Payable</span>
                  <span className="font-display text-2xl font-extrabold text-[#030407]">
                    ₹{selectedPkg.priceInr}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1558C9]" />
                <p>
                  Coins are credited only after verified payment confirmation from the connected
                  payment gateway. Your existing coin balance and purchase orders remain securely
                  synced in your Coin Wallet.
                </p>
              </div>
            </div>

            {/* Payment Gateway Integration Slot */}
            <div className="flex flex-col justify-between rounded-2xl border border-blue-100 bg-[#F4F7FB] p-5 lg:col-span-5">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">Payment Method</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Payment gateway integration module ready (UPI / Cards / NetBanking)
                </p>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#1558C9] bg-white px-4 py-3 text-xs font-bold text-slate-800">
                    <span>UPI / Debit &amp; Credit Card / Wallets</span>
                    <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] text-[#1045A1]">
                      Gateway Pending
                    </span>
                  </div>
                </div>

                {checkoutResult && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                    <div className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4 text-amber-600" />
                      Order Created ({checkoutResult.order?.packageName})
                    </div>
                    <p className="mt-1 leading-relaxed">{checkoutResult.message}</p>
                    <p className="mt-1 font-mono text-[11px] text-amber-800">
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
                  <p className="rounded-xl border border-blue-200 bg-white p-3 text-center text-xs font-semibold text-slate-600">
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

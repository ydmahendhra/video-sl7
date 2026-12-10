import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';

const STATUS_META = {
  pending: {
    label: 'Pending',
    className: 'bg-[#D4FF24]/15 text-[#D4FF24] border border-[#D4FF24]/40',
  },
  processing: {
    label: 'Processing',
    className: 'bg-[#1558C9]/25 text-[#6DA2FF] border border-[#1558C9]/50',
  },
  completed: {
    label: 'Successful',
    className: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
  },
  failed: {
    label: 'Failed',
    className: 'bg-rose-500/20 text-rose-300 border border-rose-500/40',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-slate-500/20 text-slate-300 border border-slate-500/40',
  },
  expired: {
    label: 'Expired',
    className: 'bg-rose-500/20 text-rose-300 border border-rose-500/40',
  },
};

function loadCashfreeSdk() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (typeof window.Cashfree === 'function') return Promise.resolve(window.Cashfree);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-cashfree-sdk="v3"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Cashfree));
      existing.addEventListener('error', () => reject(new Error('Failed to load Cashfree SDK')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.dataset.cashfreeSdk = 'v3';
    script.onload = () => {
      if (typeof window.Cashfree === 'function') resolve(window.Cashfree);
      else reject(new Error('Cashfree SDK unavailable'));
    };
    script.onerror = () => reject(new Error('Failed to load Cashfree SDK'));
    document.head.appendChild(script);
  });
}

function formatCountdown(expiresAt) {
  if (!expiresAt) return '15:00';
  const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatAmount(amount, currency) {
  if (currency === 'USD') return `$${Number(amount).toFixed(2)} USD`;
  if (currency === 'LKR') return `LKR ${Number(amount).toLocaleString()}`;
  return `₹${Number(amount).toLocaleString()} INR`;
}

export default function CashfreeCheckoutModal({
  checkoutData,
  onClose,
  onPaymentSuccess,
  onOrderUpdated,
}) {
  const [order, setOrder] = useState(checkoutData?.order || null);
  const [countdown, setCountdown] = useState(() =>
    formatCountdown(checkoutData?.order?.expiresAt)
  );
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState(checkoutData?.gatewayError || '');

  const cashfreeConfigured = Boolean(checkoutData?.cashfreeConfigured);
  const cashfreeMode = checkoutData?.cashfreeMode === 'sandbox' ? 'sandbox' : 'production';
  const paymentSessionId = checkoutData?.paymentSessionId || order?.paymentSessionId || '';

  useEffect(() => {
    setOrder(checkoutData?.order || null);
    setError(checkoutData?.gatewayError || '');
  }, [checkoutData]);

  useEffect(() => {
    if (!order?.expiresAt || !['pending', 'processing'].includes(order.status)) return undefined;
    const timer = setInterval(() => {
      setCountdown(formatCountdown(order.expiresAt));
    }, 1000);
    return () => clearInterval(timer);
  }, [order?.expiresAt, order?.status]);

  useEffect(() => {
    if (!order?.orderId || !['pending', 'processing'].includes(order.status)) return undefined;
    let cancelled = false;

    async function pollStatus() {
      try {
        const res = await api.getCoinOrderStatus(order.orderId);
        if (cancelled || !res?.order) return;
        setOrder(res.order);
        onOrderUpdated?.(res.order, res.coinBalance);
        if (res.order.status === 'completed') {
          onPaymentSuccess?.(res.order, res.coinBalance);
        }
      } catch {
        // Keep polling gracefully on transient hiccups
      }
    }

    const interval = setInterval(pollStatus, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [order?.orderId, order?.status, onPaymentSuccess, onOrderUpdated]);

  async function handleManualRefresh() {
    if (!order?.orderId || checking) return;
    setChecking(true);
    setError('');
    try {
      const res = await api.getCoinOrderStatus(order.orderId);
      if (res?.order) {
        setOrder(res.order);
        onOrderUpdated?.(res.order, res.coinBalance);
        if (res.order.status === 'completed') {
          onPaymentSuccess?.(res.order, res.coinBalance);
        }
      }
    } catch (err) {
      setError(err.message || 'Could not refresh Cashfree payment status.');
    } finally {
      setChecking(false);
    }
  }

  async function handleLaunchCashfree() {
    if (!cashfreeConfigured || !paymentSessionId || launching) return;
    setLaunching(true);
    setError('');
    try {
      const CashfreeFactory = await loadCashfreeSdk();
      const cf = CashfreeFactory({ mode: cashfreeMode });
      const result = await cf.checkout({
        paymentSessionId,
        redirectTarget: '_modal',
      });
      if (result?.error) {
        setError(result.error.message || 'Payment window closed before completion.');
      }
      await handleManualRefresh();
    } catch (err) {
      setError(err?.message || 'Unable to open Cashfree checkout.');
    } finally {
      setLaunching(false);
    }
  }

  async function handleCancel() {
    if (!order?.orderId || cancelling) return;
    if (!['pending', 'processing'].includes(order.status)) {
      onClose?.();
      return;
    }
    setCancelling(true);
    setError('');
    try {
      const res = await api.cancelCoinOrder(order.orderId);
      if (res?.order) {
        setOrder(res.order);
      }
      onClose?.();
    } catch (err) {
      setError(err.message || 'Unable to cancel order.');
      setCancelling(false);
    }
  }

  if (!order) return null;

  const statusMeta = STATUS_META[order.status] || STATUS_META.pending;
  const isActive = ['pending', 'processing'].includes(order.status);
  const countryLabel = order.paymentCountry === 'LK' ? 'Sri Lanka' : 'India';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Cashfree Payment Checkout"
    >
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#1558C9]/50 bg-[#0B0E17] p-6 text-white shadow-blueGlow sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1C2640] pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1558C9]/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6DA2FF]">
              <CreditCard className="h-3 w-3 text-[#D4FF24]" />
              CASHFREE OFFICIAL CHECKOUT
            </span>
            <h2 className="mt-2 font-display text-xl font-extrabold text-white">
              {order.packageName} — {order.coins} Coins
            </h2>
          </div>
          <button
            type="button"
            onClick={isActive ? handleCancel : onClose}
            aria-label="Close checkout"
            className="rounded-xl border border-[#1C2640] bg-[#111624] p-2 text-[#94A3C0] transition hover:border-[#D4FF24] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Amount & Live Status */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#111624] px-4 py-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8496B8]">
              Exact Payable Amount ({countryLabel})
            </p>
            <p className="font-display text-3xl font-extrabold text-[#D4FF24]">
              {formatAmount(order.amount, order.currency)}
            </p>
          </div>

          <div className="text-right">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${statusMeta.className}`}
            >
              {isActive && <Loader2 className="h-3 w-3 animate-spin" />}
              {order.status === 'completed' && <CheckCircle2 className="h-3.5 w-3.5" />}
              {['failed', 'expired', 'cancelled'].includes(order.status) && (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {statusMeta.label}
            </span>
            {isActive && (
              <p className="mt-1.5 flex items-center justify-end gap-1 text-[11px] text-[#94A3C0]">
                <Clock className="h-3 w-3 text-[#D4FF24]" />
                Expires in {countdown}
              </p>
            )}
          </div>
        </div>

        {order.status === 'completed' ? (
          <div className="mt-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <h3 className="mt-3 font-display text-xl font-extrabold text-white">
              Payment Verified!
            </h3>
            <p className="mt-1 text-sm text-emerald-200">
              +{order.coins} Coins have been credited to your wallet automatically.
            </p>
            <p className="mt-2 text-xs text-[#94A3C0]">Redirecting to your Coin Wallet...</p>
          </div>
        ) : ['failed', 'expired', 'cancelled'].includes(order.status) ? (
          <div className="mt-6 rounded-2xl border border-rose-500/35 bg-rose-500/15 p-6 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
            <h3 className="mt-3 font-display text-lg font-bold text-white">
              Payment {statusMeta.label}
            </h3>
            <p className="mt-1 text-xs text-rose-200">
              {order.failureReason ||
                'No coins were deducted or credited. Please try starting a new Cashfree payment.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 rounded-xl bg-[#1558C9] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#1045A1]"
            >
              Back to Packages
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-[#1558C9]/35 bg-[#111624] p-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1558C9]/20 text-[#D4FF24]">
                <Globe className="h-7 w-7" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-white">
                Secure Cashfree Payment Gateway ({countryLabel})
              </h3>
              <p className="mt-1 text-xs text-[#94A3C0]">
                {order.paymentCountry === 'LK'
                  ? 'Supports Sri Lanka international cards & methods enabled on your Cashfree merchant account.'
                  : 'Supports GPay / UPI, Debit/Credit Cards, NetBanking, and Wallets via Cashfree.'}
              </p>

              {cashfreeConfigured && paymentSessionId ? (
                <button
                  type="button"
                  disabled={launching}
                  onClick={handleLaunchCashfree}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4FF24] py-3 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95 disabled:opacity-60"
                >
                  <ExternalLink className="h-4 w-4" />
                  {launching
                    ? 'Opening Cashfree Checkout...'
                    : `Pay ${formatAmount(order.amount, order.currency)} via Cashfree`}
                </button>
              ) : (
                <div className="mt-4 rounded-xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-3 text-xs text-[#E8EEFF]">
                  {cashfreeConfigured
                    ? error || 'Cashfree session could not be initialized for this currency.'
                    : 'Cashfree credentials (CASHFREE_CLIENT_ID & CASHFREE_CLIENT_SECRET) are not configured in backend environment variables yet.'}
                </div>
              )}
            </div>

            {/* Order Details */}
            <div className="space-y-1.5 rounded-xl border border-[#1C2640] bg-[#030407] px-4 py-3 text-[11px] text-[#94A3C0]">
              <div className="flex justify-between gap-2">
                <span>Order ID</span>
                <span className="font-mono font-semibold text-white">{order.orderId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Transaction Ref</span>
                <span className="font-mono font-semibold text-[#D4FF24]">{order.transactionRef}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Region / Currency</span>
                <span className="font-semibold text-white">
                  {countryLabel} ({order.currency})
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-[#1558C9]/30 bg-[#1558C9]/10 px-3.5 py-2.5 text-[11px] text-[#CBD5E8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D4FF24]" />
              <span>
                Coins are credited automatically only after Cashfree confirms payment via signed
                webhook (`x-webhook-signature`) or Order Fetch API.
              </span>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                disabled={checking}
                onClick={handleManualRefresh}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#1558C9]/45 bg-[#1558C9]/20 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#1558C9]/35 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking...' : 'Check Status'}
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="inline-flex items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
              >
                {cancelling ? 'Cancelling...' : 'Cancel Payment'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

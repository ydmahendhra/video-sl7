import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Globe,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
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

function formatCountdown(expiresAt) {
  if (!expiresAt) return '15:00';
  const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function UpiCheckoutModal({
  checkoutData,
  onClose,
  onPaymentSuccess,
  onOrderUpdated,
}) {
  const [order, setOrder] = useState(checkoutData?.order || null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [countdown, setCountdown] = useState(() =>
    formatCountdown(checkoutData?.order?.expiresAt)
  );
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');

  const upiUrl = checkoutData?.upiIntentUrl || order?.upiString || '';
  const gpayUrl = checkoutData?.gpayIntentUrl || upiUrl;
  const merchantConfigured = Boolean(checkoutData?.merchantConfigured && upiUrl);
  const autoVerificationConfigured = Boolean(checkoutData?.autoVerificationConfigured);

  useEffect(() => {
    setOrder(checkoutData?.order || null);
  }, [checkoutData]);

  useEffect(() => {
    let ignore = false;
    if (!upiUrl) {
      setQrDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(upiUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#030407', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!ignore) setQrDataUrl(url);
      })
      .catch(() => {
        if (!ignore) setQrDataUrl('');
      });
    return () => {
      ignore = true;
    };
  }, [upiUrl]);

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
        // Keep polling gracefully on transient network hiccups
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
      setError(err.message || 'Could not refresh payment status.');
    } finally {
      setChecking(false);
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
  const isInternational = order.paymentRegion === 'international';
  const currencySymbol = order.currency === 'USD' ? '$' : '₹';
  const checkoutUrl = checkoutData?.checkoutUrl || order.checkoutUrl || '';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="UPI Payment Checkout"
    >
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#1558C9]/50 bg-[#0B0E17] p-6 text-white shadow-blueGlow sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1C2640] pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1558C9]/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6DA2FF]">
              {isInternational ? (
                <Globe className="h-3 w-3 text-[#D4FF24]" />
              ) : (
                <QrCode className="h-3 w-3 text-[#D4FF24]" />
              )}
              {isInternational ? 'DONGHUA TAMIL GLOBAL CHECKOUT' : 'DONGHUA TAMIL UPI CHECKOUT'}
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
              Exact Payable Amount
            </p>
            <p className="font-display text-3xl font-extrabold text-[#D4FF24]">
              {currencySymbol}{order.amount} {order.currency || 'INR'}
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

        {/* Completed State */}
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
                'No coins were deducted or credited. Please try creating a new payment QR.'}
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
          /* Pending / Processing Checkout Interface */
          <div className="mt-5 space-y-4">
            {isInternational ? (
              <div className="flex flex-col items-center rounded-2xl border border-[#1558C9]/35 bg-[#111624] p-5 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1558C9]/20 text-[#D4FF24]">
                  <Globe className="h-8 w-8" />
                </div>
                <p className="mt-3 text-sm font-bold text-white">
                  International Card &amp; Global Wallet Payment
                </p>
                <p className="mt-1 text-xs text-[#94A3C0]">
                  Pay <strong className="text-[#D4FF24]">{currencySymbol}{order.amount} {order.currency}</strong> securely via Visa, Mastercard, or supported international wallets.
                </p>
                {checkoutUrl ? (
                  <a
                    href={checkoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4FF24] py-2.5 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Pay {currencySymbol}{order.amount} ({order.currency}) Now
                  </a>
                ) : (
                  <div className="mt-4 w-full rounded-xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-3 text-xs text-[#E8EEFF]">
                    International checkout link requires active Airpay / Razorpay / Cashfree API credentials in backend environment variables.
                  </div>
                )}
              </div>
            ) : merchantConfigured && qrDataUrl ? (
              <div className="flex flex-col items-center rounded-2xl border border-[#1558C9]/35 bg-[#111624] p-5 text-center">
                <div className="rounded-2xl bg-white p-3 shadow-lg">
                  <img
                    src={qrDataUrl}
                    alt={`UPI QR for ₹${order.amount}`}
                    className="h-52 w-52 object-contain"
                  />
                </div>
                <p className="mt-3 text-xs font-bold text-white">
                  Scan with Google Pay (GPay) or any UPI App
                </p>
                <p className="mt-1 text-[11px] text-[#94A3C0]">
                  Pay to <strong className="text-[#D4FF24]">{order.merchantName}</strong> (
                  <span className="font-mono">{order.merchantUpiId}</span>)
                </p>

                <a
                  href={gpayUrl || upiUrl}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4FF24] py-2.5 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95"
                >
                  <Smartphone className="h-4 w-4" />
                  Pay ₹{order.amount} with Google Pay / UPI App
                </a>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-5 text-center text-xs text-[#E8EEFF]">
                <AlertCircle className="mx-auto mb-2 h-8 w-8 text-[#D4FF24]" />
                <p className="font-bold text-white">Merchant UPI ID Not Configured Yet</p>
                <p className="mt-1 text-[#CBD5E8]">
                  Ask the Admin to enter the verified Merchant UPI ID in{' '}
                  <strong>Admin Panel → Payments</strong> to generate live scannable GPay QR codes.
                </p>
              </div>
            )}

            {/* Order & Ref Details */}
            <div className="space-y-1.5 rounded-xl border border-[#1C2640] bg-[#030407] px-4 py-3 text-[11px] text-[#94A3C0]">
              <div className="flex justify-between gap-2">
                <span>Order ID</span>
                <span className="font-mono font-semibold text-white">{order.orderId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Transaction Ref</span>
                <span className="font-mono font-semibold text-[#D4FF24]">
                  {order.transactionRef}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Coins on Verification</span>
                <span className="inline-flex items-center gap-1 font-bold text-white">
                  <Coins className="h-3 w-3 text-[#D4FF24]" />+{order.coins} Coins
                </span>
              </div>
            </div>

            {!autoVerificationConfigured && (
              <div className="flex items-start gap-2 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 p-3 text-[11px] text-[#CBD5E8]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D4FF24]" />
                <p>
                  <strong>Verification Provider Required for Auto-Credit:</strong> Connect an
                  authorized UPI merchant provider (Razorpay, Cashfree, or Merchant Webhook secret)
                  in backend environment variables to verify payments and credit coins automatically.
                </p>
              </div>
            )}

            {error && (
              <p className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={checking}
                onClick={handleManualRefresh}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1558C9] py-2.5 text-xs font-extrabold text-white transition hover:bg-[#1045A1] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking...' : 'Check Payment Status'}
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="rounded-xl border border-[#253252] bg-[#111624] px-4 py-2.5 text-xs font-bold text-[#CBD5E8] transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-60"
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

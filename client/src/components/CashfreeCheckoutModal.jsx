import { useCallback, useEffect, useRef, useState } from 'react';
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

let sdkRequest;

function loadRazorpaySdk() {
  if (typeof window.Razorpay === 'function') return Promise.resolve(window.Razorpay);
  if (sdkRequest) return sdkRequest;
  sdkRequest = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(fail, 15000);
    function fail() {
      clearTimeout(timeout);
      script.onload = script.onerror = null;
      script.remove();
      reject(new Error('Razorpay could not load. Check your connection and tap Pay Now again.'));
    }
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (typeof window.Razorpay !== 'function') return fail();
      clearTimeout(timeout);
      resolve(window.Razorpay);
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch((err) => {
    sdkRequest = undefined;
    throw err;
  });
  return sdkRequest;
}

function paymentMessage(reason) {
  if (/registered website|website does not match/i.test(reason || '')) {
    return 'Razorpay has blocked payments on ' + window.location.hostname +
      '. Please contact support with your order ID before retrying.';
  }
  return reason;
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
  // The checkout callback and focus/poll refresh can resolve together.
  const completedId = useRef(null);
  const applyStatus = useCallback((result) => {
    const updated = result?.order;
    if (!updated?.orderId || completedId.current === updated.orderId) return;
    if (updated.status === 'completed') {
      if (result.verified === false) return;
      completedId.current = updated.orderId;
    }
    setOrder(updated);
    onOrderUpdated?.(updated, result.coinBalance);
    if (updated.status === 'completed') onPaymentSuccess?.(updated, result.coinBalance);
  }, [onOrderUpdated, onPaymentSuccess]);

  const [countdown, setCountdown] = useState(() =>
    formatCountdown(checkoutData?.order?.expiresAt)
  );
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [receiptEmail, setReceiptEmail] = useState('');
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState(checkoutData?.gatewayError || '');

  const razorpayConfigured = Boolean(
    checkoutData?.razorpayConfigured ?? checkoutData?.cashfreeConfigured
  );
  const paymentLink = checkoutData?.paymentLinkUrl;
  const razorpayKeyId = checkoutData?.key_id || checkoutData?.razorpayKeyId || '';
  const razorpayOrderId =
    checkoutData?.order_id || checkoutData?.razorpayOrderId || order?.gatewayOrderId || order?.paymentSessionId || '';
  const amountPaise =
    Number(checkoutData?.amount ?? checkoutData?.amountPaise) || Math.round(Number(order?.amount || 0) * 100);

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
    let polling = false;

    async function pollStatus() {
      if (polling) return;
      polling = true;
      try {
        const res = await api.getCoinOrderStatus(order.orderId);
        if (cancelled || !res?.order) return;
        applyStatus(res);
      } catch {
        // Keep polling gracefully on transient hiccups
      } finally {
        polling = false;
      }
    }

    function refreshWhenVisible() {
      if (!document.hidden) pollStatus();
    }
    window.addEventListener('pageshow', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    const interval = paymentLink ? null : setInterval(refreshWhenVisible, 4000);
    return () => {
      cancelled = true;
      window.removeEventListener('pageshow', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      clearInterval(interval);
    };
  }, [order?.orderId, order?.status, applyStatus, paymentLink]);

  async function handleManualRefresh() {
    if (!order?.orderId || checking) return;
    setChecking(true);
    setError('');
    try {
      const res = await api.getCoinOrderStatus(order.orderId);
      applyStatus(res);
    } catch (err) {
      setError(err.message || 'Could not refresh payment status.');
    } finally {
      setChecking(false);
    }
  }

  // Warm up checkout while the user reviews the order. Retry on tap if blocked.
  useEffect(() => {
    if (razorpayConfigured && razorpayOrderId && razorpayKeyId) {
      loadRazorpaySdk().catch(() => {});
    }
  }, [razorpayConfigured, razorpayOrderId, razorpayKeyId]);

  async function handleLaunchRazorpay(event) {
    event.preventDefault();
    if (!razorpayConfigured || !razorpayKeyId || !razorpayOrderId || launching) return;
    setLaunching(true);
    setError('');
    try {
      const RazorpayCtor = window.Razorpay || await loadRazorpaySdk();
      const email = (checkoutData.customer?.email || receiptEmail).trim();
      const contact = checkoutData.customer?.contact?.trim() || '';
      const rzp = new RazorpayCtor({
        key: razorpayKeyId,
        amount: amountPaise,
        currency: checkoutData.currency || order.currency || 'INR',
        name: 'Donghua Tamil',
        description: `${order.packageName} — ${order.coins} Gold Coins`,
        order_id: razorpayOrderId,
        notes: { order_id: order.orderId },
        ...(order.currency === 'INR' && {
          config: {
            display: {
              sequence: ['upi'],
              preferences: { show_default_blocks: true },
            },
          },
        }),
        prefill: {
          name: checkoutData?.customer?.name || '',
          email,
          contact,
          ...(order.currency === 'INR' && email && contact && { method: 'upi' }),
        },
        theme: {
          color: '#1558C9',
        },
        handler: async (response) => {
          setChecking(true);
          try {
            const verifyRes = await api.verifyCoinOrderPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (verifyRes?.order?.status === 'completed' && !verifyRes.verified) {
              throw new Error('Payment confirmation pending.');
            }
            applyStatus(verifyRes);
          } catch (err) {
            setError('Checking payment. If debited, do not pay again. Check your wallet or request a review.');
            await handleManualRefresh();
          } finally {
            setChecking(false);
            setLaunching(false);
          }
        },
        modal: {
          ondismiss: () => {
            setLaunching(false);
          },
        },
      });
      rzp.on('payment.failed', (resp) => {
        setError(paymentMessage(resp?.error?.description) || 'Payment failed. Please try again.');
        setLaunching(false);
      });
      rzp.open();
    } catch (err) {
      setError(err?.message || 'Unable to open payment window.');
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
      className="coin-checkout fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Payment Details"
    >
      <div className="relative min-w-0 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#1558C9]/50 bg-[#0B0E17] p-6 text-white shadow-blueGlow sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1C2640] pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              <CreditCard className="h-3 w-3 text-amber-300" />
              PAYMENT DETAILS
            </span>
            <h2 className="mt-2 font-display text-xl font-extrabold text-white">
              {order.packageName} — {order.coins} Coins
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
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
              Payment Successful
            </h3>
            <p className="mt-1 text-sm text-emerald-200">
              +{order.coins} Gold Coins have been credited to your wallet.
            </p>
            <p className="mt-2 text-xs text-[#94A3C0]">Updating your wallet...</p>
          </div>
        ) : ['failed', 'expired', 'cancelled'].includes(order.status) ? (
          <div className="mt-6 rounded-2xl border border-rose-500/35 bg-rose-500/15 p-6 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
            <h3 className="mt-3 font-display text-lg font-bold text-white">
              Payment {statusMeta.label}
            </h3>
            <p className="mt-1 text-xs text-rose-200">
              {paymentMessage(order.failureReason) ||
                'If debited, check your wallet before paying again.'}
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
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
                <Globe className="h-7 w-7" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-white">
                Buy Gold Coins ({countryLabel})
              </h3>
              <p className="mt-1 text-xs text-[#94A3C0]">
                {paymentLink ? 'Test checkout only. After payment, return to your wallet to check the result.'
                  : order.paymentCountry === 'LK'
                  ? 'Supports international cards and approved payment methods.'
                  : 'On mobile, select Google Pay under UPI. On desktop, scan the UPI QR code. Return here for confirmation.'}
              </p>

              {razorpayKeyId.startsWith('rzp_test_') && (
                <p role="status" className="mt-2 text-xs font-bold text-amber-300">
                  Test mode — payments are simulated. Google Pay will not open for a live payment.
                </p>
              )}
              {order.status === 'processing' ? (
                <p role="status" className="mt-3 text-sm text-amber-300">
                  Waiting for payment confirmation. Do not pay again.
                </p>
              ) : paymentLink ? (
                <a href={paymentLink} rel="noreferrer" className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-extrabold text-black">
                  <ExternalLink className="h-4 w-4" />
                  Test payment link — {formatAmount(order.amount, order.currency)}
                </a>
              ) : razorpayConfigured && razorpayKeyId && razorpayOrderId ? (
                <form onSubmit={handleLaunchRazorpay}>
                  {order.currency === 'INR' && !checkoutData.customer?.email && (
                    <label className="mt-3 block text-left text-xs font-semibold">
                      Email for Razorpay (optional)
                      <input
                        type="email"
                        autoComplete="email"
                        value={receiptEmail}
                        onChange={(event) => setReceiptEmail(event.target.value)}
                        className="mt-1 block w-full rounded-lg border border-[#1C2640] bg-[#030407] px-3 py-2 text-base text-white"
                      />
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={launching}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95 disabled:opacity-60"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {launching
                      ? 'Processing Payment...'
                      : `Pay Now — ${formatAmount(order.amount, order.currency)}`}
                  </button>
                </form>
              ) : (
                <div className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs text-white">
                  {razorpayConfigured
                    ? error || 'Unable to start payment right now. Please try again.'
                    : 'Online payments are temporarily unavailable. Please try again later.'}
                </div>
              )}
            </div>

            {/* Order Details */}
            <div className="space-y-1.5 rounded-xl border border-[#1C2640] bg-[#030407] px-4 py-3 text-[11px] text-[#94A3C0]">
              <div className="flex justify-between gap-2">
                <span>Order ID</span>
                <span className="break-all text-right font-mono font-semibold text-white">{order.orderId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Transaction Ref</span>
                <span className="break-all text-right font-mono font-semibold text-[#D4FF24]">{order.transactionRef}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Region / Currency</span>
                <span className="font-semibold text-white">
                  {countryLabel} ({order.currency})
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-[#1558C9]/30 bg-[#1558C9]/10 px-3.5 py-2.5 text-[11px] text-[#CBD5E8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Gold Coins are credited automatically once your payment is verified.
              </span>
            </div>

            <div className="flex flex-wrap justify-center gap-4 text-xs text-[#6DA2FF] underline">
              <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
              <a href="/refund" target="_blank" rel="noopener noreferrer">Refund &amp; Cancellation</a>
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
                onClick={paymentLink || order.status === 'processing' ? onClose : handleCancel}
                className="inline-flex items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
              >
                {paymentLink || order.status === 'processing' ? 'Close' : cancelling ? 'Cancelling...' : 'Cancel Payment'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

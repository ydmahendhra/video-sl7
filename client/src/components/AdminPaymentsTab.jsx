import { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  IndianRupee,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  QrCode,
  Coins,
} from 'lucide-react';
import { api } from '../api/client';

const STATUS_FILTERS = [
  { id: '', label: 'All' },
  { id: 'completed', label: 'Successful' },
  { id: 'pending', label: 'Pending' },
  { id: 'processing', label: 'Processing' },
  { id: 'failed', label: 'Failed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'expired', label: 'Expired' },
];

const STATUS_BADGES = {
  completed: { label: 'Successful', cls: 'bg-[#D4FF24]/15 text-[#D4FF24] border-[#D4FF24]/40' },
  pending: { label: 'Pending', cls: 'bg-[#1558C9]/20 text-blue-300 border-[#1558C9]/45' },
  processing: { label: 'Processing', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  failed: { label: 'Failed', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
  cancelled: { label: 'Cancelled', cls: 'bg-white/10 text-slate-300 border-white/20' },
  expired: { label: 'Expired', cls: 'bg-white/5 text-slate-400 border-white/15' },
};

const PROVIDER_OPTIONS = [
  { id: 'none', label: 'QR Only (No Auto-Verification Configured)' },
  { id: 'airpay', label: 'Airpay (UPI Dynamic QR & Webhook)' },
  { id: 'razorpay', label: 'Razorpay (UPI Auto-Verification & Webhook)' },
  { id: 'cashfree', label: 'Cashfree (UPI Auto-Verification & Webhook)' },
  { id: 'custom_webhook', label: 'Custom Signed Webhook (HMAC-SHA256)' },
];

export default function AdminPaymentsTab({ onNotice }) {
  const [summary, setSummary] = useState({
    totalOrders: 0,
    completedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    totalRevenueInr: 0,
    totalCoinsCredited: 0,
  });
  const [payments, setPayments] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loadingPayments, setLoadingPayments] = useState(true);

  const [config, setConfig] = useState({
    merchantUpiId: '',
    merchantName: 'Donghua Tamil',
    verificationProvider: 'none',
    qrExpiryMinutes: 15,
    upiEnabled: true,
    internationalEnabled: true,
    usdExchangeRate: 84,
  });
  const [envSecrets, setEnvSecrets] = useState({
    airpayConfigured: false,
    razorpayConfigured: false,
    cashfreeConfigured: false,
    webhookSecretConfigured: false,
    anyAutoVerificationConfigured: false,
  });
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadPayments = useCallback(async (filter = statusFilter) => {
    setLoadingPayments(true);
    try {
      const data = await api.getAdminPayments(filter);
      setSummary(data.summary || {
        totalOrders: 0,
        completedCount: 0,
        pendingCount: 0,
        failedCount: 0,
        totalRevenueInr: 0,
        totalCoinsCredited: 0,
      });
      setPayments(Array.isArray(data.payments) ? data.payments : []);
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to load payment records');
    } finally {
      setLoadingPayments(false);
    }
  }, [statusFilter, onNotice]);

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const data = await api.getAdminPaymentConfig();
      setConfig({
        merchantUpiId: data.merchantUpiId || '',
        merchantName: data.merchantName || 'Donghua Tamil',
        verificationProvider: data.verificationProvider || 'none',
        qrExpiryMinutes: Number(data.qrExpiryMinutes || 15),
        upiEnabled: data.upiEnabled !== false,
        internationalEnabled: data.internationalEnabled !== false,
        usdExchangeRate: Number(data.usdExchangeRate || 84),
      });
      if (data.envSecrets) {
        setEnvSecrets(data.envSecrets);
      }
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to load payment configuration');
    } finally {
      setLoadingConfig(false);
    }
  }, [onNotice]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    loadPayments(statusFilter);
  }, [statusFilter, loadPayments]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await api.updateAdminPaymentConfig(config);
      setConfig({
        merchantUpiId: res.merchantUpiId || '',
        merchantName: res.merchantName || 'Donghua Tamil',
        verificationProvider: res.verificationProvider || 'none',
        qrExpiryMinutes: Number(res.qrExpiryMinutes || 15),
        upiEnabled: res.upiEnabled !== false,
        internationalEnabled: res.internationalEnabled !== false,
        usdExchangeRate: Number(res.usdExchangeRate || 84),
      });
      if (res.envSecrets) {
        setEnvSecrets(res.envSecrets);
      }
      onNotice?.('success', 'Merchant UPI & payment configuration saved.');
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to save payment configuration');
    } finally {
      setSavingConfig(false);
    }
  };

  const selectedProviderReady =
    (config.verificationProvider === 'airpay' && envSecrets.airpayConfigured) ||
    (config.verificationProvider === 'razorpay' && envSecrets.razorpayConfigured) ||
    (config.verificationProvider === 'cashfree' && envSecrets.cashfreeConfigured) ||
    (config.verificationProvider === 'custom_webhook' && envSecrets.webhookSecretConfigured);

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Total Revenue</span>
            <IndianRupee className="w-4 h-4 text-[#D4FF24]" />
          </div>
          <p className="mt-2 text-2xl font-black text-white">₹{Number(summary.totalRevenueInr || 0).toLocaleString()}</p>
          <p className="mt-1 text-xs text-slate-400">{summary.completedCount} successful orders</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Coins Credited</span>
            <Coins className="w-4 h-4 text-[#D4FF24]" />
          </div>
          <p className="mt-2 text-2xl font-black text-[#D4FF24]">{Number(summary.totalCoinsCredited || 0).toLocaleString()}</p>
          <p className="mt-1 text-xs text-slate-400">Auto-credited from verified orders</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Pending / Active</span>
            <Clock className="w-4 h-4 text-[#1558C9]" />
          </div>
          <p className="mt-2 text-2xl font-black text-white">{summary.pendingCount}</p>
          <p className="mt-1 text-xs text-slate-400">Awaiting verified confirmation</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Failed / Expired</span>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-black text-white">{summary.failedCount}</p>
          <p className="mt-1 text-xs text-slate-400">Out of {summary.totalOrders} total orders</p>
        </div>
      </div>

      {/* Merchant UPI & Automatic Verification Configuration */}
      <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#D4FF24]" />
              Merchant UPI &amp; Payment Verification Settings
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Configure your verified Merchant UPI ID for dynamic QR generation. Secret gateway keys must be set in backend environment variables (never stored in client code).
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              selectedProviderReady
                ? 'bg-[#D4FF24]/15 text-[#D4FF24] border-[#D4FF24]/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
          >
            {selectedProviderReady ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
            {selectedProviderReady ? 'Auto-Verification Active' : 'Env Secrets Needed for Auto-Credit'}
          </span>
        </div>

        {loadingConfig ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading payment configuration...</div>
        ) : (
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Merchant UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={config.merchantUpiId}
                  onChange={(e) => setConfig((c) => ({ ...c, merchantUpiId: e.target.value }))}
                  placeholder="e.g. donghuatamil@okaxis or merchant@upi"
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#1558C9] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Merchant Display Name
                </label>
                <input
                  type="text"
                  value={config.merchantName}
                  onChange={(e) => setConfig((c) => ({ ...c, merchantName: e.target.value }))}
                  placeholder="Donghua Tamil"
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#1558C9] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Automatic Verification Provider
                </label>
                <select
                  value={config.verificationProvider}
                  onChange={(e) => setConfig((c) => ({ ...c, verificationProvider: e.target.value }))}
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                >
                  {PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:col-span-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    QR Expiry (Mins)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={60}
                    value={config.qrExpiryMinutes}
                    onChange={(e) => setConfig((c) => ({ ...c, qrExpiryMinutes: Number(e.target.value || 15) }))}
                    className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    USD Rate (₹ / $1)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    step="0.5"
                    value={config.usdExchangeRate}
                    onChange={(e) => setConfig((c) => ({ ...c, usdExchangeRate: Number(e.target.value || 84) }))}
                    className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-2.5 w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={config.upiEnabled}
                      onChange={(e) => setConfig((c) => ({ ...c, upiEnabled: e.target.checked }))}
                      className="h-4 w-4 accent-[#1558C9]"
                    />
                    <span className="text-sm font-semibold text-white">Indian UPI On</span>
                  </label>
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-2.5 w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={config.internationalEnabled}
                      onChange={(e) => setConfig((c) => ({ ...c, internationalEnabled: e.target.checked }))}
                      className="h-4 w-4 accent-[#1558C9]"
                    />
                    <span className="text-sm font-semibold text-white">International On</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Backend Env Secret Status */}
            <div className="rounded-xl border border-white/10 bg-[#030407]/80 p-3.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Backend Environment Secret Status (Vercel / Server Env)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300">Airpay Keys</span>
                  <span className={envSecrets.airpayConfigured ? 'text-[#D4FF24] font-bold' : 'text-slate-500 font-semibold'}>
                    {envSecrets.airpayConfigured ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300">Razorpay Keys</span>
                  <span className={envSecrets.razorpayConfigured ? 'text-[#D4FF24] font-bold' : 'text-slate-500 font-semibold'}>
                    {envSecrets.razorpayConfigured ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300">Cashfree Keys</span>
                  <span className={envSecrets.cashfreeConfigured ? 'text-[#D4FF24] font-bold' : 'text-slate-500 font-semibold'}>
                    {envSecrets.cashfreeConfigured ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300">Webhook Secret</span>
                  <span className={envSecrets.webhookSecretConfigured ? 'text-[#D4FF24] font-bold' : 'text-slate-500 font-semibold'}>
                    {envSecrets.webhookSecretConfigured ? 'Configured' : 'Not Set'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1558C9] hover:bg-[#1b67e8] disabled:opacity-60 px-5 py-2.5 text-sm font-bold text-white transition"
              >
                <Save className="w-4 h-4" />
                {savingConfig ? 'Saving...' : 'Save Payment Settings'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Transactions List */}
      <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#1558C9]" />
            Payment Transactions ({payments.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id || 'all'}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  statusFilter === f.id
                    ? 'bg-[#1558C9] text-white border-[#1558C9]'
                    : 'bg-[#030407] text-slate-300 border-white/10 hover:border-white/25'
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => loadPayments(statusFilter)}
              className="p-2 rounded-lg border border-white/10 bg-[#030407] text-slate-300 hover:text-white transition"
              title="Refresh payments"
            >
              <RefreshCw className={`w-4 h-4 ${loadingPayments ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loadingPayments ? (
          <div className="py-10 text-center text-sm text-slate-400">Loading payment transactions...</div>
        ) : payments.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-white/10 bg-[#030407]/50 text-sm text-slate-400">
            No payment transactions found for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 uppercase text-[11px] tracking-wider">
                  <th className="py-3 pr-4">Order / Ref</th>
                  <th className="py-3 pr-4">Customer</th>
                  <th className="py-3 pr-4">Package</th>
                  <th className="py-3 pr-4">Amount</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {payments.map((p) => {
                  const badge = STATUS_BADGES[p.status] || STATUS_BADGES.pending;
                  return (
                    <tr key={p.id || p.orderId} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 align-top">
                        <div className="font-mono font-bold text-white text-xs">{p.orderId}</div>
                        <div className="font-mono text-[11px] text-slate-400">Ref: {p.transactionRef || '-'}</div>
                        {p.gatewayPaymentId && (
                          <div className="font-mono text-[11px] text-[#D4FF24]">UTR/PayID: {p.gatewayPaymentId}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top">
                        <div className="font-bold text-white">{p.customerName}</div>
                        <div className="text-xs text-slate-400">
                          {p.customerMobile || p.customerEmail || '-'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 align-top">
                        <div className="font-semibold text-white">{p.packageName}</div>
                        <div className="text-xs text-[#D4FF24] font-bold">+{p.coins} Coins</div>
                      </td>
                      <td className="py-3 pr-4 align-top font-bold text-white">
                        <div>{p.currency === 'USD' ? `$${p.amount}` : `₹${p.amount}`}</div>
                        <span className="inline-block mt-0.5 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">
                          {p.paymentRegion === 'international' ? 'International' : 'Indian UPI'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 align-top">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.cls}`}>
                          {p.status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 pr-4 align-top text-xs text-slate-400 whitespace-nowrap">
                        {new Date(p.completedAt || p.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

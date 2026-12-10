import { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Globe,
  IndianRupee,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  XCircle,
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

function formatTxAmount(amount, currency) {
  if (currency === 'USD') return `$${Number(amount).toFixed(2)}`;
  if (currency === 'LKR') return `LKR ${Number(amount).toLocaleString()}`;
  return `₹${Number(amount).toLocaleString()}`;
}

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
    cashfreeMode: 'production',
    indiaEnabled: true,
    sriLankaEnabled: true,
    sriLankaCurrency: 'USD',
    lkrExchangeRate: 3.55,
    usdExchangeRate: 84,
    orderExpiryMinutes: 15,
  });
  const [envSecrets, setEnvSecrets] = useState({
    cashfreeConfigured: false,
    clientIdSet: false,
    clientSecretSet: false,
  });
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadPayments = useCallback(async (filter = statusFilter) => {
    setLoadingPayments(true);
    try {
      const data = await api.getAdminPayments(filter);
      setSummary(
        data.summary || {
          totalOrders: 0,
          completedCount: 0,
          pendingCount: 0,
          failedCount: 0,
          totalRevenueInr: 0,
          totalCoinsCredited: 0,
        }
      );
      setPayments(Array.isArray(data.payments) ? data.payments : []);
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to load Cashfree transactions');
    } finally {
      setLoadingPayments(false);
    }
  }, [statusFilter, onNotice]);

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const data = await api.getAdminPaymentConfig();
      setConfig({
        cashfreeMode: data.cashfreeMode === 'sandbox' ? 'sandbox' : 'production',
        indiaEnabled: data.indiaEnabled !== false,
        sriLankaEnabled: data.sriLankaEnabled !== false,
        sriLankaCurrency: data.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD',
        lkrExchangeRate: Number(data.lkrExchangeRate || 3.55),
        usdExchangeRate: Number(data.usdExchangeRate || 84),
        orderExpiryMinutes: Number(data.orderExpiryMinutes || 15),
      });
      if (data.envSecrets) {
        setEnvSecrets(data.envSecrets);
      }
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to load Cashfree configuration');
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
        cashfreeMode: res.cashfreeMode === 'sandbox' ? 'sandbox' : 'production',
        indiaEnabled: res.indiaEnabled !== false,
        sriLankaEnabled: res.sriLankaEnabled !== false,
        sriLankaCurrency: res.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD',
        lkrExchangeRate: Number(res.lkrExchangeRate || 3.55),
        usdExchangeRate: Number(res.usdExchangeRate || 84),
        orderExpiryMinutes: Number(res.orderExpiryMinutes || 15),
      });
      if (res.envSecrets) {
        setEnvSecrets(res.envSecrets);
      }
      onNotice?.('success', 'Cashfree gateway settings saved.');
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to save Cashfree settings');
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Verified Orders</span>
            <IndianRupee className="w-4 h-4 text-[#D4FF24]" />
          </div>
          <p className="mt-2 text-2xl font-black text-white">{summary.completedCount}</p>
          <p className="mt-1 text-xs text-slate-400">
            ₹{Number(summary.totalRevenueInr || 0).toLocaleString()} gross volume
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Coins Credited</span>
            <Coins className="w-4 h-4 text-[#D4FF24]" />
          </div>
          <p className="mt-2 text-2xl font-black text-[#D4FF24]">
            {Number(summary.totalCoinsCredited || 0).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400">Auto-credited via Cashfree</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Pending</span>
            <Clock className="w-4 h-4 text-[#1558C9]" />
          </div>
          <p className="mt-2 text-2xl font-black text-white">{summary.pendingCount}</p>
          <p className="mt-1 text-xs text-slate-400">Awaiting Cashfree confirmation</p>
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

      {/* Cashfree Configuration */}
      <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#D4FF24]" />
              Cashfree Payment Gateway Settings (India &amp; Sri Lanka)
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Cashfree is the active payment gateway. Store Cashfree API credentials in backend environment variables only.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              envSecrets.cashfreeConfigured
                ? 'bg-[#D4FF24]/15 text-[#D4FF24] border-[#D4FF24]/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
          >
            {envSecrets.cashfreeConfigured ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5" />
            )}
            {envSecrets.cashfreeConfigured ? 'Cashfree Keys Configured' : 'Cashfree Env Keys Needed'}
          </span>
        </div>

        {loadingConfig ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading Cashfree settings...</div>
        ) : (
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Cashfree Environment
                </label>
                <select
                  value={config.cashfreeMode}
                  onChange={(e) => setConfig((c) => ({ ...c, cashfreeMode: e.target.value }))}
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                >
                  <option value="production">Production (Live)</option>
                  <option value="sandbox">Sandbox (Testing)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Sri Lanka Currency
                </label>
                <select
                  value={config.sriLankaCurrency}
                  onChange={(e) => setConfig((c) => ({ ...c, sriLankaCurrency: e.target.value }))}
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                >
                  <option value="USD">USD (US Dollar)</option>
                  <option value="LKR">LKR (Sri Lankan Rupee)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Order Expiry (Mins)
                </label>
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={config.orderExpiryMinutes}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, orderExpiryMinutes: Number(e.target.value || 15) }))
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  USD Rate (₹ per $1)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step="0.5"
                  value={config.usdExchangeRate}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, usdExchangeRate: Number(e.target.value || 84) }))
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  LKR Rate (LKR per ₹1)
                </label>
                <input
                  type="number"
                  min={0.1}
                  max={100}
                  step="0.05"
                  value={config.lkrExchangeRate}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, lkrExchangeRate: Number(e.target.value || 3.55) }))
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white focus:border-[#1558C9] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-end">
                <label className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#030407] px-3 py-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.indiaEnabled}
                    onChange={(e) => setConfig((c) => ({ ...c, indiaEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#1558C9]"
                  />
                  <span className="text-xs font-semibold text-white">India (IN)</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#030407] px-3 py-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.sriLankaEnabled}
                    onChange={(e) => setConfig((c) => ({ ...c, sriLankaEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#1558C9]"
                  />
                  <span className="text-xs font-semibold text-white">Sri Lanka (LK)</span>
                </label>
              </div>
            </div>

            {/* Cashfree Env Status */}
            <div className="rounded-xl border border-white/10 bg-[#030407]/80 p-3.5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Backend Cashfree Environment Variables
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300 font-mono">CASHFREE_CLIENT_ID</span>
                  <span className={envSecrets.clientIdSet ? 'text-[#D4FF24] font-bold' : 'text-slate-500'}>
                    {envSecrets.clientIdSet ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300 font-mono">CASHFREE_CLIENT_SECRET</span>
                  <span className={envSecrets.clientSecretSet ? 'text-[#D4FF24] font-bold' : 'text-slate-500'}>
                    {envSecrets.clientSecretSet ? 'Configured' : 'Missing'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 shrink-0" />
                Confirm in your Cashfree Merchant Dashboard that International Payments (USD/LKR) are enabled before accepting Sri Lanka payments.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1558C9] hover:bg-[#1b67e8] disabled:opacity-60 px-5 py-2.5 text-sm font-bold text-white transition"
              >
                <Save className="w-4 h-4" />
                {savingConfig ? 'Saving...' : 'Save Cashfree Settings'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Cashfree Transactions List */}
      <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#1558C9]" />
            Cashfree Transactions ({payments.length})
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
          <div className="py-10 text-center text-sm text-slate-400">Loading Cashfree transactions...</div>
        ) : payments.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-white/10 bg-[#030407]/50 text-sm text-slate-400">
            No Cashfree transactions found for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 uppercase text-[11px] tracking-wider">
                  <th className="py-3 pr-4">Transaction ID</th>
                  <th className="py-3 pr-4">User</th>
                  <th className="py-3 pr-4">Package</th>
                  <th className="py-3 pr-4">Amount &amp; Country</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Date &amp; Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {payments.map((p) => {
                  const badge = STATUS_BADGES[p.status] || STATUS_BADGES.pending;
                  return (
                    <tr key={p.id || p.orderId} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 align-top">
                        <div className="font-mono font-bold text-white text-xs">{p.orderId}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          Ref: {p.transactionRef || '-'}
                        </div>
                        {p.gatewayPaymentId && (
                          <div className="font-mono text-[11px] text-[#D4FF24]">
                            CF Pay ID: {p.gatewayPaymentId}
                          </div>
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
                        <div>{formatTxAmount(p.amount, p.currency)}</div>
                        <span className="inline-block mt-0.5 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">
                          {p.paymentCountry === 'LK' ? 'Sri Lanka' : 'India'} ({p.currency || 'INR'})
                        </span>
                      </td>
                      <td className="py-3 pr-4 align-top">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.cls}`}
                        >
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

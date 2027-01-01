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
import AdminRewardProvidersTab from './AdminRewardProvidersTab';
import AdminUserDetailView from './AdminUserDetailView';

const STATUS_FILTERS = [
  { id: '', label: 'All' },
  { id: 'completed', label: 'Successful' },
  { id: 'pending', label: 'Pending' },
  { id: 'processing', label: 'Processing' },
  { id: 'failed', label: 'Failed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'expired', label: 'Expired' },
  { id: 'refunds', label: 'Refunds' },
];

const STATUS_BADGES = {
  completed: { label: 'Successful', cls: 'bg-[#D4FF24]/15 text-[#D4FF24] border-[#D4FF24]/40' },
  pending: { label: 'Pending', cls: 'bg-[#1558C9]/20 text-blue-300 border-[#1558C9]/45' },
  processing: { label: 'Processing', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  failed: { label: 'Failed', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
  cancelled: { label: 'Cancelled', cls: 'bg-white/10 text-slate-300 border-white/20' },
  expired: { label: 'Expired', cls: 'bg-white/5 text-slate-400 border-white/15' },
};

const MANUAL_PROFILE_STATUSES = new Set(['failed', 'cancelled', 'expired']);

function isManualProfilePayment(payment) {
  return Boolean(payment?.userId && MANUAL_PROFILE_STATUSES.has(payment.status));
}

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
  const [reconcileBusy, setReconcileBusy] = useState('');
  const [reconcileIds, setReconcileIds] = useState({});
  const [profilePayment, setProfilePayment] = useState(null);
  const [profileDetail, setProfileDetail] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [config, setConfig] = useState({
    cashfreeMode: 'production',
    indiaEnabled: true,
    sriLankaEnabled: true,
    sriLankaCurrency: 'USD',
    lkrExchangeRate: 3.55,
    usdExchangeRate: 84,
    orderExpiryMinutes: 15,
    adsEnabled: true,
    watchAdShortUrl: '',
    watchAdShortUrl1: '',
    watchAdShortUrl2: '',
    watchAdShortUrl3: '',
    watchAdApiEndpoint1: '',
    watchAdApiEndpoint2: '',
    watchAdEnabled1: true,
    watchAdEnabled2: true,
    watchAdEnabled3: true,
    watchAdDestinationKey: '',
    silverRewardPerAd: 5,
    adReward1: 0,
    adReward2: 0,
    adReward3: 0,
    adMinWatchSeconds: 15,
    adCooldownSeconds: 0,
    adCycleCooldownHours: 12,
    adCooldownMinutes1: 720,
    adCooldownMinutes2: 720,
    adCooldownMinutes3: 720,
    adDailyLimit: 6,
  });
  const [packages, setPackages] = useState([]);
  const [newPkg, setNewPkg] = useState({ name: '', coins: 50, priceInr: 90, badge: '' });
  const [savingPkg, setSavingPkg] = useState(false);
  const [coinStats, setCoinStats] = useState(null);
  const [envSecrets, setEnvSecrets] = useState({
    cashfreeConfigured: false,
    clientIdSet: false,
    clientSecretSet: false,
  });
  const [adApiStatus, setAdApiStatus] = useState({
    slot1Configured: false,
    slot2Configured: false,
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
      onNotice?.('error', err.message || 'Failed to load Razorpay transactions');
    } finally {
      setLoadingPayments(false);
    }
  }, [statusFilter, onNotice]);

  async function openPaymentProfile(payment) {
    if (!isManualProfilePayment(payment) || profileLoading) return;
    setProfilePayment(payment);
    setProfileDetail(null);
    setProfileLoading(true);
    try {
      const detail = await api.getAdminUserDetail(payment.userId);
      if (detail?.user?.id !== payment.userId) throw new Error('Customer profile could not be verified.');
      const latest = detail.purchases?.find(purchase => purchase.id === payment.id);
      if (!latest || !MANUAL_PROFILE_STATUSES.has(latest.status)) {
        throw new Error('Payment status changed or order is unavailable. Refresh transactions and verify the payment before granting benefits.');
      }
      setProfilePayment(prev => ({ ...prev, status: latest.status }));
      setProfileDetail(detail);
    } catch (err) {
      setProfilePayment(null);
      onNotice?.('error', err.message || 'Failed to open customer profile.');
    } finally {
      setProfileLoading(false);
    }
  }

  async function recheckProfilePayment(userId) {
    if (userId !== profilePayment?.userId || userId !== profileDetail?.user?.id) {
      throw new Error('Customer profile does not match the selected transaction.');
    }
    // A cancellation may later become captured. Refresh the user's purchase
    // history immediately before granting, and never treat a gateway capture
    // as an offline payment. This is still a manual wallet adjustment.
    const detail = await api.getAdminUserDetail(userId);
    const latest = detail.purchases?.find(purchase => purchase.id === profilePayment.id);
    if (detail?.user?.id !== userId || !latest || !MANUAL_PROFILE_STATUSES.has(latest.status)) {
      throw new Error('The selected order is no longer failed, cancelled or expired. Verify its latest payment status before granting.');
    }
    setProfileDetail(detail);
    setProfilePayment(prev => ({ ...prev, status: latest.status }));
  }

  async function applyProfileCoinAdjustment(userId, payload) {
    const note = String(payload.note || '').trim();
    if (!note) throw new Error('Enter a verified external payment reference or adjustment reason.');
    const orderNote = `Order ${profilePayment.orderId}: ${note}`;
    if (orderNote.length > 120) throw new Error('External payment reference is too long.');
    await recheckProfilePayment(userId);
    const result = await api.grantAdminUserCoins(userId, { ...payload, note: orderNote });
    setProfileDetail(prev => prev?.user?.id === userId ? {
      ...prev,
      user: { ...prev.user, ...result },
      transactions: result.transaction ? [result.transaction, ...(prev.transactions || [])] : prev.transactions,
    } : prev);
    onNotice?.('success', 'Wallet adjustment saved. Original payment status is unchanged.');
  }

  async function grantProfileAdFree(userId) {
    await recheckProfilePayment(userId);
    const result = await api.grantAdminAdFree(userId);
    setProfileDetail(prev => prev?.user?.id === userId ? { ...prev, user: result.user } : prev);
    onNotice?.('success', '30 days of Ad-Free access granted. Original payment status is unchanged.');
  }

  function closePaymentProfile() {
    setProfilePayment(null);
    setProfileDetail(null);
    loadPayments(statusFilter);
  }

  async function reconcilePayment(orderId) {
    const paymentId = (reconcileIds[orderId] || '').trim();
    if (!/^pay_[A-Za-z0-9]+$/.test(paymentId) || reconcileBusy) return;
    setReconcileBusy(orderId);
    try {
      const result = await api.reconcileLiveGoldPayment(orderId, paymentId);
      if (!result?.completed) throw new Error('Payment not verified');
      onNotice?.('success', 'Verified payment. 50 Gold Coins credited once.');
      await loadPayments();
    } catch (err) {
      onNotice?.('error', err.message || 'Verification failed; do not pay again.');
    } finally {
      setReconcileBusy('');
    }
  }

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const [data, pkgs, stats] = await Promise.all([
        api.getAdminPaymentConfig(),
        api.getAdminCoinPackages().catch(() => []),
        api.getAdminCoinStats().catch(() => null),
      ]);
      setConfig({
        cashfreeMode: data.cashfreeMode === 'sandbox' ? 'sandbox' : 'production',
        indiaEnabled: data.indiaEnabled !== false,
        sriLankaEnabled: data.sriLankaEnabled !== false,
        sriLankaCurrency: data.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD',
        lkrExchangeRate: Number(data.lkrExchangeRate || 3.55),
        usdExchangeRate: Number(data.usdExchangeRate || 84),
        orderExpiryMinutes: Number(data.orderExpiryMinutes || 15),
        adsEnabled: data.adsEnabled !== false,
        watchAdShortUrl: data.watchAdShortUrl || '',
        watchAdShortUrl1: data.watchAdShortUrl1 ?? data.watchAdShortUrl ?? '',
        watchAdShortUrl2: data.watchAdShortUrl2 || '',
        watchAdShortUrl3: data.watchAdShortUrl3 || '',
        watchAdApiEndpoint1: data.watchAdApiEndpoint1 || '',
        watchAdApiEndpoint2: data.watchAdApiEndpoint2 || '',
        watchAdEnabled1: data.watchAdEnabled1 !== false,
        watchAdEnabled2: data.watchAdEnabled2 !== false,
        watchAdEnabled3: data.watchAdEnabled3 !== false,
        watchAdDestinationKey: data.watchAdDestinationKey || '',
        silverRewardPerAd: Number(data.silverRewardPerAd || 5),
        adReward1: Number(data.adReward1 ?? 0),
        adReward2: Number(data.adReward2 ?? 0),
        adReward3: Number(data.adReward3 ?? 0),
        adMinWatchSeconds: Number(data.adMinWatchSeconds || 15),
        adCooldownSeconds: Number(data.adCooldownSeconds ?? 0),
        adCycleCooldownHours: Number(data.adCycleCooldownHours ?? 12),
        adCooldownMinutes1: Number(data.adCooldownMinutes1 ?? 720),
        adCooldownMinutes2: Number(data.adCooldownMinutes2 ?? 720),
        adCooldownMinutes3: Number(data.adCooldownMinutes3 ?? 720),
        adDailyLimit: Number(data.adDailyLimit || 6),
      });
      if (data.envSecrets) {
        setEnvSecrets(data.envSecrets);
      }
      if (data.adApiStatus) {
        setAdApiStatus(data.adApiStatus);
      }
      setPackages(Array.isArray(pkgs) ? pkgs : []);
      setCoinStats(stats);
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to load Razorpay configuration');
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
        adsEnabled: res.adsEnabled !== false,
        watchAdShortUrl: res.watchAdShortUrl || '',
        watchAdShortUrl1: res.watchAdShortUrl1 ?? res.watchAdShortUrl ?? '',
        watchAdShortUrl2: res.watchAdShortUrl2 || '',
        watchAdShortUrl3: res.watchAdShortUrl3 || '',
        watchAdApiEndpoint1: res.watchAdApiEndpoint1 || '',
        watchAdApiEndpoint2: res.watchAdApiEndpoint2 || '',
        watchAdEnabled1: res.watchAdEnabled1 !== false,
        watchAdEnabled2: res.watchAdEnabled2 !== false,
        watchAdEnabled3: res.watchAdEnabled3 !== false,
        watchAdDestinationKey: res.watchAdDestinationKey || '',
        silverRewardPerAd: Number(res.silverRewardPerAd || 5),
        adReward1: Number(res.adReward1 ?? 0),
        adReward2: Number(res.adReward2 ?? 0),
        adReward3: Number(res.adReward3 ?? 0),
        adMinWatchSeconds: Number(res.adMinWatchSeconds || 15),
        adCooldownSeconds: Number(res.adCooldownSeconds ?? 0),
        adCycleCooldownHours: Number(res.adCycleCooldownHours ?? 12),
        adCooldownMinutes1: Number(res.adCooldownMinutes1 ?? 720),
        adCooldownMinutes2: Number(res.adCooldownMinutes2 ?? 720),
        adCooldownMinutes3: Number(res.adCooldownMinutes3 ?? 720),
        adDailyLimit: Number(res.adDailyLimit || 6),
      });
      if (res.envSecrets) {
        setEnvSecrets(res.envSecrets);
      }
      onNotice?.('success', 'Razorpay & Smart Link Ad settings saved.');
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to save Razorpay settings');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTogglePkg = async (pkg) => {
    try {
      const updated = await api.updateAdminCoinPackage(pkg.id, { active: !pkg.active });
      setPackages((prev) => prev.map((p) => (p.id === pkg.id ? updated : p)));
      onNotice?.('success', `Package "${pkg.name}" ${updated.active ? 'activated' : 'paused'}.`);
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to update package');
    }
  };

  const handleCreatePkg = async (e) => {
    e.preventDefault();
    if (!newPkg.name.trim()) return;
    setSavingPkg(true);
    try {
      const created = await api.createAdminCoinPackage(newPkg);
      setPackages((prev) => [...prev, created]);
      setNewPkg({ name: '', coins: 50, priceInr: 90, badge: '' });
      onNotice?.('success', `Added Gold Coin package "${created.name}".`);
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to create Gold Coin package');
    } finally {
      setSavingPkg(false);
    }
  };

  if (profilePayment) {
    const paymentBadge = STATUS_BADGES[profilePayment.status] || STATUS_BADGES.pending;
    return (
      <div className="payment-admin space-y-4">
        <div className="rounded-2xl border border-amber-500/30 bg-[#0b1120] p-4 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-white">Selected payment</span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${paymentBadge.cls}`}>{paymentBadge.label}</span>
            <span className="font-bold text-white">{formatTxAmount(profilePayment.amount, profilePayment.currency)}</span>
          </div>
          <div className="text-sm text-slate-200">
            {profilePayment.packageName} · {profilePayment.goldCoins ?? profilePayment.coins} Gold
            {profilePayment.silverCoins > 0 ? ` · ${profilePayment.silverCoins} Silver` : ''}
            {profilePayment.adFree ? ` · ${profilePayment.adFreeDays || 30} days Ad-Free` : ''}
          </div>
          <div className="break-all font-mono text-xs text-slate-400">Order: {profilePayment.orderId}</div>
          <p className="text-xs text-amber-200">
            Confirm the actual payment receipt and check that this order has not already received benefits or been captured. A delayed gateway payment could still complete.
            {' '}Manual wallet adjustments and Ad-Free grants do not mark this gateway transaction as paid or add verified revenue.
          </p>
        </div>
        <AdminUserDetailView
          key={profilePayment.userId}
          detail={profileDetail}
          loading={profileLoading}
          backLabel="Back to Transactions"
          coinNoteRequired
          coinNoteMaxLength={Math.max(1, 120 - `Order ${profilePayment.orderId}: `.length)}
          onBack={closePaymentProfile}
          onApplyCoinAdjustment={applyProfileCoinAdjustment}
          onGrantAdFree={grantProfileAdFree}
        />
      </div>
    );
  }

  return (
    <div className="payment-admin space-y-6">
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
          <p className="mt-1 text-xs text-slate-400">Auto-credited via Razorpay</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0b1120] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Pending</span>
            <Clock className="w-4 h-4 text-[#1558C9]" />
          </div>
          <p className="mt-2 text-2xl font-black text-white">{summary.pendingCount}</p>
          <p className="mt-1 text-xs text-slate-400">Awaiting Razorpay confirmation</p>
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
              Payment Gateway Settings (India — INR)
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Razorpay is the active payment gateway. Store Razorpay API credentials in backend environment variables only.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              envSecrets.razorpayConfigured
                ? 'bg-[#D4FF24]/15 text-[#D4FF24] border-[#D4FF24]/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
          >
            {envSecrets.razorpayConfigured ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5" />
            )}
            {envSecrets.razorpayConfigured ? 'Razorpay Keys Configured' : 'Razorpay Env Keys Needed'}
          </span>
        </div>

        {loadingConfig ? (
          <div className="py-8 text-center text-sm text-slate-400">Loading Razorpay settings...</div>
        ) : (
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Razorpay Environment
                </label>
                <output className="block rounded-xl border border-white/15 bg-[#030407] px-3.5 py-2.5 text-sm text-white">
                  {envSecrets.razorpayConfigured ? envSecrets.razorpayMode : 'Keys missing'}
                </output>
                <p className="mt-1 text-xs text-slate-400">Mode comes from the server key ID. Check UPI availability in Razorpay.</p>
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

              <div className="flex items-end">
                <label className="flex w-full items-center gap-2 rounded-xl border border-white/15 bg-[#030407] px-3 py-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.indiaEnabled}
                    onChange={(e) => setConfig((c) => ({ ...c, indiaEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#1558C9]"
                  />
                  <span className="text-xs font-semibold text-white">India (INR) Enabled</span>
                </label>
              </div>
            </div>

            {/* Watch Ad Link Generator & Silver Coin Configuration */}
            <div className="rounded-xl border border-slate-400/20 bg-[#030407]/80 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Watch Ad Link Generator &amp; Silver Coin Rewards
                </p>
                <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.adsEnabled}
                    onChange={(e) => setConfig((c) => ({ ...c, adsEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#1558C9]"
                  />
                  Silver Ad Rewards Enabled
                </label>
              </div>

              {/* Generated Destination URL to paste into external link shorteners */}
              <div className="rounded-xl border border-[#1558C9]/30 bg-[#0b1120] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#6DA2FF]">
                    Step 1: Copy This Destination URL Into Your External URL Shortener
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const origin = ['donghuatamil.site', 'www.donghuatamil.site'].includes(window.location.hostname)
                          ? 'https://www.donghuatamil.site' : window.location.origin;
                        const destUrl = `${origin}/watch-ad-complete/${config.watchAdDestinationKey}`;
                        navigator.clipboard?.writeText(destUrl);
                        onNotice?.('success', 'Copied Watch Ad Destination URL to clipboard.');
                      }}
                      className="rounded-lg bg-[#D4FF24] px-3 py-1 text-[11px] font-extrabold text-[#030407] hover:brightness-95"
                    >
                      Copy Destination URL
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm('Generate a new destination URL? Previously generated URLs will remain accepted to avoid breaking existing ad links.')) return;
                        try {
                          const updated = await api.updateAdminPaymentConfig({
                            ...config,
                            regenerateWatchAdKey: true,
                          });
                          setConfig((c) => ({
                            ...c,
                            watchAdDestinationKey: updated.watchAdDestinationKey || '',
                          }));
                          onNotice?.('success', 'Generated a new destination. Previously generated URLs remain valid.');
                        } catch (err) {
                          onNotice?.('error', err.message || 'Failed to regenerate URL');
                        }
                      }}
                      className="rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/10"
                    >
                      Generate New URL
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  readOnly
                  value={
                    config.watchAdDestinationKey
                      ? `${typeof window !== 'undefined' ? (['donghuatamil.site','www.donghuatamil.site'].includes(window.location.hostname) ? 'https://www.donghuatamil.site' : window.location.origin) : ''}/watch-ad-complete/${config.watchAdDestinationKey}`
                      : 'Loading...'
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#030407] px-3 py-2 font-mono text-[11px] text-emerald-300 focus:outline-none"
                />
              </div>

              {/* Independent 3-Link Smart Link Management */}
              <div className="rounded-xl border border-[#1558C9]/30 bg-[#0b1120] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
                      Dynamic URL Shortener &amp; Smart Link Providers
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      All active and inactive reward providers are synchronized directly with the centralized database (VPLink, Arolinks, GPLinks, InShortURL, EarnSip, NowShort, and any custom providers).
                    </p>
                  </div>
                </div>

                <AdminRewardProvidersTab showNotice={onNotice} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Silver / Ad
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={config.silverRewardPerAd}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, silverRewardPerAd: Number(e.target.value || 5) }))
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#0b1120] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Min Watch (s)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={config.adMinWatchSeconds}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, adMinWatchSeconds: Number(e.target.value || 15) }))
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#0b1120] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Cycle Cooldown (h)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={72}
                    value={config.adCycleCooldownHours}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, adCycleCooldownHours: Number(e.target.value ?? 12) }))
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#0b1120] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Daily Limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={config.adDailyLimit}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, adDailyLimit: Number(e.target.value || 6) }))
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#0b1120] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Backend Razorpay Environment Status (booleans only; secrets are never exposed) */}
            <div className="rounded-xl border border-white/10 bg-[#030407]/80 p-3.5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Backend Razorpay Environment Variables
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300 font-mono">RAZORPAY_KEY_ID</span>
                  <span className={envSecrets.keyIdSet ? 'text-[#D4FF24] font-bold' : 'text-slate-500'}>
                    {envSecrets.keyIdSet ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300 font-mono">RAZORPAY_KEY_SECRET</span>
                  <span className={envSecrets.keySecretSet ? 'text-[#D4FF24] font-bold' : 'text-slate-500'}>
                    {envSecrets.keySecretSet ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2">
                  <span className="text-slate-300 font-mono">RAZORPAY_WEBHOOK_SECRET</span>
                  <span className={envSecrets.webhookSecretSet ? 'text-[#D4FF24] font-bold' : 'text-slate-500'}>
                    {envSecrets.webhookSecretSet ? 'Configured' : 'Optional'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                The secret key stays on the server. In Razorpay → Account &amp; Settings → Business website detail,
                confirm the live checkout origin is approved for this merchant account. Current website{' '}
                <strong className="break-all">{window.location.origin}</strong>.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0b1120] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Razorpay Webhook URL (POST) · payment.captured, order.paid, payment.failed, refund.processed
                  </span>
                  <code className="block truncate text-[11px] text-[#D4FF24]">
                    https://www.donghuatamil.site/api/coins/razorpay/webhook
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      'https://www.donghuatamil.site/api/coins/razorpay/webhook'
                    );
                    onNotice?.('success', 'Copied Razorpay Webhook URL.');
                  }}
                  className="shrink-0 rounded-lg bg-[#1558C9] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1045A1]"
                >
                  Copy Webhook URL
                </button>
              </div>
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
                        {p.refunds?.map(refund => (
                          <div key={refund.refundId} className="text-xs text-amber-300">
                            Refund ₹{(refund.amountPaise / 100).toFixed(2)} · {refund.refundId}
                            {refund.paymentId === p.gatewayPaymentId && ' · Review wallet and access'}
                          </div>
                        ))}
                        {p.gatewayPaymentId && (
                          <div className="font-mono text-[11px] text-[#D4FF24]">
                            Payment ID: {p.gatewayPaymentId}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 align-top">
                        {isManualProfilePayment(p) ? (
                          <button type="button" onClick={() => openPaymentProfile(p)}
                            className="text-left font-bold text-[#8BB8FF] underline decoration-[#548EFF]/50 underline-offset-2 hover:text-white"
                            aria-label={`Open profile for ${p.customerName}`}>
                            {p.customerName}
                            <span className="block text-[11px] font-medium text-slate-300">Open Profile &amp; Wallet</span>
                          </button>
                        ) : (
                          <div className="font-bold text-white">{p.customerName}</div>
                        )}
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
                        {/^LIVE(?:29|69|99)P-[a-f0-9]{48}$/.test(p.orderId || '') && ['pending', 'processing', 'expired'].includes(p.status) && (
                          <div className="mt-2 flex flex-col gap-1 min-w-[160px]">
                            <input aria-label="Razorpay payment ID" placeholder="pay_..." value={reconcileIds[p.orderId] || ''}
                              onChange={e => setReconcileIds(prev => ({ ...prev, [p.orderId]: e.target.value }))}
                              className="rounded-lg border border-white/15 bg-[#030407] px-2 py-1 text-xs text-white" />
                            <button type="button" disabled={Boolean(reconcileBusy) || !/^pay_[A-Za-z0-9]+$/.test((reconcileIds[p.orderId] || '').trim())}
                              onClick={() => reconcilePayment(p.orderId)}
                              className="rounded-lg bg-blue-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-40">
                              {reconcileBusy === p.orderId ? 'Verifying…' : 'Verify captured payment'}
                            </button>
                          </div>
                        )}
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

      {/* Gold Coin Packages Manager */}
      <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
          <Coins className="w-5 h-5 text-[#D4FF24]" />
          Gold Coin Packages ({packages.length})
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-[#030407] px-4 py-3 text-xs"
            >
              <div>
                <p className="font-bold text-white">{pkg.name}</p>
                <p className="text-[#D4FF24] font-extrabold">
                  {pkg.coins} Gold Coins — ₹{pkg.priceInr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleTogglePkg(pkg)}
                className={`rounded-lg px-2.5 py-1 font-bold border ${
                  pkg.active
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/15 bg-white/5 text-slate-400'
                }`}
              >
                {pkg.active ? 'Active' : 'Paused'}
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreatePkg} className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
          <input
            type="text"
            required
            placeholder="Package Name"
            value={newPkg.name}
            onChange={(e) => setNewPkg((p) => ({ ...p, name: e.target.value }))}
            className="col-span-2 rounded-xl border border-white/15 bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <input
            type="number"
            min={1}
            required
            placeholder="Coins"
            value={newPkg.coins}
            onChange={(e) => setNewPkg((p) => ({ ...p, coins: Number(e.target.value || 50) }))}
            className="rounded-xl border border-white/15 bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <input
            type="number"
            min={1}
            required
            placeholder="Price ₹"
            value={newPkg.priceInr}
            onChange={(e) => setNewPkg((p) => ({ ...p, priceInr: Number(e.target.value || 90) }))}
            className="rounded-xl border border-white/15 bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            disabled={savingPkg}
            className="rounded-xl bg-[#1558C9] px-3 py-2 text-xs font-bold text-white hover:bg-[#1b67e8] disabled:opacity-60"
          >
            {savingPkg ? 'Adding...' : '+ Add Package'}
          </button>
        </form>
      </section>

      {/* Ad Reward Statistics & Suspicious Activity */}
      {coinStats && (
        <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm space-y-5">
          <h2 className="text-lg font-extrabold text-white">
            Smart Link Ad Verification &amp; Reward History
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-white/10 bg-[#030407] p-3.5">
              <span className="text-slate-400">Total Sessions</span>
              <p className="mt-1 text-xl font-black text-white">
                {coinStats.adStats?.totalAdSessions ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#030407] p-3.5">
              <span className="text-slate-400">Pending</span>
              <p className="mt-1 text-xl font-black text-amber-300">
                {coinStats.adStats?.pendingAdCount ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#030407] p-3.5">
              <span className="text-slate-400">Verified</span>
              <p className="mt-1 text-xl font-black text-[#6DA2FF]">
                {coinStats.adStats?.verifiedAdCount ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#030407] p-3.5">
              <span className="text-slate-400">Completed / Claimed</span>
              <p className="mt-1 text-xl font-black text-emerald-400">
                {coinStats.adStats?.totalAdClaims ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#030407] p-3.5">
              <span className="text-slate-400">Failed / Rejected</span>
              <p className="mt-1 text-xl font-black text-rose-400">
                {coinStats.adStats?.rejectedAdCount ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#030407] p-3.5">
              <span className="text-slate-400">Silver Distributed</span>
              <p className="mt-1 text-xl font-black text-[#D4FF24]">
                {coinStats.adStats?.totalSilverDistributed ?? 0}
              </p>
            </div>
          </div>

          {Array.isArray(coinStats.adStats?.recentSessions) &&
            coinStats.adStats.recentSessions.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#030407] text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">User</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Method</th>
                      <th className="px-3 py-2.5">Silver</th>
                      <th className="px-3 py-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {coinStats.adStats.recentSessions.slice(0, 15).map((s) => (
                      <tr key={s.id} className="hover:bg-white/5">
                        <td className="px-3 py-2 font-semibold text-white">
                          {s.userName}{' '}
                          <span className="block text-[10px] font-normal text-slate-400">
                            {s.userMobile}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              s.status === 'claimed'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : s.status === 'verified'
                                  ? 'bg-[#1558C9]/30 text-[#6DA2FF]'
                                  : s.status === 'started'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-300">{s.verificationMethod || 'pending'}</td>
                        <td className="px-3 py-2 font-bold text-slate-200">+{s.rewardCoins}</td>
                        <td className="px-3 py-2 text-slate-400">
                          {s.rejectionReason || (s.status === 'claimed' ? 'Completed' : '-')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </section>
      )}
    </div>
  );
}

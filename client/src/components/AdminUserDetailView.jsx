import { useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Coins,
  Mail,
  Phone,
  Receipt,
  ShieldCheck,
  Unlock,
  Upload,
  User,
} from 'lucide-react';

function formatDateTime(iso) {
  if (!iso) return 'N/A';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'N/A';
  }
}

export default function AdminUserDetailView({
  detail,
  loading = false,
  onBack,
  backLabel = 'Back to Users List',
  coinNoteRequired = false,
  coinNoteMaxLength = 120,
  onApplyCoinAdjustment,
  onGrantAdFree,
  onUploadUserAvatar,
}) {
  const avatarInputRef = useRef(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [operation, setOperation] = useState('add');
  const [coinType, setCoinType] = useState('gold');
  const [coinAmount, setCoinAmount] = useState('50');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-2xl skeleton-shimmer" />
        <div className="h-64 rounded-2xl skeleton-shimmer" />
      </div>
    );
  }

  const user = detail?.user;
  if (!user) return null;

  const parsedAmount = Math.floor(Number(coinAmount));
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= 1 && parsedAmount <= 100000;
  const silverBalance = user.silverBalance ?? 0;
  const goldBalance = user.goldBalance ?? user.coinBalance ?? 0;
  const currentBalance = coinType === 'silver' ? silverBalance : goldBalance;
  const projectedBalance =
    operation === 'deduct'
      ? Math.max(0, currentBalance - (validAmount ? parsedAmount : 0))
      : currentBalance + (validAmount ? parsedAmount : 0);

  function handleRequestConfirm(e) {
    e.preventDefault();
    setLocalError('');
    if (!validAmount) {
      setLocalError('Enter a valid coin amount between 1 and 100,000.');
      return;
    }
    if (coinNoteRequired && !note.trim()) {
      setLocalError('Enter the verified external payment reference or reason for this adjustment.');
      return;
    }
    if (operation === 'deduct' && parsedAmount > currentBalance) {
      setLocalError(
        `Cannot deduct ${parsedAmount} ${coinType === 'silver' ? 'Silver' : 'Gold'} Coins; user only has ${currentBalance}.`
      );
      return;
    }
    setConfirming(true);
  }

  async function handleConfirmSubmit() {
    if (!validAmount || busy || (coinNoteRequired && !note.trim())) return;
    setBusy(true);
    setLocalError('');
    try {
      await onApplyCoinAdjustment(user.id, {
        operation,
        coinType,
        coins: parsedAmount,
        note: note.trim() || undefined,
      });
      setConfirming(false);
      setNote('');
    } catch (err) {
      setLocalError(err.message || 'Failed to update coin balance.');
    } finally {
      setBusy(false);
    }
  }

  const transactions = detail.transactions || [];
  const unlockedItems = detail.unlockedItems || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] px-4 py-2 text-xs font-bold text-[#6DA2FF] shadow-sm transition hover:bg-[#1558C9]/20"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </button>
      </div>

      {/* User Account Overview */}
      <div className="rounded-3xl border border-[#1558C9]/35 bg-gradient-to-r from-[#030407] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-7">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="flex flex-col items-center gap-1.5">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.displayName}
                  className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-lg ring-2 ring-white/30"
                />
              ) : (
                <div
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr ${
                    user.avatarColor || 'from-[#1045A1] to-[#D4FF24]'
                  } text-white shadow-lg ring-2 ring-white/30`}
                >
                  <User className="h-7 w-7" />
                </div>
              )}
              {onUploadUserAvatar && (
                <>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingAvatar(true);
                      setLocalError('');
                      try {
                        await onUploadUserAvatar(user.id, file);
                      } catch (err) {
                        setLocalError(err.message || 'Profile image upload failed');
                      } finally {
                        setUploadingAvatar(false);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-[10px] font-bold text-white transition hover:bg-white/25 disabled:opacity-50"
                  >
                    <Upload className="h-2.5 w-2.5" />
                    {uploadingAvatar ? 'Uploading...' : 'Photo'}
                  </button>
                </>
              )}
            </div>
            <div>
              <h2 className="font-display text-2xl font-extrabold text-white">
                {user.displayName}
              </h2>
              {user.bio && <p className="mt-1 text-xs text-blue-100">{user.bio}</p>}
              <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-blue-100">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-[#D4FF24]" />
                  {user.mobileNumber}
                </span>
                {user.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5 text-[#D4FF24]" />
                    {user.email}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-[#D4FF24]" />
                  Joined {formatDateTime(user.createdAt)}
                </span>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                  Language: {user.preferredLanguage || 'Tamil'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Gold Balance</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-[#D4FF24]">
              {goldBalance}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-300/20 bg-white/10 p-3.5">
            <p className="text-[11px] text-slate-200">Silver Balance</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white">
              {silverBalance}
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Gold Purchased</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white">
              {user.totalGoldPurchased ?? user.totalCoinsPurchased ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Silver Earned</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white">
              {user.totalSilverEarned ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Unlocked</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-[#D4FF24]">
              {detail.unlockedCount ?? unlockedItems.length}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
        <h3 className="flex items-center gap-2 font-bold text-white"><ShieldCheck className="h-5 w-5 text-emerald-400" /> Ad-Free access</h3>
        <p className="mt-2 text-sm text-[#CBD5E8]">
          {user.hasAdFreeAccess ? `Active until ${formatDateTime(user.adFreeSubscription?.expiresAt)}` : 'No active Ad-Free subscription'}
        </p>
        {onGrantAdFree && <button type="button" disabled={grantBusy} className="mt-3 rounded-xl bg-[#1558C9] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          onClick={async () => {
            if (!window.confirm(`Grant or extend Ad-Free access for ${user.displayName} by 30 days? No payment or coin balances will be changed.`)) return;
            setGrantBusy(true);
            setLocalError('');
            try { await onGrantAdFree(user.id); }
            catch (err) { setLocalError(err.message || 'Unable to grant Ad-Free access.'); }
            finally { setGrantBusy(false); }
          }}>{grantBusy ? 'Granting…' : 'Grant 30 Days Ad-Free'}</button>}
        {localError && <p role="alert" className="mt-2 text-xs text-rose-300">{localError}</p>}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Manual Coin Management (Add / Adjust Coins with Confirmation) */}
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <Coins className="h-5 w-5 text-[#1558C9]" />
            Add / Manage User Coins
          </h3>
          <p className="mt-1 text-xs text-[#8496B8]">
            Every Admin coin update is logged in the transaction history.
          </p>

          <form onSubmit={handleRequestConfirm} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'gold', label: 'Gold Coins' },
                { id: 'silver', label: 'Silver Coins' },
              ].map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => {
                    setCoinType(ct.id);
                    setConfirming(false);
                    setLocalError('');
                  }}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    coinType === ct.id
                      ? ct.id === 'gold'
                        ? 'border-[#D4FF24] bg-[#D4FF24]/15 text-[#D4FF24]'
                        : 'border-slate-200 bg-slate-200/15 text-white'
                      : 'border-[#1558C9]/35 bg-[#111624] text-[#94A3C0]'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'add', label: 'Add Coins (+)' },
                { id: 'deduct', label: 'Deduct Coins (-)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setOperation(opt.id);
                    setConfirming(false);
                    setLocalError('');
                  }}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    operation === opt.id
                      ? 'border-[#1558C9] bg-[#1558C9] text-white'
                      : 'border-[#1558C9]/35 bg-[#111624] text-[#CBD5E8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Number of Coins *
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                required
                value={coinAmount}
                onChange={(e) => {
                  setCoinAmount(e.target.value);
                  setConfirming(false);
                }}
                placeholder="e.g. 50"
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-sm font-bold text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                {coinNoteRequired ? 'External payment reference / adjustment reason *' : 'Admin Note / Reason (optional)'}
              </label>
              <input
                type="text"
                required={coinNoteRequired}
                maxLength={coinNoteMaxLength}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setConfirming(false);
                }}
                placeholder={coinNoteRequired ? 'Verified UTR / receipt reference' : 'e.g. Manual top-up, Support bonus'}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>

            {localError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-300">
                {localError}
              </p>
            )}

            {!confirming ? (
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
              >
                <Coins className="h-4 w-4 text-[#D4FF24]" />
                {operation === 'add' ? 'Add Coins' : 'Deduct Coins'}
              </button>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-4 text-xs text-[#E8EEFF]">
                <p className="font-bold">
                  Confirm {operation === 'add' ? `adding +${parsedAmount}` : `deducting -${parsedAmount}`}{' '}
                  Coins for {user.displayName}?
                </p>
                <p>
                  Balance change: <strong>{currentBalance}</strong> →{' '}
                  <strong className="text-[#6DA2FF]">{projectedBalance} Coins</strong>
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleConfirmSubmit}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1558C9] py-2 text-xs font-extrabold text-white hover:bg-[#1045A1] disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {busy ? 'Applying...' : 'Confirm & Apply'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                    className="rounded-lg border border-[#253252] bg-[#111624] px-4 py-2 text-xs font-semibold text-[#CBD5E8] hover:bg-[#1C2640]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>

        {/* User Coin Transaction History */}
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-7">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <Receipt className="h-5 w-5 text-[#1558C9]" />
            User Coin Transactions ({transactions.length})
          </h3>

          {transactions.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-[#1558C9]/35 bg-[#111624] p-6 text-center text-xs text-[#8496B8]">
              No coin transactions recorded for this user yet.
            </p>
          ) : (
            <div className="mt-4 max-h-[360px] divide-y divide-[#1C2640] overflow-y-auto rounded-xl border border-[#1C2640]">
              {transactions.map((tx) => {
                const isCredit = tx.direction === 'credit';
                return (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-white">
                          {tx.episodeName || tx.description}
                        </span>
                        {tx.type === 'admin_grant' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#1558C9]/15 px-2 py-0.5 text-[10px] font-bold text-[#6DA2FF]">
                            <ShieldCheck className="h-2.5 w-2.5" />
                            Admin{tx.performedByName ? `: ${tx.performedByName}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#8496B8]">
                        {formatDateTime(tx.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-display text-sm font-extrabold ${
                          isCredit ? 'text-emerald-400' : 'text-[#6DA2FF]'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {tx.coins}
                      </p>
                      <p className="text-[11px] text-[#8496B8]">Bal: {tx.balanceAfter}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {unlockedItems.length > 0 && (
            <div className="mt-6">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#CBD5E8]">
                <Unlock className="h-3.5 w-3.5 text-[#1558C9]" />
                Unlocked Premium Content ({unlockedItems.length})
              </h4>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {unlockedItems.slice(0, 12).map((item) => (
                  <span
                    key={item.id}
                    className="rounded-lg border border-[#1C2640] bg-[#111624] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E8]"
                  >
                    {item.title} ({item.coinsSpent} Coins)
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

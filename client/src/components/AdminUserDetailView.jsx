import { useState } from 'react';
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
  onApplyCoinAdjustment,
}) {
  const [operation, setOperation] = useState('add');
  const [coinAmount, setCoinAmount] = useState('50');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');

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
  const currentBalance = user.coinBalance ?? 0;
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
    if (operation === 'deduct' && parsedAmount > currentBalance) {
      setLocalError(`Cannot deduct ${parsedAmount} Coins; user only has ${currentBalance} Coins.`);
      return;
    }
    setConfirming(true);
  }

  async function handleConfirmSubmit() {
    if (!validAmount) return;
    setBusy(true);
    setLocalError('');
    try {
      await onApplyCoinAdjustment(user.id, {
        operation,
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
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-[#1045A1] shadow-sm transition hover:bg-blue-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Users List
        </button>
      </div>

      {/* User Account Overview */}
      <div className="rounded-3xl border border-blue-200 bg-gradient-to-r from-[#030407] to-[#1045A1] p-6 text-white shadow-blueGlow sm:p-7">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr ${
                user.avatarColor || 'from-[#1045A1] to-[#D4FF24]'
              } text-white shadow-lg ring-2 ring-white/30`}
            >
              <User className="h-7 w-7" />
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

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Current Coin Balance</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-[#D4FF24]">
              {currentBalance}
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Total Purchased</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white">
              {user.totalCoinsPurchased ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Total Spent</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white">
              {user.totalCoinsSpent ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5">
            <p className="text-[11px] text-blue-200">Episodes Unlocked</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-[#D4FF24]">
              {detail.unlockedCount ?? unlockedItems.length}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Manual Coin Management (Add / Adjust Coins with Confirmation) */}
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-cardBlue lg:col-span-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <Coins className="h-5 w-5 text-[#1558C9]" />
            Add / Manage User Coins
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Every Admin coin update is logged in the transaction history.
          </p>

          <form onSubmit={handleRequestConfirm} className="mt-4 space-y-4">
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
                      : 'border-blue-200 bg-[#F4F7FB] text-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                className="w-full rounded-xl border border-blue-200 bg-[#F4F7FB] px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-[#1558C9] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Admin Note / Reason (optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Manual top-up, Support bonus"
                className="w-full rounded-xl border border-blue-200 bg-[#F4F7FB] px-3.5 py-2 text-xs text-slate-900 focus:border-[#1558C9] focus:bg-white focus:outline-none"
              />
            </div>

            {localError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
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
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <p className="font-bold">
                  Confirm {operation === 'add' ? `adding +${parsedAmount}` : `deducting -${parsedAmount}`}{' '}
                  Coins for {user.displayName}?
                </p>
                <p>
                  Balance change: <strong>{currentBalance}</strong> →{' '}
                  <strong className="text-[#1045A1]">{projectedBalance} Coins</strong>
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
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>

        {/* User Coin Transaction History */}
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-cardBlue lg:col-span-7">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <Receipt className="h-5 w-5 text-[#1558C9]" />
            User Coin Transactions ({transactions.length})
          </h3>

          {transactions.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-blue-200 bg-[#F4F7FB] p-6 text-center text-xs text-slate-500">
              No coin transactions recorded for this user yet.
            </p>
          ) : (
            <div className="mt-4 max-h-[360px] divide-y divide-blue-50 overflow-y-auto rounded-xl border border-blue-100">
              {transactions.map((tx) => {
                const isCredit = tx.direction === 'credit';
                return (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {tx.episodeName || tx.description}
                        </span>
                        {tx.type === 'admin_grant' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1045A1]">
                            <ShieldCheck className="h-2.5 w-2.5" />
                            Admin{tx.performedByName ? `: ${tx.performedByName}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {formatDateTime(tx.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-display text-sm font-extrabold ${
                          isCredit ? 'text-emerald-600' : 'text-[#1045A1]'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {tx.coins}
                      </p>
                      <p className="text-[11px] text-slate-500">Bal: {tx.balanceAfter}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {unlockedItems.length > 0 && (
            <div className="mt-6">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                <Unlock className="h-3.5 w-3.5 text-[#1558C9]" />
                Unlocked Premium Content ({unlockedItems.length})
              </h4>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {unlockedItems.slice(0, 12).map((item) => (
                  <span
                    key={item.id}
                    className="rounded-lg border border-blue-100 bg-[#F4F7FB] px-2.5 py-1 text-[11px] font-semibold text-slate-700"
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

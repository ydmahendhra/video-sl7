import { memo } from 'react';
import { ArrowDownLeft, ArrowUpRight, Coins, Receipt, Sparkles, Unlock } from 'lucide-react';
import { Link } from 'react-router-dom';

function formatTxDate(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function CoinTransactionHistory({ wallet, loading = false }) {
  const transactions = wallet?.transactions || [];
  const purchases = wallet?.purchases || [];
  const unlockedItems = wallet?.unlockedItems || [];

  return (
    <div className="space-y-6">
      {/* Coin Transaction History */}
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-cardBlue">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
            <Receipt className="h-5 w-5 text-[#2563EB]" />
            Coin Transaction History ({transactions.length})
          </h2>
          <Link
            to="/coins"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1D4ED8]"
          >
            <Coins className="h-3.5 w-3.5" />
            Buy Coins
          </Link>
        </div>

        {loading ? (
          <div className="mt-4 space-y-2.5">
            <div className="h-14 rounded-xl skeleton-shimmer" />
            <div className="h-14 rounded-xl skeleton-shimmer" />
          </div>
        ) : transactions.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-blue-200 bg-[#F8FAFC] p-6 text-center text-sm text-slate-500">
            No coin transactions yet. Purchased coins and episode unlocks will appear here.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-blue-50 overflow-hidden rounded-xl border border-blue-100">
            {transactions.map((tx) => {
              const isCredit = tx.direction === 'credit';
              return (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 text-sm transition hover:bg-blue-50/30"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isCredit
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-blue-50 text-[#2563EB]'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-semibold text-slate-900">
                          {tx.episodeName || tx.description}
                        </p>
                        {tx.type === 'admin_grant' && (
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                            Admin{tx.performedByName ? ` • ${tx.performedByName}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className="capitalize">{tx.type.replace('_', ' ')}</span> •{' '}
                        {formatTxDate(tx.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p
                      className={`font-display text-sm font-extrabold ${
                        isCredit ? 'text-emerald-600' : 'text-[#1D4ED8]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {tx.coins} Coins
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Balance: <strong>{tx.balanceAfter}</strong> Coins
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Purchase Orders & Unlocked Episodes Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Coin Purchase History */}
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-cardBlue">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <Sparkles className="h-4.5 w-4.5 text-[#2563EB]" />
            Coin Purchase History ({purchases.length})
          </h3>
          {purchases.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No coin package purchases recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {purchases.map((order) => (
                <div
                  key={order.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-[#F8FAFC] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">
                      {order.packageName} ({order.coins} Coins)
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {formatTxDate(order.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-extrabold text-[#1D4ED8]">₹{order.amount}</p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        order.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-700'
                          : order.status === 'pending'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Permanently Unlocked Premium Episodes */}
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-cardBlue">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <Unlock className="h-4.5 w-4.5 text-[#2563EB]" />
            Unlocked Premium Episodes ({unlockedItems.length})
          </h3>
          {unlockedItems.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No premium episodes unlocked yet. Unlocked episodes stay accessible anytime without
              paying again.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {unlockedItems.slice(0, 8).map((u) => {
                const targetUrl =
                  u.targetType === 'movie'
                    ? `/watch/movie/${u.contentSlug || u.targetId}`
                    : `/watch/${u.contentSlug}/${u.episodeNumber || 1}`;
                return (
                  <Link
                    key={u.id}
                    to={targetUrl}
                    className="flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-[#F8FAFC] px-3.5 py-2.5 transition hover:border-[#2563EB] hover:bg-blue-50/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{u.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Unlocked {formatTxDate(u.unlockedAt)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                      {u.coinsSpent} Coins
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default memo(CoinTransactionHistory);

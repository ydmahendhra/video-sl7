import { memo, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Coins, Receipt, Sparkles, Unlock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';

const TX_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'silver_earned', label: 'Silver Earned' },
  { id: 'gold_purchased', label: 'Gold Purchased' },
  { id: 'deductions', label: 'Usage & Deductions' },
];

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
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  const [filter, setFilter] = useState('all');
  const transactions = wallet?.transactions || [];
  const purchases = wallet?.purchases || [];
  const unlockedItems = wallet?.unlockedItems || [];

  const filteredTransactions = useMemo(() => {
    if (filter === 'silver_earned') {
      return transactions.filter((t) => t.coinType === 'silver' && t.direction === 'credit');
    }
    if (filter === 'gold_purchased') {
      return transactions.filter((t) => t.coinType !== 'silver' && t.direction === 'credit');
    }
    if (filter === 'deductions') {
      return transactions.filter((t) => t.direction === 'debit');
    }
    return transactions;
  }, [transactions, filter]);

  return (
    <div className="space-y-6">
      {/* Coin Transaction History */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
            <Receipt className="h-5 w-5 text-[#1558C9]" />
            Coin Transaction History ({filteredTransactions.length})
          </h2>
          <Link
            to="/coins"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1558C9] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1045A1]"
          >
            <Coins className="h-3.5 w-3.5" />
            Buy Gold Coins
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {TX_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                filter === f.id
                  ? 'border-[#1558C9] bg-[#1558C9] text-white'
                  : 'border-[#1C2640] bg-[#111624] text-[#94A3C0] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="mt-4 space-y-2.5">
            <div className="h-14 rounded-xl skeleton-shimmer" />
            <div className="h-14 rounded-xl skeleton-shimmer" />
          </div>
        ) : filteredTransactions.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-[#1558C9]/35 bg-[#111624] p-6 text-center text-sm text-[#8496B8]">
            No matching transactions yet. Earn Silver Coins by watching ads or purchase Gold Coins.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#1C2640] overflow-hidden rounded-xl border border-[#1C2640]">
            {filteredTransactions.map((tx) => {
              const isCredit = tx.direction === 'credit';
              const isSilver = tx.coinType === 'silver';
              return (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 bg-[#0B0E17] px-4 py-3 text-sm transition hover:bg-[#1558C9]/10"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isCredit
                          ? isLight
                            ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                            : isSilver
                              ? 'bg-slate-200/15 text-slate-200'
                              : 'bg-emerald-500/15 text-emerald-400'
                          : isLight
                            ? 'bg-rose-50 text-[#B91C1C] border border-rose-200'
                            : 'bg-[#1558C9]/15 text-[#6DA2FF]'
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
                        <p className="truncate font-semibold text-white">
                          {tx.episodeName || tx.description}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isSilver
                              ? isLight
                                ? 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]'
                                : 'bg-slate-300/15 text-slate-200 border border-slate-300/30'
                              : isLight
                                ? 'bg-amber-50 text-[#92400E] border border-amber-300'
                                : 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
                          }`}
                        >
                          {isSilver ? 'Silver' : 'Gold'}
                        </span>
                        {tx.type === 'admin_grant' && (
                          <span className="rounded-full bg-[#1558C9]/15 px-2 py-0.5 text-[10px] font-bold text-[#6DA2FF]">
                            Admin{tx.performedByName ? ` • ${tx.performedByName}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#8496B8]">
                        <span className="capitalize">{tx.type.replace('_', ' ')}</span> •{' '}
                        {formatTxDate(tx.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p
                      className={`font-display text-sm font-extrabold ${
                        isCredit
                          ? isLight
                            ? 'text-[#047857]'
                            : isSilver
                              ? 'text-slate-100'
                              : 'text-emerald-400'
                          : isLight
                            ? 'text-[#B91C1C]'
                            : 'text-[#6DA2FF]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {tx.coins} {isSilver ? 'Silver' : 'Gold'}
                    </p>
                    <p className="text-[11px] text-[#8496B8]">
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
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <Sparkles className="h-4.5 w-4.5 text-[#1558C9]" />
            Coin Purchase History ({purchases.length})
          </h3>
          {purchases.length === 0 ? (
            <p className="mt-4 text-xs text-[#8496B8]">
              No coin package purchases recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {purchases.map((order) => (
                <div
                  key={order.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#111624] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">
                      {order.packageName} ({order.coins} Coins)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#8496B8]">
                      {formatTxDate(order.createdAt)}
                    </p>
                    <p className="break-all text-xs text-[#94A3C0]">{order.orderId}</p>
                    {order.refunds?.map(refund => (
                      <p key={refund.refundId} className="break-all text-xs font-bold text-amber-300">
                        Refund processed · ₹{(refund.amountPaise / 100).toFixed(2)} · {refund.refundId}
                      </p>
                    ))}
                    <a
                      href={`mailto:slanime777@gmail.com?subject=${encodeURIComponent('Payment review ' + order.orderId)}`}
                      className="inline-block py-1 text-xs text-[#6DA2FF] underline"
                    >
                      Request payment review
                    </a>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-extrabold text-[#6DA2FF]">₹{order.amount}</p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        order.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : order.status === 'pending'
                            ? 'bg-[#D4FF24]/15 text-[#D4FF24]'
                            : 'bg-slate-200 text-[#94A3C0]'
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
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <Unlock className="h-4.5 w-4.5 text-[#1558C9]" />
            Unlocked Premium Episodes ({unlockedItems.length})
          </h3>
          {unlockedItems.length === 0 ? (
            <p className="mt-4 text-xs text-[#8496B8]">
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
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#111624] px-3.5 py-2.5 transition hover:border-[#1558C9] hover:bg-[#1558C9]/15"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">{u.title}</p>
                      <p className="mt-0.5 text-[11px] text-[#8496B8]">
                        Unlocked {formatTxDate(u.unlockedAt)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#1558C9]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#6DA2FF]">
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

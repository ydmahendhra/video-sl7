import AdminInsights from './AdminInsights';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  Coins,
  CreditCard,
  Film,
  Flame,
  Globe,
  Layers,
  ListVideo,
  Lock,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
  Tv,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import { getOptimizedImageUrl, handleImageFallback } from '../utils/image';

const PERIOD_OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'This Year' },
  { id: '12m', label: 'Last 12 months' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom Range' },
];

function DonutChart({ title, icon: Icon, segments = [], totalLabel = 'Total' }) {
  const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1558C9]/20 text-[#D4FF24]">
            <Icon className="h-4 w-4" />
          </span>
          <h3 className="font-display text-sm font-bold text-white">{title}</h3>
        </div>
        <span className="rounded-full border border-white/10 bg-[#030407] px-2.5 py-0.5 text-[11px] font-semibold text-[#8496B8]">
          {total.toLocaleString()} {totalLabel}
        </span>
      </div>

      <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row lg:flex-col 2xl:flex-row">
        <div className="relative h-32 w-32 shrink-0">
          <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90">
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke="var(--brand-border)"
              strokeWidth="16"
            />
            {total > 0 &&
              segments.map((seg) => {
                const val = Number(seg.value) || 0;
                if (val <= 0) return null;
                const dash = (val / total) * circumference;
                const offset = -cumulative;
                cumulative += dash;
                return (
                  <circle
                    key={seg.label}
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                    className="transition-all duration-500"
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8496B8]">
              {totalLabel}
            </span>
            <span className="font-display text-xl font-extrabold text-white">
              {total.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="min-w-0 w-full flex-1 space-y-2.5">
          {segments.map((seg) => {
            const val = Number(seg.value) || 0;
            const pct = total > 0 ? Math.round((val / total) * 100) : 0;
            return (
              <div
                key={seg.label}
                className="flex items-center justify-between rounded-xl border border-white/5 bg-[#030407]/70 px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-[#CBD5E8]">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  {seg.label}
                </span>
                <span className="font-bold text-white">
                  {val.toLocaleString()}{' '}
                  <span className="text-[10px] font-normal text-[#8496B8]">({pct}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function HorizontalBarCard({ title, icon: Icon, items = [], barColor = '#1558C9' }) {
  const maxVal = Math.max(1, ...items.map((i) => Number(i.count) || 0));
  return (
    <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1558C9]/20 text-[#D4FF24]">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="font-display text-sm font-bold text-white">{title}</h3>
      </div>

      {items.length === 0 ? (
        <p className="mt-6 text-center text-xs text-[#8496B8]">No data available yet.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => {
            const pct = Math.max(8, Math.round(((Number(item.count) || 0) / maxVal) * 100));
            return (
              <div key={item.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#CBD5E8]">{item.name}</span>
                  <span className="font-bold text-white">{item.count}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#030407]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: barColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDashboardTab({
  adminName = 'Admin',
  onNavigateTab,
  onSelectUser,
}) {
  const [period, setPeriod] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hotTab, setHotTab] = useState('donghua');

  const loadAnalytics = useCallback(async () => {
    if (period === 'custom' && !startDate) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminDashboardAnalytics({
        period,
        ...(period === 'custom' ? { startDate, endDate } : {}),
      });
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const todayFormatted = useMemo(
    () =>
      new Date()
        .toLocaleDateString('en-US', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
        .toUpperCase(),
    []
  );

  const ov = data?.overview || {};
  const na = data?.needsAttention || {};
  const charts = data?.charts || {};
  const hot = data?.hotContent || {};
  const latest = data?.latestActivity || {};

  const kpiCards = [
    {
      label: 'Total Users',
      value: ov.totalUsers ?? 0,
      sub: `${ov.activeUsers ?? 0} active • ${ov.totalArtists ?? 0} artists`,
      icon: Users,
      accent: 'text-[#6DA2FF] bg-[#1558C9]/20 border-[#1558C9]/40',
    },
    {
      label: 'Donghua Series',
      value: ov.totalDonghua ?? 0,
      sub: `${ov.ongoingDonghua ?? 0} ongoing • ${ov.completedDonghua ?? 0} completed`,
      icon: Tv,
      accent: 'text-[#D4FF24] bg-[#D4FF24]/15 border-[#D4FF24]/35',
    },
    {
      label: 'Donghua Movies',
      value: ov.totalMovies ?? 0,
      sub: 'Full-length feature films',
      icon: Film,
      accent: 'text-sky-300 bg-sky-500/15 border-sky-400/35',
    },
    {
      label: 'Total Episodes',
      value: ov.totalEpisodes ?? 0,
      sub: `${ov.freeEpisodes ?? 0} free • ${ov.premiumEpisodes ?? 0} premium`,
      icon: ListVideo,
      accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35',
    },
    {
      label: 'User Comments',
      value: ov.totalComments ?? 0,
      sub: 'Community discussions',
      icon: MessageSquare,
      accent: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/35',
    },
    {
      label: 'Revenue (Coin Sales)',
      value: `₹${Number(ov.totalRevenueInr || 0).toLocaleString()}`,
      sub: `${ov.goldPurchasesCount ?? 0} orders • ${ov.goldPurchaseUsers ?? 0} buyers`,
      icon: Wallet,
      accent: 'text-[#D4FF24] bg-[#D4FF24]/15 border-[#D4FF24]/35',
    },
    {
      label: 'Silver Coins Earned',
      value: ov.silverEarned ?? 0,
      sub: `${ov.adClaimsCount ?? 0} claims • ${ov.silverClaimUsers ?? 0} users`,
      icon: Sparkles,
      accent: 'text-slate-200 bg-slate-400/15 border-slate-300/35',
    },
    {
      label: 'Active Visitors',
      value: ov.activeVisitorsInPeriod ?? 0,
      sub: `${ov.newEpisodeViewsInPeriod ?? 0} episode views`,
      icon: TrendingUp,
      accent: 'text-amber-300 bg-amber-400/15 border-amber-400/35',
    },
    {
      label: 'New Users',
      value: ov.newUsersInPeriod ?? 0,
      sub: `Selected period (${period})`,
      icon: UserPlus,
      accent: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/35',
    },
    {
      label: 'Active Users',
      value: ov.activeUsers ?? 0,
      sub: `${ov.blockedUsers ?? 0} blocked accounts`,
      icon: UserCheck,
      accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35',
    },
  ];

  const trend = charts.activityTrend || [];
  const maxTrend = Math.max(
    1,
    ...trend.map((d) => Math.max(d.registrations || 0, d.unlocks || 0, d.purchases || 0))
  );

  return (
    <div className="admin-overview space-y-6">
      {/* 1. Hero Greeting Banner + Date Filters */}
      <section className="overview-banner">
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wide">
              <Calendar size={15} /> {todayFormatted}
            </p>
            <h2 className="mt-2 break-words font-display text-2xl font-bold sm:text-3xl">
              {greeting}, {adminName}
            </h2>
          </div>
          <div className="flex gap-2">
            <select aria-label="Dashboard period" value={period} onChange={e => setPeriod(e.target.value)}
              className="rounded-xl border border-white/20 bg-white px-3 py-2 text-sm font-semibold text-slate-900">
              {PERIOD_OPTIONS.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
            </select>
            <button type="button" aria-label="Refresh analytics" title="Refresh analytics"
              onClick={loadAnalytics} disabled={loading || (period === 'custom' && !startDate)}
              className="rounded-xl border border-white/30 bg-white/10 p-3 hover:bg-white/20">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2">
          {[
            ['episodes', 'Episodes', ListVideo], ['movies', 'Movies', Film], ['users', 'Users', Users],
            ['payments', 'Payments', CreditCard],
          ].map(([tab, label, Icon]) => (
            <button type="button" key={tab} onClick={() => onNavigateTab?.(tab)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2.5 text-xs font-semibold hover:bg-white/25">
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="relative mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/15 bg-black/20 p-3 text-xs">
            <label className="flex items-center gap-2">
              <span className="font-semibold">From</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-white/20 bg-[#0B0E17] px-2.5 py-1 text-white focus:border-[#D4FF24] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="font-semibold">To</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-white/20 bg-[#0B0E17] px-2.5 py-1 text-white focus:border-[#D4FF24] focus:outline-none"
              />
            </label>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-300">
          {error}
        </div>
      )}

      {/* 2. Needs Attention */}
      <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <h3 className="font-display text-sm font-bold text-white sm:text-base">
            Needs Attention
          </h3>
        </div>

        <div className="review-grid grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          {[
            {
              title: 'Pending Payments',
              count: na.pendingPayments ?? 0,
              icon: CreditCard,
              color: 'text-[#D4FF24] bg-[#D4FF24]/15',
              tab: 'payments',
            },
            {
              title: 'Failed Transactions',
              count: na.failedPayments ?? 0,
              icon: AlertTriangle,
              color: 'text-rose-300 bg-rose-500/15',
              tab: 'payments',
            },
            {
              title: 'Blocked Users',
              count: na.blockedUsers ?? 0,
              icon: Lock,
              color: 'text-amber-300 bg-amber-500/15',
              tab: 'users',
            },
            {
              title: 'Security Alerts',
              count: na.securityAlerts ?? 0,
              icon: ShieldAlert,
              color: 'text-[#6DA2FF] bg-[#1558C9]/20',
              tab: 'security',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="flex flex-col justify-between rounded-xl border border-[#1C2640] bg-[#030407]/80 p-4 transition hover:border-[#1558C9]/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-2xl font-extrabold text-white">
                      {loading ? '—' : card.count}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[#8496B8]">{card.title}</p>
                  </div>
                  <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.color}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.(card.tab)}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#D4FF24] hover:underline"
                >
                  Review <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Platform Overview KPI Grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <BarChart3 className="h-4 w-4 text-[#D4FF24]" />
            Platform Overview
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {data?.analyticsResetAt && (
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                Baseline: {new Date(data.analyticsResetAt).toLocaleDateString()}
              </span>
            )}
            <span className="rounded-full border border-[#1C2640] bg-[#0B0E17] px-3 py-1 text-[11px] font-semibold text-[#8496B8]">
              {PERIOD_OPTIONS.find((p) => p.id === period)?.label || 'All Time'}
            </span>
          </div>
        </div>

        <div className="metric-grid grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue transition hover:border-[#1558C9]/60"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${card.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-[#8496B8]">
                      {card.label}
                    </p>
                    <p className="font-display text-xl font-extrabold text-white">
                      {loading ? '—' : card.value}
                    </p>
                  </div>
                </div>
                <p className="mt-2.5 truncate text-[11px] text-[#94A3C0]">{card.sub}</p>
              </div>
            );
          })}
        </div>
      </section>

      <AdminInsights charts={charts} overview={ov} Donut={DonutChart}/>
      {/* 4. Analytics & Interactive Charts */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <DonutChart
          title="Content Access Type"
          icon={Layers}
          totalLabel="Items"
          segments={[
            { label: 'Free Content', value: charts.contentAccess?.free || 0, color: '#10B981' },
            { label: 'Premium Gold', value: charts.contentAccess?.premiumGold || 0, color: '#FBBF24' },
            { label: 'Premium Silver', value: charts.contentAccess?.premiumSilver || 0, color: '#94A3B8' },
          ]}
        />

        <DonutChart
          title="Payment Status"
          icon={CreditCard}
          totalLabel="Orders"
          segments={[
            { label: 'Completed', value: charts.paymentStatus?.completed || 0, color: '#10B981' },
            { label: 'Pending', value: charts.paymentStatus?.pending || 0, color: '#D4FF24' },
            { label: 'Failed', value: charts.paymentStatus?.failed || 0, color: '#F43F5E' },
            { label: 'Cancelled', value: charts.paymentStatus?.cancelled || 0, color: '#64748B' },
          ]}
        />

        <DonutChart
          title="Coin Economy"
          icon={Coins}
          totalLabel="Coins"
          segments={[
            { label: 'Silver Earned', value: charts.coinEconomy?.silverEarned || 0, color: '#CBD5E1' },
            { label: 'Gold Purchased', value: charts.coinEconomy?.goldPurchased || 0, color: '#FBBF24' },
            { label: 'Coins Spent', value: charts.coinEconomy?.coinsSpent || 0, color: '#1558C9' },
          ]}
        />
      </section>

      {/* 5. 7-Day Activity Trend + Top Genres & Languages */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1558C9]/20 text-[#D4FF24]">
                <TrendingUp className="h-4 w-4" />
              </span>
              <h3 className="font-display text-sm font-bold text-white">7-Day Activity Trend</h3>
            </div>
          </div>

          <div className="mt-5 flex h-44 items-end justify-between gap-2 border-b border-[#1C2640] pb-2">
            {trend.map((day) => (
              <div key={day.key} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <div className="flex h-32 w-full items-end justify-center gap-0.5">
                  <div
                    title={`Users: ${day.registrations}`}
                    className="w-2.5 rounded-t bg-[#1558C9] transition-all"
                    style={{
                      height: `${Math.max(0, Math.round((day.registrations / maxTrend) * 100))}%`,
                    }}
                  />
                  <div
                    title={`Unlocks: ${day.unlocks}`}
                    className="w-2.5 rounded-t bg-[#D4FF24] transition-all"
                    style={{
                      height: `${Math.max(0, Math.round((day.unlocks / maxTrend) * 100))}%`,
                    }}
                  />
                  <div
                    title={`Purchases: ${day.purchases}`}
                    className="w-2.5 rounded-t bg-emerald-400 transition-all"
                    style={{
                      height: `${Math.max(0, Math.round((day.purchases / maxTrend) * 100))}%`,
                    }}
                  />
                </div>
                <span className="text-[10px] font-semibold text-[#8496B8]">{day.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-[#94A3C0]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1558C9]" /> New Users
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D4FF24]" /> Unlocks
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Purchases
            </span>
          </div>
        </div>

        <HorizontalBarCard
          title="Top Genres"
          icon={Flame}
          items={charts.topGenres || []}
          barColor="#1558C9"
        />

        <HorizontalBarCard
          title="Top Languages"
          icon={Globe}
          items={charts.topLanguages || []}
          barColor="#D4FF24"
        />
      </section>

      {/* 6. HOT CONTENT Section */}
      <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#D4FF24]/15 text-[#D4FF24]">
              <Flame className="h-4 w-4" />
            </span>
            <h3 className="font-display text-base font-bold text-white">Hot Content</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'donghua', label: 'Top Donghua', targetTab: 'donghua' },
              { id: 'movies', label: 'Top Movies', targetTab: 'movies' },
              { id: 'episodes', label: 'Latest Episodes', targetTab: 'episodes' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setHotTab(t.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  hotTab === t.id
                    ? 'bg-[#1558C9] text-white'
                    : 'border border-[#1C2640] bg-[#030407] text-[#94A3C0] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                onNavigateTab?.(
                  hotTab === 'movies' ? 'movies' : hotTab === 'episodes' ? 'episodes' : 'donghua'
                )
              }
              className="ml-1 inline-flex items-center gap-1 text-xs font-bold text-[#D4FF24] hover:underline"
            >
              View All <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {hotTab === 'donghua' &&
            (hot.topDonghua || []).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab?.('donghua')}
                className="flex items-center gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/80 p-3 text-left transition hover:border-[#1558C9]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#D4FF24]/15 text-xs font-extrabold text-[#D4FF24]">
                  #{idx + 1}
                </span>
                <img
                  src={getOptimizedImageUrl(item.poster, 120)}
                  alt={item.title}
                  loading="lazy"
                  onError={handleImageFallback}
                  className="h-14 w-10 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-white">{item.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#8496B8]">
                    {item.episodeCount} eps • {item.status}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                  <Star className="h-3 w-3 fill-current" />
                  {item.rating}
                </span>
              </button>
            ))}

          {hotTab === 'movies' &&
            (hot.topMovies || []).map((movie, idx) => (
              <button
                key={movie.id}
                type="button"
                onClick={() => onNavigateTab?.('movies')}
                className="flex items-center gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/80 p-3 text-left transition hover:border-[#1558C9]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#D4FF24]/15 text-xs font-extrabold text-[#D4FF24]">
                  #{idx + 1}
                </span>
                <img
                  src={getOptimizedImageUrl(movie.poster, 120)}
                  alt={movie.title}
                  loading="lazy"
                  onError={handleImageFallback}
                  className="h-14 w-10 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-white">{movie.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#8496B8]">
                    {movie.accessType === 'premium' ? `Premium (${movie.coinPrice} coins)` : 'Free'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                  <Star className="h-3 w-3 fill-current" />
                  {movie.rating}
                </span>
              </button>
            ))}

          {hotTab === 'episodes' &&
            (hot.latestEpisodes || []).map((ep) => (
              <button
                key={ep.id}
                type="button"
                onClick={() => onNavigateTab?.('episodes')}
                className="flex items-center gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/80 p-3 text-left transition hover:border-[#1558C9]"
              >
                <img
                  src={getOptimizedImageUrl(ep.poster, 120)}
                  alt={ep.donghuaTitle}
                  loading="lazy"
                  onError={handleImageFallback}
                  className="h-14 w-10 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-white">
                    {ep.donghuaTitle}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#8496B8]">
                    EP {ep.episodeNumber} • {ep.title}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                    ep.accessType === 'premium'
                      ? 'bg-[#D4FF24]/15 text-[#D4FF24]'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {ep.accessType === 'premium' ? `${ep.coinPrice} Coins` : 'Free'}
                </span>
              </button>
            ))}
        </div>
      </section>

      {/* 7. Latest Activity Grids */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Latest Registered Users */}
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
              <Users className="h-4 w-4 text-[#6DA2FF]" />
              Latest Registered Users
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab?.('users')}
              className="text-xs font-bold text-[#D4FF24] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="space-y-2.5">
            {(latest.users || []).length === 0 ? (
              <p className="text-xs text-[#8496B8]">No registered users yet.</p>
            ) : (
              latest.users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    onSelectUser?.(u.id);
                    onNavigateTab?.('users');
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/75 px-3.5 py-2.5 text-left transition hover:border-[#1558C9]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{u.displayName}</p>
                    <p className="text-[11px] text-[#8496B8]">
                      {u.mobileNumber} • {new Date(u.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="rounded-full bg-slate-400/15 px-2 py-0.5 font-semibold text-slate-200">
                      {u.silverBalance}S
                    </span>
                    <span className="rounded-full bg-amber-400/15 px-2 py-0.5 font-semibold text-amber-300">
                      {u.goldBalance}G
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Latest Coin Purchases */}
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
              <CreditCard className="h-4 w-4 text-[#D4FF24]" />
              Latest Coin Purchases
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab?.('payments')}
              className="text-xs font-bold text-[#D4FF24] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="space-y-2.5">
            {(latest.purchases || []).length === 0 ? (
              <p className="text-xs text-[#8496B8]">No coin purchases recorded yet.</p>
            ) : (
              latest.purchases.map((p) => (
                <div
                  key={p.orderId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/75 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{p.userName}</p>
                    <p className="text-[11px] text-[#8496B8]">
                      {p.packageName} ({p.coins} Coins) • {new Date(p.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-[#D4FF24]">
                      {p.currency} {Number(p.amount).toLocaleString()}
                    </p>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        p.status === 'completed'
                          ? 'text-emerald-400'
                          : p.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Premium Unlocks */}
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
              <Sparkles className="h-4 w-4 text-amber-300" />
              Recent Premium Episode Unlocks
            </h3>
          </div>
          <div className="space-y-2.5">
            {(latest.unlocks || []).length === 0 ? (
              <p className="text-xs text-[#8496B8]">No premium unlocks yet.</p>
            ) : (
              latest.unlocks.map((ul) => (
                <div
                  key={ul.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/75 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{ul.title}</p>
                    <p className="text-[11px] text-[#8496B8]">
                      {ul.targetType} • {new Date(ul.unlockedAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    {ul.coinsSpent} {ul.coinType}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent User Comments */}
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
              <MessageSquare className="h-4 w-4 text-[#6DA2FF]" />
              Recent User Comments
            </h3>
          </div>
          <div className="space-y-2.5">
            {(latest.comments || []).length === 0 ? (
              <p className="text-xs text-[#8496B8]">No user comments yet.</p>
            ) : (
              latest.comments.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[#1C2640] bg-[#030407]/75 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{c.authorName}</span>
                    <span className="text-[10px] text-[#8496B8]">
                      {new Date(c.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[#94A3C0]">{c.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

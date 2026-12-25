import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  Heart,
  MessageSquare,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../api/client';

function formatDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

const PERIODS = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

export default function AdminAnalyticsTopViewsTab() {
  const [period, setPeriod] = useState('all');
  const [type, setType] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [topItems, setTopItems] = useState([]);
  const [loadingTop, setLoadingTop] = useState(true);

  const [selectedTitle, setSelectedTitle] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    let ignore = false;
    setLoadingTop(true);
    api
      .getAdminTopViews({ period, type, limit: 25, from: fromDate, to: toDate })
      .then((res) => {
        if (!ignore) setTopItems(Array.isArray(res?.items) ? res.items : []);
      })
      .catch(() => {
        if (!ignore) setTopItems([]);
      })
      .finally(() => {
        if (!ignore) setLoadingTop(false);
      });
    return () => {
      ignore = true;
    };
  }, [period, type, fromDate, toDate]);

  useEffect(() => {
    if (!selectedTitle) {
      setDetail(null);
      return;
    }
    let ignore = false;
    setLoadingDetail(true);
    api
      .getAdminContentAnalytics(selectedTitle.contentType, selectedTitle.id, {
        period,
        from: fromDate,
        to: toDate,
      })
      .then((res) => {
        if (!ignore) setDetail(res);
      })
      .catch(() => {
        if (!ignore) setDetail(null);
      })
      .finally(() => {
        if (!ignore) setLoadingDetail(false);
      });
    return () => {
      ignore = true;
    };
  }, [selectedTitle, period, fromDate, toDate]);

  const maxTrendViews = Math.max(
    1,
    ...(detail?.dailyTrend || []).map((d) => Number(d.views) || 0)
  );

  return (
    <div className="space-y-6">
      {/* Filter Header */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
              <TrendingUp className="h-5 w-5 text-[#D4FF24]" /> Content Analytics &amp; Dynamic Top Views
            </h2>
            <p className="mt-0.5 text-xs text-[#8496B8]">
              Real-time watch tracking, retention, completion rates, and ranked views from MongoDB.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'donghua', 'movie'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize transition ${
                  type === t
                    ? 'bg-[#1558C9] text-white'
                    : 'border border-[#1C2640] bg-[#030407] text-[#8496B8] hover:text-white'
                }`}
              >
                {t === 'all' ? 'All Content' : t === 'donghua' ? 'Donghua' : 'Movies'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                period === p.id
                  ? 'bg-[#D4FF24] text-[#030407]'
                  : 'border border-[#1C2640] bg-[#030407] text-[#CBD5E8] hover:border-[#1558C9]'
              }`}
            >
              {p.label}
            </button>
          ))}
          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-[#1C2640] bg-[#030407] px-2.5 py-1 text-xs text-white"
              />
              <span className="text-xs text-[#8496B8]">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-[#1C2640] bg-[#030407] px-2.5 py-1 text-xs text-white"
              />
            </div>
          )}
        </div>
      </div>

      {/* Detailed Title Analytics View */}
      {selectedTitle && (
        <div className="rounded-2xl border border-[#1558C9]/60 bg-[#0B0E17] p-5 shadow-cardBlue space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-[#6DA2FF]">
                {selectedTitle.contentType} Analytics
              </span>
              <h3 className="mt-1 font-display text-xl font-extrabold text-white">
                {selectedTitle.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTitle(null)}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3.5 py-1.5 text-xs font-bold text-[#CBD5E8] hover:text-white"
            >
              Close Analytics
            </button>
          </div>

          {loadingDetail ? (
            <div className="h-40 rounded-xl skeleton-shimmer" />
          ) : detail ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {[
                  { label: 'Total Views', value: detail.summary.totalViews, icon: Eye },
                  { label: 'Unique Viewers', value: detail.summary.uniqueViewers, icon: Users },
                  { label: 'Active (15m)', value: detail.summary.activeViewers, icon: Activity },
                  { label: 'Watch Time', value: formatDuration(detail.summary.totalWatchTimeSeconds), icon: Clock },
                  { label: 'Completed', value: detail.summary.completedWatches, icon: CheckCircle2 },
                  { label: 'Partial', value: detail.summary.partialWatches, icon: BarChart3 },
                  { label: 'Avg Duration', value: formatDuration(detail.summary.avgWatchDuration), icon: Clock },
                  { label: 'Completion Rate', value: `${detail.summary.completionRate}%`, icon: TrendingUp },
                  { label: 'Episode Views', value: detail.summary.totalEpisodeViews, icon: Eye },
                  { label: 'Likes', value: detail.summary.totalLikes, icon: Heart },
                  { label: 'Bookmarks', value: detail.summary.totalBookmarks, icon: Bookmark },
                  { label: 'Comments', value: detail.summary.totalComments, icon: MessageSquare },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#8496B8]">
                      <span>{card.label}</span>
                      <card.icon className="h-3.5 w-3.5 text-[#6DA2FF]" />
                    </div>
                    <p className="mt-1 font-display text-lg font-extrabold text-white">
                      {card.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Period Breakdown */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Today', val: detail.periodBreakdown?.today || 0 },
                  { label: 'Last 7 Days', val: detail.periodBreakdown?.weekly || 0 },
                  { label: 'This Month', val: detail.periodBreakdown?.monthly || 0 },
                  { label: 'All Time', val: detail.periodBreakdown?.allTime || 0 },
                ].map((pb) => (
                  <div key={pb.label} className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2">
                    <span className="text-[11px] text-[#8496B8]">{pb.label}</span>
                    <p className="font-display text-base font-bold text-[#D4FF24]">{pb.val} views</p>
                  </div>
                ))}
              </div>

              {/* Daily Trend Chart */}
              {detail.dailyTrend?.length > 0 && (
                <div className="rounded-xl border border-[#1C2640] bg-[#030407] p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#8496B8]">
                    Daily Playback Trend
                  </h4>
                  <div className="mt-3 flex h-28 items-end gap-1.5 overflow-x-auto">
                    {detail.dailyTrend.map((d) => {
                      const heightPct = Math.max(8, Math.round((d.views / maxTrendViews) * 100));
                      return (
                        <div key={d.date} className="flex min-w-[32px] flex-1 flex-col items-center gap-1">
                          <span className="text-[10px] font-bold text-white">{d.views}</span>
                          <div
                            className="w-full rounded-t bg-gradient-to-t from-[#1558C9] to-[#D4FF24]"
                            style={{ height: `${heightPct}%` }}
                            title={`${d.date}: ${d.views} views, ${d.watchMinutes}m`}
                          />
                          <span className="text-[9px] text-[#8496B8]">{d.date.slice(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Per-Episode Table */}
              {detail.episodes?.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-[#1C2640] bg-[#030407]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#1C2640] text-[11px] uppercase text-[#8496B8]">
                      <tr>
                        <th className="px-3 py-2.5">EP</th>
                        <th className="px-3 py-2.5">Title</th>
                        <th className="px-3 py-2.5">Views</th>
                        <th className="px-3 py-2.5">Unique</th>
                        <th className="px-3 py-2.5">Completions</th>
                        <th className="px-3 py-2.5">Retention</th>
                        <th className="px-3 py-2.5">Avg Watch</th>
                        <th className="px-3 py-2.5">Comments</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1C2640]/60 text-[#CBD5E8]">
                      {detail.episodes.map((ep) => (
                        <tr key={ep.id}>
                          <td className="px-3 py-2 font-bold text-[#6DA2FF]">#{ep.episodeNumber}</td>
                          <td className="px-3 py-2 font-semibold text-white">{ep.title}</td>
                          <td className="px-3 py-2">{ep.views}</td>
                          <td className="px-3 py-2">{ep.uniqueViewers}</td>
                          <td className="px-3 py-2">{ep.completions}</td>
                          <td className="px-3 py-2 font-bold text-[#D4FF24]">{ep.retentionPercent}%</td>
                          <td className="px-3 py-2">{formatDuration(ep.avgWatchDuration)}</td>
                          <td className="px-3 py-2">{ep.comments}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* Top Views Leaderboard */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
        <h3 className="font-display text-base font-bold text-white">
          Dynamic Top Views Leaderboard
        </h3>
        <p className="mt-0.5 text-xs text-[#8496B8]">
          Click &ldquo;Inspect&rdquo; on any title to view full episode-wise retention &amp; analytics.
        </p>

        {loadingTop ? (
          <div className="mt-4 h-48 rounded-xl skeleton-shimmer" />
        ) : topItems.length === 0 ? (
          <p className="mt-4 text-xs text-[#8496B8]">No views recorded for this period yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1C2640] text-[11px] uppercase text-[#8496B8]">
                <tr>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Title</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Views</th>
                  <th className="px-3 py-2.5">Unique</th>
                  <th className="px-3 py-2.5">Watch Time</th>
                  <th className="px-3 py-2.5">Completed</th>
                  <th className="px-3 py-2.5">Likes</th>
                  <th className="px-3 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2640]/60 text-[#CBD5E8]">
                {topItems.map((item, idx) => (
                  <tr key={`${item.contentType}-${item.id}`} className="hover:bg-[#1558C9]/10">
                    <td className="px-3 py-2.5 font-display font-extrabold text-[#D4FF24]">
                      #{idx + 1}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-white">{item.title}</td>
                    <td className="px-3 py-2.5 uppercase text-[#6DA2FF]">{item.contentType}</td>
                    <td className="px-3 py-2.5 font-bold text-white">{item.views}</td>
                    <td className="px-3 py-2.5">{item.uniqueViewers}</td>
                    <td className="px-3 py-2.5">{formatDuration(item.watchTimeSeconds)}</td>
                    <td className="px-3 py-2.5">{item.completedCount}</td>
                    <td className="px-3 py-2.5">{item.likesCount}</td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedTitle(item)}
                        className="rounded-lg bg-[#1558C9] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1045A1]"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

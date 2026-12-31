import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, Cpu, Database, RefreshCw, Server, Zap } from 'lucide-react';
import { api } from '../api/client';

export default function AdminPerformanceTab() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const loadMetrics = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await api.getAdminPerformance();
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load server performance metrics');
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
    const refreshVisible = () => { if (!document.hidden) loadMetrics(); };
    const timer = setInterval(refreshVisible, 15000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [loadMetrics]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 text-sm text-[#8496B8]">
        Loading real-time server performance metrics...
      </div>
    );
  }

  const cards = [
    {
      label: 'Active Users (5m)',
      value: data?.activeUsers ?? 0,
      sub: `Recent viewers (7m): ${data?.concurrentViewers ?? 0}`,
      icon: Activity,
    },
    {
      label: 'API Requests / sec',
      value: data?.requestsPerSec ?? 0,
      sub: `Total: ${data?.totalRequests ?? 0} | Failed: ${data?.failedRequests ?? 0}`,
      icon: Zap,
    },
    {
      label: 'Response Latency',
      value: `${data?.avgResponseMs ?? 0} ms`,
      sub: `p95: ${data?.p95ResponseMs ?? 0} ms | Err: ${data?.errorRatePct ?? 0}%`,
      icon: Server,
    },
    {
      label: 'Cache Hit Ratio',
      value: `${data?.cache?.hitRatioPct ?? 100}%`,
      sub: `Hits: ${data?.cache?.hits ?? 0} | Misses: ${data?.cache?.misses ?? 0}`,
      icon: Database,
    },
    {
      label: 'Server CPU / Memory',
      value: `${data?.system?.cpuPercent ?? 0}% CPU`,
      sub: `RSS: ${data?.system?.rssMb ?? 0} MB | Heap: ${data?.system?.heapUsedMb ?? 0} MB`,
      icon: Cpu,
    },
    {
      label: 'Background Queue',
      value: `${data?.queue?.queued ?? 0} queued`,
      sub: `Active: ${data?.queue?.active ?? 0} | Done: ${data?.queue?.completed ?? 0} | Failed: ${data?.queue?.failed ?? 0}`,
      icon: Activity,
    },
  ];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">
            Real-Time Server &amp; Load Monitoring
          </h2>
          <p className="text-xs text-[#8496B8]">
            Live instance telemetry (auto-refreshes every 15s while visible; not cluster-wide). Uptime: {data?.uptimeSec ?? 0}s
          </p>
        </div>
        <button
          type="button"
          onClick={loadMetrics}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-3.5 py-2 text-xs font-extrabold text-[#030407] hover:brightness-95"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Now
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
          {error}
        </div>
      )}

      {Array.isArray(data?.alerts) && data.alerts.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((alert, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-300"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{alert.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#8496B8]">{card.label}</span>
                <Icon className="h-4 w-4 text-[#D4FF24]" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold text-white">{card.value}</p>
              <p className="mt-1 text-[11px] text-[#94A3C0]">{card.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
          <h3 className="font-display text-sm font-bold text-white">MongoDB Atlas Connection Pool</h3>
          <dl className="mt-3 space-y-2 text-xs text-[#CBD5E8]">
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">Admin DB State</dt>
              <dd className="font-bold text-[#D4FF24]">{data?.db?.adminDb || 'unknown'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">User DB State</dt>
              <dd className="font-bold text-[#D4FF24]">{data?.db?.userDb || 'unknown'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">Shared Pool</dt>
              <dd className="font-bold">{data?.db?.sharedConnection ? 'Yes' : 'No'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">Max Pool Size / Conn</dt>
              <dd className="font-bold">{data?.db?.maxPoolSizePerConn ?? 0}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
          <h3 className="font-display text-sm font-bold text-white">Distributed Cache &amp; Redis</h3>
          <dl className="mt-3 space-y-2 text-xs text-[#CBD5E8]">
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">Mode</dt>
              <dd className="font-bold text-[#7AB1FF]">{data?.redis?.mode || 'in-memory'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">Redis Configured</dt>
              <dd className="font-bold">{data?.redis?.configured ? 'Yes' : 'No (L1 Local Only)'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">Circuit Breaker</dt>
              <dd className="font-bold">
                {data?.redis?.circuitOpen ? 'Open (Fallback Active)' : 'Closed (Healthy)'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8496B8]">1m System Load Avg</dt>
              <dd className="font-bold">{data?.system?.loadAvg1m ?? 0}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

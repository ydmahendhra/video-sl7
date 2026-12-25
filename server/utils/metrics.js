const os = require('os');

const WINDOW_MS = 60 * 1000;
const VIEWER_TTL_MS = 90 * 1000;
const USER_TTL_MS = 5 * 60 * 1000;

const recentRequests = []; // { ts, durationMs, status }
const activeUsers = new Map(); // key -> lastSeenMs
const activeViewers = new Map(); // key -> { lastSeenMs, targetId }

let totalRequests = 0;
let totalFailedRequests = 0;
let cacheHits = 0;
let cacheMisses = 0;
let lastCpuUsage = process.cpuUsage();
let lastCpuCheckMs = Date.now();
let lastCpuPercent = 0;

function pruneMaps(now) {
  const reqCutoff = now - WINDOW_MS;
  while (recentRequests.length > 0 && recentRequests[0].ts < reqCutoff) {
    recentRequests.shift();
  }
  for (const [k, ts] of activeUsers.entries()) {
    if (now - ts > USER_TTL_MS) activeUsers.delete(k);
  }
  for (const [k, entry] of activeViewers.entries()) {
    if (now - entry.lastSeenMs > VIEWER_TTL_MS) activeViewers.delete(k);
  }
}

function recordRequest({ durationMs, status, userKey, isWatch = false, watchTarget = '' }) {
  const now = Date.now();
  totalRequests += 1;
  if (status >= 500) {
    totalFailedRequests += 1;
  }
  recentRequests.push({ ts: now, durationMs, status });
  if (recentRequests.length > 10000) {
    recentRequests.splice(0, recentRequests.length - 10000);
  }
  if (userKey) {
    activeUsers.set(userKey, now);
  }
  if (isWatch && userKey) {
    activeViewers.set(userKey, { lastSeenMs: now, targetId: watchTarget });
  }
  if (totalRequests % 50 === 0) {
    pruneMaps(now);
  }
}

function recordCacheHit() {
  cacheHits += 1;
}

function recordCacheMiss() {
  cacheMisses += 1;
}

function sampleCpuPercent() {
  const now = Date.now();
  const elapsedMs = now - lastCpuCheckMs;
  if (elapsedMs >= 500) {
    const diff = process.cpuUsage(lastCpuUsage);
    const totalMicros = diff.user + diff.system;
    const cores = Math.max(1, os.cpus().length);
    lastCpuPercent = Math.min(100, Math.round((totalMicros / (elapsedMs * 1000 * cores)) * 1000) / 10);
    lastCpuUsage = process.cpuUsage();
    lastCpuCheckMs = now;
  }
  return lastCpuPercent;
}

function getPerformanceSnapshot() {
  const now = Date.now();
  pruneMaps(now);

  const windowCount = recentRequests.length;
  const rps = Math.round((windowCount / (WINDOW_MS / 1000)) * 10) / 10;
  const durations = recentRequests.map((r) => r.durationMs).sort((a, b) => a - b);
  const avgMs =
    durations.length > 0
      ? Math.round((durations.reduce((s, v) => s + v, 0) / durations.length) * 10) / 10
      : 0;
  const p95Ms =
    durations.length > 0 ? Math.round(durations[Math.floor(durations.length * 0.95)] * 10) / 10 : 0;
  const windowFailed = recentRequests.filter((r) => r.status >= 500).length;
  const errorRatePct =
    windowCount > 0 ? Math.round((windowFailed / windowCount) * 10000) / 100 : 0;

  const totalCacheOps = cacheHits + cacheMisses;
  const cacheHitRatioPct =
    totalCacheOps > 0 ? Math.round((cacheHits / totalCacheOps) * 1000) / 10 : 100;

  const mem = process.memoryUsage();
  const cpuPct = sampleCpuPercent();

  const alerts = [];
  if (errorRatePct > 1) {
    alerts.push({ level: 'critical', message: `Elevated 5xx error rate: ${errorRatePct}%` });
  }
  if (p95Ms > 500) {
    alerts.push({ level: 'warning', message: `High p95 API latency: ${p95Ms} ms` });
  }
  if (mem.heapUsed / mem.heapTotal > 0.9 && mem.heapUsed > 200 * 1024 * 1024) {
    alerts.push({ level: 'warning', message: 'High Node.js heap memory utilization (>90%)' });
  }

  return {
    timestamp: new Date(now).toISOString(),
    uptimeSec: Math.round(process.uptime()),
    activeUsers: activeUsers.size,
    concurrentViewers: activeViewers.size,
    requestsPerSec: rps,
    totalRequests,
    failedRequests: totalFailedRequests,
    windowRequests: windowCount,
    windowFailedRequests: windowFailed,
    errorRatePct,
    avgResponseMs: avgMs,
    p95ResponseMs: p95Ms,
    cache: {
      hits: cacheHits,
      misses: cacheMisses,
      hitRatioPct: cacheHitRatioPct,
    },
    system: {
      cpuPercent: cpuPct,
      rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      heapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
      loadAvg1m: Math.round((os.loadavg()[0] || 0) * 100) / 100,
    },
    alerts,
  };
}

module.exports = {
  recordRequest,
  recordCacheHit,
  recordCacheMiss,
  getPerformanceSnapshot,
};

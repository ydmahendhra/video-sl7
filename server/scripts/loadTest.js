const http = require('http');
const https = require('https');

const TARGET = (process.env.LOAD_TEST_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const parsed = new URL(TARGET);
const client = parsed.protocol === 'https:' ? https : http;
const agent = new client.Agent({ keepAlive: true, maxSockets: 1024 });

function requestOnce(path) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path,
        method: 'GET',
        agent,
        timeout: 10000,
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          const ms = Number(process.hrtime.bigint() - start) / 1e6;
          resolve({ status: res.statusCode || 0, ms });
        });
      }
    );
    req.on('error', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      resolve({ status: 0, ms });
    });
    req.on('timeout', () => {
      req.destroy();
    });
    req.end();
  });
}

async function runStage(name, concurrency, totalRequests, paths) {
  const results = [];
  let cursor = 0;
  const t0 = Date.now();

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= totalRequests) break;
      const path = paths[idx % paths.length];
      results.push(await requestOnce(path));
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker());
  await Promise.all(workers);
  const elapsedSec = Math.max(0.001, (Date.now() - t0) / 1000);

  const durations = results.map((r) => r.ms).sort((a, b) => a - b);
  const errors = results.filter((r) => r.status === 0 || r.status >= 500).length;
  const rateLimited = results.filter((r) => r.status === 429).length;
  const avg = durations.reduce((s, v) => s + v, 0) / durations.length;
  const p50 = durations[Math.floor(durations.length * 0.5)] || 0;
  const p95 = durations[Math.floor(durations.length * 0.95)] || 0;
  const p99 = durations[Math.floor(durations.length * 0.99)] || 0;

  return {
    stage: name,
    concurrency,
    totalRequests,
    elapsedSec: Math.round(elapsedSec * 100) / 100,
    rps: Math.round((totalRequests / elapsedSec) * 10) / 10,
    avgMs: Math.round(avg * 10) / 10,
    p50Ms: Math.round(p50 * 10) / 10,
    p95Ms: Math.round(p95 * 10) / 10,
    p99Ms: Math.round(p99 * 10) / 10,
    errors,
    errorRatePct: Math.round((errors / totalRequests) * 10000) / 100,
    rateLimited,
  };
}

async function main() {
  const endpoints = process.env.LOAD_TEST_PATHS
    ? process.env.LOAD_TEST_PATHS.split(',').map((s) => s.trim()).filter(Boolean)
    : ['/api/home', '/api/branding', '/api/donghua', '/api/movies', '/api/health'];
  // Warm up cache
  await runStage('Warmup', 10, 20, endpoints);

  const stages = [
    await runStage('Stage 1: 500 concurrent', 500, 1500, endpoints),
    await runStage('Stage 2: 1,000 concurrent', 1000, 2000, endpoints),
    await runStage('Stage 3: 2,000 concurrent', 2000, 4000, endpoints),
    await runStage('Stage 4: 4,000 burst', 4000, 4000, endpoints),
  ];

  console.log(JSON.stringify(stages, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

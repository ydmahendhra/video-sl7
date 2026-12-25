const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

function isRedisConfigured() {
  return Boolean(UPSTASH_URL && UPSTASH_TOKEN);
}

function isCircuitOpen() {
  return Date.now() < circuitOpenUntil;
}

async function execRedisCommand(commandArgs) {
  if (!isRedisConfigured() || isCircuitOpen()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commandArgs),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Upstash HTTP ${res.status}`);
    }
    const json = await res.json();
    consecutiveFailures = 0;
    return json?.result ?? null;
  } catch {
    consecutiveFailures += 1;
    if (consecutiveFailures >= 5) {
      circuitOpenUntil = Date.now() + 30 * 1000;
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function redisGetJson(key) {
  const raw = await execRedisCommand(['GET', key]);
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

async function redisSetJson(key, value, ttlSec = 30) {
  try {
    const serialized = JSON.stringify(value);
    return await execRedisCommand(['SET', key, serialized, 'EX', Math.max(1, Math.floor(ttlSec))]);
  } catch {
    return null;
  }
}

async function redisIncr(key) {
  return execRedisCommand(['INCR', key]);
}

async function redisGetNumber(key) {
  const res = await execRedisCommand(['GET', key]);
  const num = Number(res);
  return Number.isFinite(num) ? num : null;
}

function getRedisStatus() {
  return {
    configured: isRedisConfigured(),
    mode: isRedisConfigured() ? 'upstash-rest' : 'in-memory-fallback',
    circuitOpen: isCircuitOpen(),
    consecutiveFailures,
  };
}

module.exports = {
  isRedisConfigured,
  execRedisCommand,
  redisGetJson,
  redisSetJson,
  redisIncr,
  redisGetNumber,
  getRedisStatus,
};

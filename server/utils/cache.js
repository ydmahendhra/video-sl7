const { recordCacheHit, recordCacheMiss } = require('./metrics');
const {
  isRedisConfigured,
  redisGetJson,
  redisSetJson,
  redisIncr,
  redisGetNumber,
} = require('./redisClient');

/**
 * Two-tier (L1 in-memory + L2 Redis) bounded cache with:
 * - In-flight promise coalescing (prevents cache-stampede DB overload)
 * - Distributed catalog version invalidation across serverless/Node instances
 */
class TtlCache {
  constructor(maxEntries = 300, trackMetrics = false) {
    this.maxEntries = maxEntries;
    this.trackMetrics = trackMetrics;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      if (this.trackMetrics) recordCacheMiss();
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      if (this.trackMetrics) recordCacheMiss();
      return undefined;
    }
    if (this.trackMetrics) recordCacheHit();
    return entry.value;
  }

  set(key, value, ttlMs = 30000) {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return value;
  }

  delete(key) {
    this.store.delete(key);
  }

  invalidatePrefix(prefix) {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear() {
    this.store.clear();
  }
}

const publicApiCache = new TtlCache(400, true);
const embedResolutionCache = new TtlCache(500, false);
const inflightFetches = new Map();

const VERSION_KEY = 'donghua:catalog_version';
let localCatalogVersion = 1;
let lastVersionSyncMs = 0;

async function getCatalogVersion() {
  const now = Date.now();
  if (isRedisConfigured() && now - lastVersionSyncMs > 5000) {
    lastVersionSyncMs = now;
    const remoteVer = await redisGetNumber(VERSION_KEY);
    if (remoteVer && remoteVer > localCatalogVersion) {
      localCatalogVersion = remoteVer;
      publicApiCache.clear();
    }
  }
  return localCatalogVersion;
}

async function getOrSetCatalogCache(key, fetcher, { ttlMs = 30000 } = {}) {
  const version = await getCatalogVersion();
  const versionedKey = `v${version}:${key}`;

  const l1 = publicApiCache.get(versionedKey);
  if (l1 !== undefined) {
    recordCacheHit();
    return l1;
  }

  if (inflightFetches.has(versionedKey)) {
    return inflightFetches.get(versionedKey);
  }

  const promise = (async () => {
    if (isRedisConfigured()) {
      const l2 = await redisGetJson(`cat:${versionedKey}`);
      if (l2 !== undefined) {
        recordCacheHit();
        publicApiCache.set(versionedKey, l2, Math.min(ttlMs, 15000));
        return l2;
      }
    }

    recordCacheMiss();
    const fresh = await fetcher();
    publicApiCache.set(versionedKey, fresh, ttlMs);
    if (isRedisConfigured()) {
      void redisSetJson(`cat:${versionedKey}`, fresh, Math.ceil(ttlMs / 1000));
    }
    return fresh;
  })().finally(() => {
    inflightFetches.delete(versionedKey);
  });

  inflightFetches.set(versionedKey, promise);
  return promise;
}

function invalidateCatalogCache() {
  localCatalogVersion += 1;
  lastVersionSyncMs = Date.now();
  publicApiCache.clear();
  if (isRedisConfigured()) {
    void redisIncr(VERSION_KEY);
  }
}

module.exports = {
  TtlCache,
  publicApiCache,
  embedResolutionCache,
  getOrSetCatalogCache,
  invalidateCatalogCache,
};

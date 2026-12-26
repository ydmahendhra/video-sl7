const { recordCacheHit, recordCacheMiss } = require('./metrics');

/**
 * Bounded in-memory TTL cache with in-flight promise coalescing
 * to prevent cache-stampede database overload on Vercel Fluid Compute instances.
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
let localCatalogVersion = 1;

async function getOrSetCatalogCache(key, fetcher, { ttlMs = 300000 } = {}) {
  const versionedKey = `v${localCatalogVersion}:${key}`;

  const l1 = publicApiCache.get(versionedKey);
  if (l1 !== undefined) {
    return l1;
  }

  if (inflightFetches.has(versionedKey)) {
    return inflightFetches.get(versionedKey);
  }

  const promise = (async () => {
    const fresh = await fetcher();
    publicApiCache.set(versionedKey, fresh, ttlMs);
    return fresh;
  })().finally(() => {
    inflightFetches.delete(versionedKey);
  });

  inflightFetches.set(versionedKey, promise);
  return promise;
}

function invalidateCatalogCache() {
  localCatalogVersion += 1;
  publicApiCache.clear();
}

module.exports = {
  TtlCache,
  publicApiCache,
  embedResolutionCache,
  getOrSetCatalogCache,
  invalidateCatalogCache,
};

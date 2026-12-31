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
let lastVersionSyncAt = 0;
let inflightVersionSync = null;
const VERSION_SYNC_INTERVAL_MS = 10000;

/**
 * Syncs local in-memory catalog version with MongoDB CatalogMeta across all
 * Vercel serverless instances at most once every 10 seconds per instance.
 */
async function syncCatalogVersion() {
  const now = Date.now();
  if (now - lastVersionSyncAt < VERSION_SYNC_INTERVAL_MS) {
    return localCatalogVersion;
  }
  if (inflightVersionSync) {
    return inflightVersionSync;
  }

  // Also throttle failed version checks to avoid hammering an unhealthy DB.
  lastVersionSyncAt = now;
  inflightVersionSync = (async () => {
    try {
      const { getAdminModels } = require('../models/adminModels');
      const { CatalogMeta } = getAdminModels();
      const doc = await CatalogMeta.findOne({ key: 'catalog_version' })
        .select('version')
        .lean();
      lastVersionSyncAt = Date.now();
      const remoteVersion = Number(doc?.version) || 1;
      if (remoteVersion !== localCatalogVersion) {
        localCatalogVersion = remoteVersion;
        publicApiCache.clear();
      }
    } catch {
      // Keep serving local cache if version check fails transiently
    } finally {
      inflightVersionSync = null;
    }
    return localCatalogVersion;
  })();

  return inflightVersionSync;
}

async function getOrSetCatalogCache(key, fetcher, { ttlMs = 60000 } = {}) {
  await syncCatalogVersion();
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

// Never return expired public catalog data or any private/payment payload.
function getFreshHomePayload() {
  return publicApiCache.get(`v${localCatalogVersion}:home_payload`);
}

async function invalidateCatalogCache() {
  localCatalogVersion += 1;
  lastVersionSyncAt = Date.now();
  publicApiCache.clear();
  try {
    const { getAdminModels } = require('../models/adminModels');
    const { CatalogMeta } = getAdminModels();
    const updated = await CatalogMeta.findOneAndUpdate(
      { key: 'catalog_version' },
      { $inc: { version: 1 } },
      { upsert: true, new: true }
    )
      .select('version')
      .lean();
    if (updated?.version) {
      localCatalogVersion = Number(updated.version) || localCatalogVersion;
    }
  } catch {
    // Local cache is already cleared even if DB bump fails
  }
}

module.exports = {
  TtlCache,
  publicApiCache,
  embedResolutionCache,
  syncCatalogVersion,
  getOrSetCatalogCache,
  getFreshHomePayload,
  invalidateCatalogCache,
};

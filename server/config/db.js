const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

// Global singleton cache reused across Vercel serverless invocations within the same runtime
const mongoCache =
  globalThis.__aniverseMongoCache ||
  (globalThis.__aniverseMongoCache = {
    adminDb: null,
    userDb: null,
    embeddedMongod: null,
    connectPromise: null,
    roots: [],
    retryAt: 0,
  });

const CONNECT_TIMEOUT_MS = 15000;
const RECOVERY_TIMEOUT_MS = 15000;
const RECOVERY_POLL_MS = 200;
const RETRY_COOLDOWN_MS = 2000;

function getPoolConfig() {
  const isVercel = Boolean(process.env.VERCEL);
  const envMax = Number(process.env.MONGODB_MAX_POOL_SIZE);
  const maxPoolSize =
    Number.isFinite(envMax) && envMax >= 1 && envMax <= 50 ? Math.floor(envMax) : isVercel ? 5 : 15;
  return {
    maxPoolSize,
    minPoolSize: 0,
    maxIdleTimeMS: 30000,
    waitQueueTimeoutMS: 10000,
  };
}

function isLocalhostUri(uri) {
  return /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(String(uri || ''));
}

function withDbName(uri, dbName) {
  const str = String(uri || '').trim();
  if (!str) return '';
  try {
    const parsed = new URL(str);
    parsed.pathname = `/${dbName}`;
    return parsed.toString();
  } catch {
    return `${str.replace(/\/+$/, '')}/${dbName}`;
  }
}

function sameMongoClusterCredentials(uriA, uriB) {
  try {
    const a = new URL(uriA);
    const b = new URL(uriB);
    return (
      a.protocol === b.protocol &&
      a.host === b.host &&
      a.username === b.username &&
      a.password === b.password &&
      // Sharing is safe only when connection/authentication options match.
      JSON.stringify([...a.searchParams].sort()) === JSON.stringify([...b.searchParams].sort()) &&
      // Non-SRV credentials without authSource may authenticate against different DBs.
      (!a.username || a.protocol === 'mongodb+srv:' || a.searchParams.has('authSource') || a.pathname === b.pathname)
    );
  } catch {
    return uriA === uriB;
  }
}

function extractDbName(uri, fallback) {
  try {
    const parsed = new URL(uri);
    const name = parsed.pathname.replace(/^\/+/, '');
    return name || fallback;
  } catch {
    return fallback;
  }
}

async function openConnection(uri, label) {
  const pool = getPoolConfig();
  const conn = mongoose.createConnection(uri, {
    serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 30000,
    ...pool,
    retryWrites: true,
    retryReads: true,
  });
  conn.on('error', (err) => {
    console.error(`[MongoDB] ${label} connection error`, { name: err?.name || 'Error', code: typeof err?.code === 'number' ? err.code : undefined });
  });
  try {
    await conn.asPromise();
  } catch (err) {
    // A rejected initial connect can still own a driver client. Destroy it
    // before a retry so Mongoose doesn't retain orphan connection objects.
    await conn.destroy().catch(() => {});
    throw err;
  }
  console.log(`[MongoDB] Connected ${label} database: ${conn.name} (maxPoolSize=${pool.maxPoolSize})`);
  return conn;
}

async function startEmbeddedMongo() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const dbPath = path.join(__dirname, '..', 'data', 'mongodb');
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true });
  }

  console.log('[MongoDB] Starting persistent local MongoDB...');
  mongoCache.embeddedMongod = await MongoMemoryServer.create({
    instance: {
      dbPath,
      storageEngine: 'wiredTiger',
      launchTimeout: 30000,
    },
  });
  const uri = mongoCache.embeddedMongod.getUri();
  console.log(`[MongoDB] Local persistent mongod ready (${dbPath})`);
  return uri;
}

// In a frozen serverless runtime Mongoose can report readyState=0 solely
// because its last heartbeat is old. A new heartbeat may restore readyState
// without emitting "connected"/"reconnected". Observe actual readiness as
// well as events, and allow time for the driver's normal heartbeat interval.
// Never create another MongoClient just because this existing pool is stale.
function waitForReady(connections, timeoutMS = RECOVERY_TIMEOUT_MS) {
  const unique = [...new Set(connections)];
  const ready = () => unique.every(conn => conn.readyState === 1);
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let done = false;
    let interval;
    let timer;
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(interval);
      for (const conn of unique) {
        conn.removeListener('connected', check);
        conn.removeListener('reconnected', check);
      }
      if (err) reject(err); else resolve();
    };
    const check = () => { if (ready()) finish(); };
    for (const conn of unique) {
      conn.on('connected', check);
      conn.on('reconnected', check);
    }
    interval = setInterval(check, RECOVERY_POLL_MS);
    timer = setTimeout(() => {
      if (ready()) finish();
      else {
        const err = new Error('Existing MongoDB connection is temporarily unavailable');
        err.name = 'MongoConnectionRecoveryTimeout';
        finish(err);
      }
    }, timeoutMS);
    check();
  });
}

async function openDatabasePair(adminUri, userUri) {
  if (adminUri === userUri || sameMongoClusterCredentials(adminUri, userUri)) {
    const root = await openConnection(adminUri, 'Admin (Shared Client)');
    try {
      const name = extractDbName(userUri, 'donghua_user');
      const userDb = adminUri === userUri || root.name === name ? root : root.useDb(name, { useCache: true });
      return { adminDb: root, userDb, roots: [root] };
    } catch (err) {
      await root.destroy().catch(() => {});
      throw err;
    }
  }
  // An allSettled barrier guarantees a successful sibling is cleaned up if
  // the other cluster is unavailable. Never publish a half-open pair.
  const results = await Promise.allSettled([
    openConnection(adminUri, 'Admin'),
    openConnection(userUri, 'User'),
  ]);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) {
    await Promise.allSettled(results.filter(result => result.status === 'fulfilled').map(result => result.value.destroy()));
    throw failed.reason;
  }
  const [adminDb, userDb] = results.map(result => result.value);
  return { adminDb, userDb, roots: [adminDb, userDb] };
}

async function connectDatabases() {
  if (mongoCache.connectPromise) return mongoCache.connectPromise;
  const { adminDb, userDb } = mongoCache;
  if (adminDb && userDb && adminDb.readyState === 1 && userDb.readyState === 1) {
    mongoCache.retryAt = 0;
    return { adminDb, userDb };
  }

  // Allow recovered pools through immediately; otherwise admit one attempt
  // per runtime and briefly back off after failure instead of creating storms.
  if (Date.now() < (mongoCache.retryAt || 0)) {
    const err = new Error('MongoDB recovery is temporarily delayed');
    err.name = 'MongoConnectionRetryCooldown';
    throw err;
  }

  mongoCache.connectPromise = (async () => {
    if (adminDb && userDb) {
      await waitForReady([adminDb, userDb]);
      return { adminDb, userDb };
    }
    const singleUri = process.env.MONGODB_URI || '';
    let adminUri = process.env.MONGODB_ADMIN_URI || (singleUri ? withDbName(singleUri, 'donghua_admin') : '');
    let userUri = process.env.MONGODB_USER_URI || (singleUri ? withDbName(singleUri, 'donghua_user') : '');

    if (process.env.VERCEL && (!adminUri || !userUri)) {
      throw new Error('MONGODB_URI (or MONGODB_ADMIN_URI and MONGODB_USER_URI) is required on Vercel.');
    }
    adminUri ||= 'mongodb://127.0.0.1:27017/donghua_admin';
    userUri ||= 'mongodb://127.0.0.1:27017/donghua_user';
    let pair;
    try {
      pair = await openDatabasePair(adminUri, userUri);
    } catch (err) {
      const canUseEmbedded = !process.env.VERCEL &&
        process.env.NODE_ENV !== 'production' &&
        process.env.USE_EMBEDDED_MONGOD !== 'false' &&
        isLocalhostUri(adminUri) && isLocalhostUri(userUri);
      if (!canUseEmbedded) throw err;

      const baseUri = mongoCache.embeddedMongod?.getUri() || await startEmbeddedMongo();
      pair = await openDatabasePair(withDbName(baseUri, 'donghua_admin'), withDbName(baseUri, 'donghua_user'));
    }
    Object.assign(mongoCache, pair);
    return { adminDb: pair.adminDb, userDb: pair.userDb };
  })().then(result => {
    mongoCache.retryAt = 0;
    return result;
  }).catch(err => {
    mongoCache.retryAt = Date.now() + RETRY_COOLDOWN_MS;
    throw err;
  }).finally(() => { mongoCache.connectPromise = null; });

  return mongoCache.connectPromise;
}

function getAdminDb() {
  if (!mongoCache.adminDb) throw new Error('Admin database is not connected yet.');
  return mongoCache.adminDb;
}

function getUserDb() {
  if (!mongoCache.userDb) throw new Error('User database is not connected yet.');
  return mongoCache.userDb;
}

function getDbHealthStats() {
  const { adminDb, userDb } = mongoCache;
  const pool = getPoolConfig();
  const stateLabel = (conn) => {
    if (!conn) return 'disconnected';
    const map = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
    return map[conn.readyState] || 'unknown';
  };
  const roots = mongoCache.roots || [];
  const activeCount = roots.filter(conn => conn.readyState === 1).length;
  return {
    adminDb: stateLabel(adminDb),
    userDb: stateLabel(userDb),
    sharedConnection: Boolean(adminDb && userDb && roots.length === 1),
    // Runtime-local pool count, not the number of sockets in Atlas.
    connectionPools: roots.length,
    activeConnections: activeCount,
    recoveryInProgress: Boolean(mongoCache.connectPromise),
    retryAfterSec: Math.max(0, Math.ceil(((mongoCache.retryAt || 0) - Date.now()) / 1000)),
    maxPoolSizePerConn: pool.maxPoolSize,
    poolSettings: pool,
  };
}

async function closeDatabases() {
  if (mongoCache.connectPromise) await mongoCache.connectPromise.catch(() => {});
  const { roots = [], embeddedMongod } = mongoCache;
  // useDb() shares its root client. Destroy each physical root exactly once.
  await Promise.allSettled(roots.map(conn => conn.destroy()));
  if (embeddedMongod) await embeddedMongod.stop();
  mongoCache.adminDb = null;
  mongoCache.userDb = null;
  mongoCache.roots = [];
  mongoCache.embeddedMongod = null;
  mongoCache.connectPromise = null;
  mongoCache.retryAt = 0;
}

module.exports = {
  connectDatabases,
  getAdminDb,
  getUserDb,
  getDbHealthStats,
  closeDatabases,
  waitForReady,
};

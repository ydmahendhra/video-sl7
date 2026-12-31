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
  });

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
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 30000,
    ...pool,
    retryWrites: true,
    retryReads: true,
  });
  conn.on('error', (err) => {
    console.error(`[MongoDB] ${label} connection error:`, err?.message || err);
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

// Mongoose automatically reconnects after a transient topology failure.
// Keep its existing pool and wait for recovery instead of opening a second client.
function waitForReady(conn, timeoutMS = 5000) {
  if (conn.readyState === 1) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = (err) => {
      clearTimeout(timer);
      conn.removeListener('connected', onReady);
      conn.removeListener('reconnected', onReady);
      if (err) reject(err); else resolve();
    };
    const onReady = () => finish();
    const timer = setTimeout(() => finish(new Error('Existing MongoDB connection is temporarily unavailable')), timeoutMS);
    conn.once('connected', onReady);
    conn.once('reconnected', onReady);
    if (conn.readyState === 1) onReady();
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
    return { adminDb, userDb };
  }

  mongoCache.connectPromise = (async () => {
    if (adminDb && userDb) {
      await Promise.all([waitForReady(adminDb), waitForReady(userDb)]);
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
  })().finally(() => { mongoCache.connectPromise = null; });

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
}

module.exports = {
  connectDatabases,
  getAdminDb,
  getUserDb,
  getDbHealthStats,
  closeDatabases,
};

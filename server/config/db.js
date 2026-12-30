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
      a.password === b.password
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
  await conn.asPromise();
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

async function connectDatabases() {
  if (
    mongoCache.adminDb &&
    mongoCache.userDb &&
    mongoCache.adminDb.readyState === 1 &&
    mongoCache.userDb.readyState === 1
  ) {
    return { adminDb: mongoCache.adminDb, userDb: mongoCache.userDb };
  }

  if (mongoCache.connectPromise) {
    return mongoCache.connectPromise;
  }

  mongoCache.connectPromise = (async () => {
    const singleUri = process.env.MONGODB_URI || '';
    let adminUri =
      process.env.MONGODB_ADMIN_URI || (singleUri ? withDbName(singleUri, 'donghua_admin') : '');
    let userUri =
      process.env.MONGODB_USER_URI || (singleUri ? withDbName(singleUri, 'donghua_user') : '');

    if (process.env.VERCEL && (!adminUri || !userUri)) {
      throw new Error(
        'MONGODB_URI (or MONGODB_ADMIN_URI and MONGODB_USER_URI) is required on Vercel.'
      );
    }

    adminUri = adminUri || 'mongodb://127.0.0.1:27017/donghua_admin';
    userUri = userUri || 'mongodb://127.0.0.1:27017/donghua_user';

    try {
      if (adminUri === userUri) {
        mongoCache.adminDb = await openConnection(adminUri, 'Admin+User');
        mongoCache.userDb = mongoCache.adminDb;
      } else if (sameMongoClusterCredentials(adminUri, userUri)) {
        mongoCache.adminDb = await openConnection(adminUri, 'Admin (Shared Client)');
        const userDbName = extractDbName(userUri, 'aniverse_user');
        mongoCache.userDb = mongoCache.adminDb.useDb(userDbName, { useCache: true });
        console.log(`[MongoDB] Reusing client for User database: ${userDbName}`);
      } else {
        [mongoCache.adminDb, mongoCache.userDb] = await Promise.all([
          openConnection(adminUri, 'Admin'),
          openConnection(userUri, 'User'),
        ]);
      }
      return { adminDb: mongoCache.adminDb, userDb: mongoCache.userDb };
    } catch (err) {
      const canUseEmbedded =
        !process.env.VERCEL &&
        process.env.USE_EMBEDDED_MONGOD !== 'false' &&
        (isLocalhostUri(adminUri) || isLocalhostUri(userUri));

      if (!canUseEmbedded) {
        throw err;
      }

      const baseUri = await startEmbeddedMongo();
      adminUri = withDbName(baseUri, 'donghua_admin');
      userUri = withDbName(baseUri, 'donghua_user');

      [mongoCache.adminDb, mongoCache.userDb] = await Promise.all([
        openConnection(adminUri, 'Admin'),
        openConnection(userUri, 'User'),
      ]);
      return { adminDb: mongoCache.adminDb, userDb: mongoCache.userDb };
    }
  })().finally(() => {
    mongoCache.connectPromise = null;
  });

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
  const activeCount =
    (adminDb?.readyState === 1 ? 1 : 0) + (userDb && userDb !== adminDb && userDb.readyState === 1 ? 1 : 0);
  return {
    adminDb: stateLabel(adminDb),
    userDb: stateLabel(userDb),
    sharedConnection: Boolean(adminDb && userDb && adminDb === userDb),
    activeConnections: activeCount,
    maxPoolSizePerConn: pool.maxPoolSize,
    poolSettings: pool,
  };
}

async function closeDatabases() {
  const { adminDb, userDb, embeddedMongod } = mongoCache;
  const same = adminDb && userDb && adminDb === userDb;
  if (adminDb) await adminDb.close();
  if (userDb && !same) await userDb.close();
  if (embeddedMongod) await embeddedMongod.stop();
  mongoCache.adminDb = null;
  mongoCache.userDb = null;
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

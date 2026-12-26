const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

let adminDb = null;
let userDb = null;
let embeddedMongod = null;
let connectPromise = null;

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
  const isVercel = Boolean(process.env.VERCEL);
  const conn = mongoose.createConnection(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 30000,
    waitQueueTimeoutMS: 5000,
    maxPoolSize: isVercel ? 8 : 25,
    minPoolSize: 0,
    maxIdleTimeMS: 60000,
    retryWrites: true,
    retryReads: true,
  });
  await conn.asPromise();
  console.log(`[MongoDB] Connected ${label} database: ${conn.name}`);
  return conn;
}

async function startEmbeddedMongo() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const dbPath = path.join(__dirname, '..', 'data', 'mongodb');
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true });
  }

  console.log('[MongoDB] Starting persistent local MongoDB...');
  embeddedMongod = await MongoMemoryServer.create({
    instance: {
      dbPath,
      storageEngine: 'wiredTiger',
      launchTimeout: 30000,
    },
  });
  const uri = embeddedMongod.getUri();
  console.log(`[MongoDB] Local persistent mongod ready (${dbPath})`);
  return uri;
}

async function connectDatabases() {
  if (adminDb && userDb && adminDb.readyState === 1 && userDb.readyState === 1) {
    return { adminDb, userDb };
  }

  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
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
        adminDb = await openConnection(adminUri, 'Admin+User');
        userDb = adminDb;
      } else if (sameMongoClusterCredentials(adminUri, userUri)) {
        adminDb = await openConnection(adminUri, 'Admin (Shared Client)');
        const userDbName = extractDbName(userUri, 'aniverse_user');
        userDb = adminDb.useDb(userDbName, { useCache: true });
        console.log(`[MongoDB] Reusing client for User database: ${userDbName}`);
      } else {
        [adminDb, userDb] = await Promise.all([
          openConnection(adminUri, 'Admin'),
          openConnection(userUri, 'User'),
        ]);
      }
      return { adminDb, userDb };
    } catch (err) {
      const canUseEmbedded =
        !process.env.VERCEL &&
        process.env.USE_EMBEDDED_MONGOD !== 'false' &&
        (isLocalhostUri(adminUri) || isLocalhostUri(userUri));

      if (!canUseEmbedded) {
        connectPromise = null;
        throw err;
      }

      const baseUri = await startEmbeddedMongo();
      adminUri = withDbName(baseUri, 'donghua_admin');
      userUri = withDbName(baseUri, 'donghua_user');

      [adminDb, userDb] = await Promise.all([
        openConnection(adminUri, 'Admin'),
        openConnection(userUri, 'User'),
      ]);
      return { adminDb, userDb };
    }
  })();

  return connectPromise;
}

function getAdminDb() {
  if (!adminDb) throw new Error('Admin database is not connected yet.');
  return adminDb;
}

function getUserDb() {
  if (!userDb) throw new Error('User database is not connected yet.');
  return userDb;
}

function getDbHealthStats() {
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
    maxPoolSizePerConn: process.env.VERCEL ? 10 : 50,
  };
}

async function closeDatabases() {
  const same = adminDb && userDb && adminDb === userDb;
  if (adminDb) await adminDb.close();
  if (userDb && !same) await userDb.close();
  if (embeddedMongod) await embeddedMongod.stop();
  adminDb = null;
  userDb = null;
  embeddedMongod = null;
  connectPromise = null;
}

module.exports = {
  connectDatabases,
  getAdminDb,
  getUserDb,
  getDbHealthStats,
  closeDatabases,
};

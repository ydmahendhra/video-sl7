const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const { connectDatabases, getDbHealthStats } = require('./config/db');
const { ensureSeedData } = require('./scripts/seed');
const { securityHeaders, sanitizeNoSqlInput } = require('./middleware/security');
const { priorityTrafficMiddleware } = require('./middleware/priorityTraffic');
const { databaseAvailability } = require('./middleware/databaseAvailability');
const { getFreshHomePayload } = require('./utils/cache');
const { recordRequest, getPerformanceSnapshot } = require('./utils/metrics');
const { getQueueStats } = require('./utils/jobQueue');
const authRoutes = require('./routes/authRoutes');
const { router: publicRoutes } = require('./routes/publicRoutes');
const watchRoutes = require('./routes/watchRoutes');
const driveStreamRoutes = require('./routes/driveStreamRoutes');
const userRoutes = require('./routes/userRoutes');
const adminRoutes = require('./routes/adminRoutes');
const artistRoutes = require('./routes/artistRoutes');
const commentRoutes = require('./routes/commentRoutes');
const coinRoutes = require('./routes/coinRoutes');
const mediaRoutes = require('./routes/mediaRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);

const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health' || req.path === '/api/health',
  message: { error: 'Too many requests. Please slow down.' },
});

const authApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait a minute.' },
});

const coinApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many coin requests. Please wait a moment.' },
});

if (!process.env.VERCEL) {
  const uploadsDir = path.join(__dirname, 'uploads', 'videos');
  const postersDir = path.join(__dirname, 'uploads', 'posters');
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  if (!fs.existsSync(postersDir)) fs.mkdirSync(postersDir, { recursive: true });
}

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN
      ? process.env.CLIENT_ORIGIN.split(',').map(value => value.trim()).filter(Boolean)
      : !(process.env.VERCEL || process.env.NODE_ENV === 'production'),
    credentials: true,
  })
);
app.use(cookieParser());
// Authenticate provider deliveries before database seeding or user traffic queues.
app.post('/api/coins/razorpay/webhook', privateResponse, globalApiLimiter, priorityTrafficMiddleware,
  (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const elapsedMs = Date.now() - start;
      if (res.statusCode >= 400 || elapsedMs >= 4000) {
        console.warn('Razorpay webhook delivery', { status: res.statusCode, elapsedMs, stage: res.locals.stage });
      }
    });
    res.locals.stage = 'parse';
    next();
  },
  express.json({ limit: '256kb', verify: (req, res, buf) => { req.rawBody = buf; } }),
  sanitizeNoSqlInput, coinRoutes.razorpayWebhook
);
// A separate live-test secret and raw-body handler cannot credit sandbox orders.
app.post('/api/coins/razorpay/live-test-webhook', privateResponse, globalApiLimiter, priorityTrafficMiddleware,
  express.raw({ type: 'application/json', limit: '256kb' }),
  require('./utils/liveGoldCheckout').webhook
);
app.use(express.json());
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(sanitizeNoSqlInput);
app.use('/api', (req, res, next) => {
  const startNs = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const tokenKey = req.cookies?.donghua_token
      ? `tok:${String(req.cookies.donghua_token).slice(-16)}`
      : `ip:${req.ip || 'unknown'}`;
    const isWatch = req.path.startsWith('/watch') || req.originalUrl.includes('/api/watch');
    recordRequest({
      durationMs,
      status: res.statusCode,
      userKey: tokenKey,
      isWatch,
      watchTarget: isWatch ? req.path : '',
    });
  });
  next();
});
app.use('/api', globalApiLimiter);
app.use('/api', priorityTrafficMiddleware);
app.use('/api/auth/login', authApiLimiter);
app.use('/api/auth/register', authApiLimiter);
app.use('/api/coins', coinApiLimiter);
if (!process.env.VERCEL) {
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
}

// Fast-exit anonymous /api/auth/me before touching databases
app.get('/api/auth/me', (req, res, next) => {
  const hasCookie = Boolean(req.cookies?.donghua_token);
  const hasBearer = Boolean((req.headers?.authorization || '').startsWith('Bearer '));
  if (!hasCookie && !hasBearer) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  next();
});

// Health check (does not block on DB)
app.get('/api/health', (req, res) => {
  const db = getDbHealthStats();
  const perf = getPerformanceSnapshot();
  const ready = db.adminDb === 'connected' && db.userDb === 'connected';
  // Liveness remains independent of MongoDB; expose readiness truthfully.
  res.status(200).json({
    status: 'ok',
    databaseStatus: ready ? 'ready' : db.connectionPools ? 'recovering' : 'not_initialized',
    service: 'Donghua Tamil API',
    uptimeSec: perf.uptimeSec,
    db,
    queue: getQueueStats(),
    system: perf.system,
  });
});

// Lazy DB initialization for both local and Vercel serverless invocations
async function initBackend() {
  const dbHealth = getDbHealthStats();
  if (
    globalThis.__aniverseSeeded &&
    dbHealth.adminDb === 'connected' &&
    dbHealth.userDb === 'connected'
  ) {
    return;
  }

  if (!globalThis.__aniverseInitPromise) {
    globalThis.__aniverseInitPromise = (async () => {
      await connectDatabases();
      if (!globalThis.__aniverseSeeded) {
        await ensureSeedData();
        globalThis.__aniverseSeeded = true;
      }
    })().finally(() => {
      globalThis.__aniverseInitPromise = null;
    });
  }
  return globalThis.__aniverseInitPromise;
}

app.use('/api', databaseAvailability(initBackend, getFreshHomePayload));

// Authentication (Common login + User registration)
function privateResponse(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  next();
}
app.use('/api/admin', privateResponse);
app.use('/api/auth', privateResponse, authRoutes);

// Public catalog & episode metadata (without raw video URLs)
app.use('/api', publicRoutes);

// Protected Watch verification API
app.use('/api/watch', watchRoutes);

// Feature-flagged Google Drive MP4 range-streaming endpoint
app.use('/api/episodes', driveStreamRoutes);

// Authenticated User profile, history, watchlist
app.use('/api/user', userRoutes);

// Coin packages, wallet, purchase orders, and episode unlocks
app.use('/api/coins', coinRoutes);
app.post('/api/create-order', coinApiLimiter, privateResponse, coinRoutes.createOrder);
app.post('/api/verify-payment', coinApiLimiter, privateResponse, coinRoutes.verifyPayment);
app.get('/api/order-status/:order_id', coinApiLimiter, privateResponse, coinRoutes.orderStatus);

// Comments API (public read, authenticated write with ownership enforcement)
app.use('/api/comments', commentRoutes);

// Isolate staff promotions from the legacy admin router.
app.use('/api/admin/staff/promotion', require('./routes/staffPromotionRoutes'));
// Protected Admin-only APIs
app.use('/api/admin', adminRoutes);

// Protected Artist Dashboard APIs
app.use('/api/artist', artistRoutes);

// Google Drive media & video streaming proxy
app.use('/api/media', mediaRoutes);

// Ensure API errors always return JSON (never raw HTML 500)
app.use('/api', (err, req, res, next) => {
  console.error('Unhandled API error:', err);
  if (res.headersSent) return next(err);
  res.status(err?.statusCode || err?.status || 500).json({
    error: err?.message || 'Internal server error',
  });
});

// Serve built frontend locally if client/dist exists (Vercel serves static dist via vercel.json)
const distPath = path.join(__dirname, '..', 'client', 'dist');
if (!process.env.VERCEL && fs.existsSync(distPath)) {
  app.use(
    '/assets',
    express.static(path.join(distPath, 'assets'), {
      maxAge: '365d',
      immutable: true,
    })
  );
  app.use(
    express.static(distPath, {
      maxAge: '1d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

if (require.main === module) {
  initBackend()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`AniVerse server running at http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start AniVerse server:', err);
      process.exit(1);
    });
}

module.exports = app;

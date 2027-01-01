const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const {
  ADMIN_ROLES,
  ALL_ADMIN_PERMISSIONS,
  hasAdminPermission,
  requireAdmin,
  requirePermission,
  sanitizeAccount,
} = require('../middleware/auth');
const { csrfOriginGuard, escapeRegex, logAdminAudit } = require('../middleware/security');
const { getDbHealthStats, getUserDb } = require('../config/db');
const { getPerformanceSnapshot } = require('../utils/metrics');
const { getTrafficStats } = require('../middleware/priorityTraffic');
const { getQueueStats } = require('../utils/jobQueue');
const {
  serializeDonghua,
  serializeMovie,
  serializeEpisodeMeta,
  findDonghuaByIdentifier,
  findMovieByIdentifier,
} = require('./publicRoutes');
const { processVideoInput } = require('../utils/videoProviders');
const {
  isGoogleDriveConfigured,
  isCloudinaryConfigured,
  isCloudStorageConfigured,
  uploadImageToCloud,
  isValidExternalImageUrl,
} = require('../utils/cloudStorage');
const {
  createResumableUploadSession,
  getDriveFileMetadata,
  deleteDriveFile,
  uploadBufferToDrive,
} = require('../utils/googleDrive');
const { invalidateCatalogCache, publicApiCache } = require('../utils/cache');
const { getCashfreeEnvStatus } = require('../utils/cashfree');
const { getRazorpayEnvStatus } = require('../utils/razorpay');
const { creditUserCoins, debitUserCoins, activateAdFreeSubscription } = require('../utils/coinService');

const router = express.Router();

const adminApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many admin API requests. Please slow down.' },
});

router.use(adminApiLimiter);
router.use(csrfOriginGuard);
router.use(requireAdmin);

// Automatic audit trail for every mutating Admin operation
router.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }
  res.on('finish', () => {
    const ok = res.statusCode >= 200 && res.statusCode < 400;
    const cleanPath = String(req.path || '/').replace(/\/[0-9a-fA-F]{24}/g, '/:id');
    const action = `${req.method.toLowerCase()} ${cleanPath}`;
    let details = '';
    if (cleanPath === '/users/:id/coins' && req.body) {
      details = `${req.body.operation === 'deduct' ? 'Deduct' : 'Add'} ${req.body.coins || 0} ${req.body.coinType || 'gold'} coins`;
    } else if (cleanPath === '/users/:id/ad-free') {
      details = 'Grant 30 days of Ad-Free access (no payment or coin credit)';
    } else if (cleanPath === '/payment-config') {
      details = 'Updated Razorpay & Smart Link Ad configuration';
    } else if (req.body?.title) {
      details = `Title: ${String(req.body.title).slice(0, 80)}`;
    } else if (req.body?.name) {
      details = `Name: ${String(req.body.name).slice(0, 80)}`;
    }
    logAdminAudit({
      action,
      status: ok ? 'success' : 'failed',
      req,
      account: req.account,
      targetType: cleanPath.split('/')[1] || 'admin',
      targetId: req.params?.id || '',
      details: details || `HTTP ${res.statusCode}`,
    });
  });
  next();
});

router.use(require('../middleware/admin/access'));

function isValidObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ''));
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, WEBP, and GIF images are allowed.'));
    }
    return cb(null, true);
  },
});

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-m4v',
  'video/x-matroska',
]);

const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: (process.env.VERCEL ? 4 : 500) * 1024 * 1024 }, // 500 MB max on direct server fallback
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_VIDEO_MIMES.has(file.mimetype) && !String(file.mimetype || '').startsWith('video/')) {
      return cb(new Error('Only MP4, WEBM, MOV, MKV, and OGG video files are allowed.'));
    }
    return cb(null, true);
  },
});

const ALLOWED_MEDIA_KINDS = new Set([
  'poster',
  'cover',
  'banner',
  'thumbnail',
  'profile',
  'video',
  'movie',
  'logo',
  'other',
]);

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const ANILIST_DONGHUA_QUERY = `
  query ($search: String) {
    Page(page: 1, perPage: 10) {
      media(search: $search, type: ANIME, countryOfOrigin: CN, sort: SEARCH_MATCH) {
        id
        title {
          romaji
          english
          native
        }
        format
        status
        description(asHtml: false)
        seasonYear
        episodes
        averageScore
        genres
        coverImage {
          extraLarge
          large
          medium
        }
        bannerImage
      }
    }
  }
`;

function stripHtmlTags(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeArrayField(value, fallback = []) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    const parsed = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return parsed.length ? parsed : fallback;
  }
  return fallback;
}

function sanitizeImageField(value, fallback = '') {
  const trimmed = String(value || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/')) return trimmed;
  if (isValidExternalImageUrl(trimmed)) return trimmed;
  return fallback;
}

function normalizeCoinPriceInput(accessType, rawCoinPrice) {
  if (accessType !== 'premium') return { ok: true, coinPrice: 0 };
  const num = Number(rawCoinPrice);
  if (!Number.isFinite(num) || num < 1) {
    return {
      ok: false,
      error: 'Please enter a valid Coin Price (at least 1 Coin) for Premium content.',
    };
  }
  return { ok: true, coinPrice: Math.floor(num) };
}

/**
 * GET /api/admin/performance
 * Real-time server, database, cache, and background queue telemetry.
 */
router.get('/performance', requireAdmin, (req, res) => {
  const perf = getPerformanceSnapshot();
  res.json({
    ...perf,
    db: getDbHealthStats(),
    traffic: getTrafficStats(),
    queue: getQueueStats(),
  });
});

/**
 * GET /api/admin/stats
 */
router.get('/stats', async (req, res) => {
  try {
    const { Donghua, DonghuaMovie, Episode, MediaAsset, CoinPackage } = getAdminModels();
    const { User, EpisodeUnlock } = getUserModels();

    const validDonghuaIds = await Donghua.distinct('_id');
    const validEpisodeFilter = { donghuaId: { $in: validDonghuaIds } };

    const [
      totalDonghua,
      ongoingDonghua,
      completedDonghua,
      totalMovies,
      totalEpisodes,
      totalMedia,
      totalUsers,
      totalUnlocks,
      coinPackages,
    ] = await Promise.all([
      Donghua.countDocuments(),
      Donghua.countDocuments({ status: 'Ongoing' }),
      Donghua.countDocuments({ status: 'Completed' }),
      DonghuaMovie.countDocuments(),
      Episode.countDocuments(validEpisodeFilter),
      MediaAsset.countDocuments(),
      User.countDocuments(),
      EpisodeUnlock.countDocuments(),
      CoinPackage.countDocuments({ active: true }),
    ]);

    res.json({
      totalDonghua,
      ongoingDonghua,
      completedDonghua,
      totalMovies,
      totalEpisodes,
      totalMedia,
      totalUsers,
      totalUnlocks,
      coinPackages,
      cloudinaryConfigured: isCloudinaryConfigured(),
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ error: 'Failed to load admin statistics' });
  }
});

function resolvePeriodRange(periodRaw, startRaw, endRaw) {
  const period = String(periodRaw || 'all').toLowerCase();
  const now = new Date();
  let start = null;
  let end = new Date(now);

  if (period === 'today') {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
  } else if (period === 'yesterday') {
    start = new Date(now);
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setHours(23, 59, 59, 999);
  } else if (period === '7d') {
    start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (period === '30d') {
    start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (period === 'year') {
    start = new Date(now.getFullYear(), 0, 1);
  } else if (period === '12m') {
    start = new Date(now);
    start.setFullYear(start.getFullYear() - 1);
  } else if (period === 'custom' && startRaw) {
    const parsedStart = new Date(startRaw);
    if (!Number.isNaN(parsedStart.getTime())) {
      start = parsedStart;
      start.setHours(0, 0, 0, 0);
    }
    if (endRaw) {
      const parsedEnd = new Date(endRaw);
      if (!Number.isNaN(parsedEnd.getTime())) {
        end = parsedEnd;
        end.setHours(23, 59, 59, 999);
      }
    }
  }

  return { period, start, end };
}

/**
 * GET /api/admin/dashboard-analytics
 * Comprehensive real-time MongoDB analytics for the Admin Dashboard with date filtering.
 */
router.get('/dashboard-analytics', async (req, res) => {
  try {
    const { period, start: rawStart, end } = resolvePeriodRange(
      req.query?.period,
      req.query?.startDate,
      req.query?.endDate
    );

    const { Donghua, DonghuaMovie, Episode, AdminAuditLog, PaymentConfig } = getAdminModels();
    const {
      User,
      CoinPurchase,
      CoinTransaction,
      EpisodeUnlock,
      Comment,
      AdRewardSession,
      WatchAnalyticsSession,
    } = getUserModels();

    const cfgDoc = await PaymentConfig.findOne({ key: 'default' }).select('analyticsResetAt').lean();
    const resetAt = cfgDoc?.analyticsResetAt ? new Date(cfgDoc.analyticsResetAt) : null;
    const start =
      resetAt && (!rawStart || rawStart < resetAt) ? resetAt : rawStart;

    const dateFilter = (field = 'createdAt') =>
      start ? { [field]: { $gte: start, $lte: end } } : {};

    const [
      totalUsers,
      blockedUsers,
      newUsersInPeriod,
      totalDonghua,
      ongoingDonghua,
      completedDonghua,
      totalMovies,
      totalEpisodes,
      freeEpisodes,
      premiumGoldEpisodes,
      premiumSilverEpisodes,
      freeMovies,
      premiumGoldMovies,
      premiumSilverMovies,
      pendingPaymentsCount,
      failedPaymentsCount,
      completedPaymentsCount,
      cancelledPaymentsCount,
      failedAuditCount,
      totalComments,
      totalUnlocks,
      adVerifiedCount,
      revenueAgg,
      coinTxAgg,
      allContentMeta,
      topDonghuaRaw,
      topMoviesRaw,
      latestEpisodesRaw,
      latestUsersRaw,
      latestPurchasesRaw,
      latestUnlocksRaw,
      latestCommentsRaw,
      weekly, loginTypes, sessionGroups,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ blocked: true }),
      User.countDocuments(dateFilter('createdAt')),
      Donghua.countDocuments(),
      Donghua.countDocuments({ status: 'Ongoing' }),
      Donghua.countDocuments({ status: 'Completed' }),
      DonghuaMovie.countDocuments(),
      Episode.countDocuments({ donghuaId: { $in: await Donghua.distinct('_id') } }),
      Episode.countDocuments({ donghuaId: { $in: await Donghua.distinct('_id') }, accessType: 'free' }),
      Episode.countDocuments({
        donghuaId: { $in: await Donghua.distinct('_id') },
        accessType: 'premium',
        coinType: { $ne: 'silver' },
      }),
      Episode.countDocuments({
        donghuaId: { $in: await Donghua.distinct('_id') },
        accessType: 'premium',
        coinType: 'silver',
      }),
      DonghuaMovie.countDocuments({ accessType: 'free' }),
      DonghuaMovie.countDocuments({ accessType: 'premium', coinType: { $ne: 'silver' } }),
      DonghuaMovie.countDocuments({ accessType: 'premium', coinType: 'silver' }),
      CoinPurchase.countDocuments({ status: { $in: ['pending', 'processing'] } }),
      CoinPurchase.countDocuments({ status: 'failed', ...dateFilter('createdAt') }),
      CoinPurchase.countDocuments({ status: 'completed', ...dateFilter('createdAt') }),
      CoinPurchase.countDocuments({ status: 'cancelled', ...dateFilter('createdAt') }),
      AdminAuditLog.countDocuments({
        status: { $in: ['failed', 'blocked'] },
        ...dateFilter('createdAt'),
      }),
      Comment.countDocuments(dateFilter('createdAt')),
      EpisodeUnlock.countDocuments(dateFilter('unlockedAt')),
      AdRewardSession.countDocuments({ status: 'claimed', ...dateFilter('claimedAt') }),
      CoinPurchase.aggregate([
        { $match: { status: 'completed', ...dateFilter('createdAt') } },
        {
          $group: {
            _id: null,
            revenueInr: {
              $sum: { $cond: [{ $eq: ['$currency', 'INR'] }, '$amount', 0] },
            },
            totalCoinsPurchased: { $sum: '$coins' },
          },
        },
      ]),
      CoinTransaction.aggregate([
        { $match: dateFilter('createdAt') },
        {
          $group: {
            _id: { coinType: '$coinType', type: '$type', direction: '$direction' },
            totalCoins: { $sum: '$coins' },
            count: { $sum: 1 },
          },
        },
      ]),
      Promise.all([
        Donghua.find().select('genres languages').lean(),
        DonghuaMovie.find().select('genres languages').lean(),
      ]),
      Donghua.find()
        .sort({ popular: -1, featured: -1, rating: -1, createdAt: -1 })
        .limit(6)
        .select('slug title poster rating episodeCount status featured popular')
        .lean(),
      DonghuaMovie.find()
        .sort({ featured: -1, rating: -1, createdAt: -1 })
        .limit(6)
        .select('slug title poster rating accessType coinType coinPrice featured')
        .lean(),
      Episode.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('donghuaId donghuaSlug episodeNumber title thumbnail accessType coinType coinPrice createdAt')
        .lean(),
      User.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('displayName mobileNumber email blocked createdAt silverBalance goldBalance coinBalance')
        .lean(),
      CoinPurchase.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('orderId userId packageName coins amount currency status createdAt')
        .lean(),
      EpisodeUnlock.find()
        .sort({ unlockedAt: -1 })
        .limit(6)
        .select('userId targetType title coinType coinsSpent unlockedAt')
        .lean(),
      Comment.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('authorName content targetType targetId createdAt')
        .lean(),
      require('../utils/dashboardWeek')({ User, EpisodeUnlock, CoinPurchase, WatchAnalyticsSession }, end, resetAt),
      User.aggregate([
        { $match: dateFilter('createdAt') },
        { $group: {
          _id: { $cond: [
            { $in: ['google', { $ifNull: ['$authProviders', []] }] },
            { $cond: [{ $in: ['password', '$authProviders'] }, 'Both', 'Google'] },
            'Password',
          ] },
          count: { $sum: 1 },
        } },
      ]),
      WatchAnalyticsSession.aggregate([
        { $match: dateFilter('startedAt') },
        { $group: {
          _id: {
            day: { $isoDayOfWeek: { date: '$startedAt', timezone: 'Asia/Kolkata' } },
            hour: { $hour: { date: '$startedAt', timezone: 'Asia/Kolkata' } },
            device: { $ifNull: ['$deviceType', 'Unknown'] },
          },
          count: { $sum: 1 },
        } },
      ]),
    ]);

    const activeUsers = Math.max(0, totalUsers - blockedUsers);
    const totalRevenueInr = Number(revenueAgg?.[0]?.revenueInr || 0);

    let silverEarned = 0;
    let goldPurchased = Number(revenueAgg?.[0]?.totalCoinsPurchased || 0);
    let coinsSpent = 0;
    for (const row of coinTxAgg) {
      if (row._id.type === 'ad_reward' && row._id.coinType === 'silver') {
        silverEarned += row.totalCoins;
      }
      if (row._id.type === 'spend') {
        coinsSpent += row.totalCoins;
      }
    }

    // Top Genres & Languages from real Donghua + Movies
    const genreCounts = new Map();
    const languageCounts = new Map();
    const [dMeta, mMeta] = allContentMeta;
    for (const doc of [...dMeta, ...mMeta]) {
      for (const g of doc.genres || []) {
        const clean = String(g || '').trim();
        if (clean) genreCounts.set(clean, (genreCounts.get(clean) || 0) + 1);
      }
      for (const l of doc.languages || []) {
        const clean = String(l || '').trim();
        if (clean) languageCounts.set(clean, (languageCounts.get(clean) || 0) + 1);
      }
    }
    const topGenres = [...genreCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));
    const topLanguages = [...languageCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));

    // Enrich latest episodes with Donghua title/poster
    const epDonghuaIds = [
      ...new Set(latestEpisodesRaw.map((e) => String(e.donghuaId || '')).filter(isValidObjectId)),
    ];
    const epDonghuas = epDonghuaIds.length
      ? await Donghua.find({ _id: { $in: epDonghuaIds } }).select('title slug poster').lean()
      : [];
    const epDonghuaMap = new Map(epDonghuas.map((d) => [String(d._id), d]));

    // Enrich latest purchases with User displayName
    const purchaseUserIds = [
      ...new Set(latestPurchasesRaw.map((p) => String(p.userId || '')).filter(isValidObjectId)),
    ];
    const purchaseUsers = purchaseUserIds.length
      ? await User.find({ _id: { $in: purchaseUserIds } }).select('displayName mobileNumber').lean()
      : [];
    const purchaseUserMap = new Map(purchaseUsers.map((u) => [String(u._id), u]));

    const devices = {};
    const peakHours = Array(168).fill(0);
    for (const { _id: { day, hour, device }, count } of sessionGroups) {
      devices[device] = (devices[device] || 0) + count;
      peakHours[(day - 1) * 24 + hour] += count;
    }

    const [
      totalArtists,
      silverClaimUsersArr,
      goldPurchaseUsersArr,
      activeVisitorsArr,
    ] = await Promise.all([
      User.countDocuments({ role: 'artist' }),
      AdRewardSession.distinct('userId', { status: 'claimed', ...dateFilter('createdAt') }),
      CoinPurchase.distinct('userId', { status: 'completed', ...dateFilter('createdAt') }),
      WatchAnalyticsSession.distinct('viewerKey', dateFilter('startedAt')),

    ]);

    res.json({
      period,
      analyticsResetAt: resetAt,
      needsAttention: {
        pendingPayments: pendingPaymentsCount,
        failedPayments: failedPaymentsCount,
        blockedUsers,
        securityAlerts: failedAuditCount,
      },
      overview: {
        totalUsers,
        totalArtists,
        activeUsers,
        blockedUsers,
        newUsersInPeriod,
        activeVisitorsInPeriod: activeVisitorsArr.length,
        totalDonghua,
        ongoingDonghua,
        completedDonghua,
        totalMovies,
        totalEpisodes,
        freeEpisodes,
        premiumEpisodes: premiumGoldEpisodes + premiumSilverEpisodes,
        totalComments,
        totalUnlocks,
        adClaimsCount: adVerifiedCount,
        silverClaimUsers: silverClaimUsersArr.length,
        goldPurchasesCount: completedPaymentsCount,
        goldPurchaseUsers: goldPurchaseUsersArr.length,
        successfulPayments: completedPaymentsCount,
        failedPayments: failedPaymentsCount,
        cancelledPayments: cancelledPaymentsCount,
        newEpisodeViewsInPeriod: peakHours.reduce((sum, n) => sum + n, 0),
        silverEarned,
        goldPurchased,
        coinsSpent,
        totalRevenueInr,
      },
      charts: {
        contentAccess: {
          free: freeEpisodes + freeMovies,
          premiumGold: premiumGoldEpisodes + premiumGoldMovies,
          premiumSilver: premiumSilverEpisodes + premiumSilverMovies,
        },
        paymentStatus: {
          completed: completedPaymentsCount,
          pending: pendingPaymentsCount,
          failed: failedPaymentsCount,
          cancelled: cancelledPaymentsCount,
        },
        coinEconomy: {
          silverEarned,
          goldPurchased,
          coinsSpent,
        },
        topGenres,
        topLanguages,
        ...weekly, peakHours, devices,
        loginTypes: Object.fromEntries(loginTypes.map(r => [r._id, r.count])),
      },
      hotContent: {
        topDonghua: topDonghuaRaw.map((d) => ({
          id: String(d._id),
          slug: d.slug,
          title: d.title,
          poster: d.poster || '/posters/placeholder.svg',
          rating: d.rating || 8.5,
          episodeCount: d.episodeCount || 0,
          status: d.status || 'Ongoing',
        })),
        topMovies: topMoviesRaw.map((m) => ({
          id: String(m._id),
          slug: m.slug,
          title: m.title,
          poster: m.poster || '/posters/placeholder.svg',
          rating: m.rating || 8.5,
          accessType: m.accessType || 'free',
          coinPrice: m.coinPrice || 0,
        })),
        latestEpisodes: latestEpisodesRaw.map((e) => {
          const d = epDonghuaMap.get(String(e.donghuaId));
          return {
            id: String(e._id),
            donghuaId: String(e.donghuaId),
            donghuaTitle: d?.title || e.donghuaSlug,
            poster: e.thumbnail || d?.poster || '/posters/placeholder.svg',
            episodeNumber: e.episodeNumber,
            title: e.title,
            accessType: e.accessType || 'free',
            coinPrice: e.coinPrice || 0,
            createdAt: e.createdAt,
          };
        }),
      },
      latestActivity: {
        users: latestUsersRaw.map((u) => ({
          id: String(u._id),
          displayName: u.displayName || 'Donghua Fan',
          mobileNumber: u.mobileNumber,
          blocked: Boolean(u.blocked),
          silverBalance: u.silverBalance || 0,
          goldBalance: u.goldBalance ?? u.coinBalance ?? 0,
          createdAt: u.createdAt,
        })),
        purchases: latestPurchasesRaw.map((p) => {
          const u = purchaseUserMap.get(String(p.userId));
          return {
            orderId: p.orderId,
            userId: String(p.userId),
            userName: u?.displayName || u?.mobileNumber || 'User',
            packageName: p.packageName,
            coins: p.coins,
            amount: p.amount,
            currency: p.currency || 'INR',
            status: p.status,
            createdAt: p.createdAt,
          };
        }),
        unlocks: latestUnlocksRaw.map((u) => ({
          id: String(u._id),
          title: u.title,
          targetType: u.targetType,
          coinType: u.coinType,
          coinsSpent: u.coinsSpent,
          unlockedAt: u.unlockedAt,
        })),
        comments: latestCommentsRaw.map((c) => ({
          id: String(c._id),
          authorName: c.authorName,
          content: c.content,
          targetType: c.targetType,
          createdAt: c.createdAt,
        })),
      },
    });
  } catch (err) {
    console.error('Admin dashboard analytics error:', err);
    res.status(500).json({ error: 'Failed to load dashboard analytics' });
  }
});

/**
 * GET /api/admin/lookup?title=...
 * Searches AniList (Chinese Donghua, countryOfOrigin: CN) to help pre-fill form fields.
 */
router.get('/lookup', async (req, res) => {
  try {
    const title = String(req.query.title || '').trim();
    if (!title) {
      return res.status(400).json({ error: 'Please enter a Donghua title to look up.' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: ANILIST_DONGHUA_QUERY,
        variables: { search: title },
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return res.status(502).json({ error: 'Metadata lookup service is temporarily unavailable.' });
    }

    const json = await response.json();
    const matches = json?.data?.Page?.media || [];

    if (!matches.length) {
      return res.status(404).json({
        error: `No official Donghua metadata found for "${title}". You can fill in the details manually.`,
      });
    }

    const normalizedResults = matches.map((item) => {
      const englishOrRomaji = item.title?.english || item.title?.romaji || title;
      const poster = item.coverImage?.extraLarge || item.coverImage?.large || '';
      const cover = item.coverImage?.large || poster;
      const banner = item.bannerImage || poster;
      return {
        sourceId: item.id,
        title: englishOrRomaji,
        altTitle: item.title?.native || item.title?.romaji || '',
        format: item.format === 'MOVIE' ? 'movie' : 'donghua',
        description: stripHtmlTags(item.description),
        releaseYear: item.seasonYear || new Date().getFullYear(),
        genres: Array.isArray(item.genres) ? item.genres.slice(0, 6) : [],
        status: item.status === 'FINISHED' ? 'Completed' : 'Ongoing',
        totalEpisodes: item.episodes || 0,
        rating: item.averageScore ? Number((item.averageScore / 10).toFixed(1)) : 8.5,
        poster,
        cover,
        banner,
      };
    });

    res.json({
      bestMatch: normalizedResults[0],
      matches: normalizedResults,
    });
  } catch (err) {
    console.error('Donghua lookup error:', err);
    res.status(500).json({
      error: 'Unable to fetch Donghua metadata right now. You can enter the details manually.',
    });
  }
});

/**
 * =========================
 * DONGHUA SERIES MANAGEMENT
 * =========================
 */
router.get('/donghua', async (req, res) => {
  try {
    const { Donghua } = getAdminModels();
    const list = await Donghua.find().sort({ featured: -1, createdAt: -1 }).lean();
    res.json(list.map(serializeDonghua));
  } catch {
    res.status(500).json({ error: 'Failed to fetch donghua catalog' });
  }
});

router.post('/donghua', async (req, res) => {
  try {
    const { Donghua } = getAdminModels();
    const body = req.body || {};

    if (!body.title || !String(body.title).trim()) {
      return res.status(400).json({ error: 'Donghua title is required.' });
    }

    let slug = slugify(body.slug || body.title);
    if (!slug) slug = `donghua-${Date.now()}`;

    const existing = await Donghua.findOne({ slug });
    if (existing) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const thumbnailImage = sanitizeImageField(body.thumbnailImage ?? body.poster ?? body.cover, '');
    const bannerImage = sanitizeImageField(body.bannerImage ?? body.banner, '');

    const created = await Donghua.create({
      slug,
      title: String(body.title).trim(),
      altTitle: String(body.altTitle || '').trim(),
      description: String(body.description || body.synopsis || '').trim(),
      genres: normalizeArrayField(body.genres, ['Action', 'Fantasy']),
      releaseYear: Number(body.releaseYear) || new Date().getFullYear(),
      rating: Number(body.rating) || 8.0,
      totalEpisodes: Number(body.totalEpisodes) || 0,
      episodeCount: Number(body.episodeCount) || 0,
      status: body.status === 'Completed' ? 'Completed' : 'Ongoing',
      subDub: String(body.subDub || 'SUB • DUB').trim(),
      languages: normalizeArrayField(body.languages, ['Chinese', 'Tamil']),
      thumbnailImage,
      bannerImage,
      poster: thumbnailImage,
      cover: thumbnailImage,
      banner: bannerImage,
      duration: String(body.duration || '24m').trim(),
      featured: Boolean(body.featured),
      popular: Boolean(body.popular),
    });

    await invalidateCatalogCache();
    res.status(201).json(serializeDonghua(created));
  } catch (err) {
    console.error('Create donghua error:', err);
    res.status(500).json({ error: 'Failed to create donghua series' });
  }
});

router.put('/donghua/:id', async (req, res) => {
  try {
    const existing = await findDonghuaByIdentifier(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Donghua not found' });
    }

    const { Donghua } = getAdminModels();
    const body = req.body || {};
    const updates = {};

    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.altTitle !== undefined) updates.altTitle = String(body.altTitle).trim();
    if (body.description !== undefined || body.synopsis !== undefined) {
      updates.description = String(body.description ?? body.synopsis ?? '').trim();
    }
    if (body.genres !== undefined) updates.genres = normalizeArrayField(body.genres, ['Action']);
    if (body.languages !== undefined) {
      updates.languages = normalizeArrayField(body.languages, ['Chinese', 'Tamil']);
    }
    if (body.releaseYear !== undefined) {
      updates.releaseYear = Number(body.releaseYear) || existing.releaseYear;
    }
    if (body.rating !== undefined) updates.rating = Number(body.rating) || existing.rating;
    if (body.totalEpisodes !== undefined) updates.totalEpisodes = Number(body.totalEpisodes) || 0;
    if (body.status !== undefined) {
      updates.status = body.status === 'Completed' ? 'Completed' : 'Ongoing';
    }
    if (body.subDub !== undefined) updates.subDub = String(body.subDub).trim();
    if (body.thumbnailImage !== undefined) {
      const thumb = sanitizeImageField(body.thumbnailImage, '');
      updates.thumbnailImage = thumb;
      updates.poster = thumb;
      updates.cover = thumb;
    } else {
      if (body.poster !== undefined) updates.poster = sanitizeImageField(body.poster, '');
      if (body.cover !== undefined) updates.cover = sanitizeImageField(body.cover, '');
    }
    if (body.bannerImage !== undefined) {
      const bnr = sanitizeImageField(body.bannerImage, '');
      updates.bannerImage = bnr;
      updates.banner = bnr;
    } else if (body.banner !== undefined) {
      updates.banner = sanitizeImageField(body.banner, '');
    }
    if (body.duration !== undefined) updates.duration = String(body.duration).trim();
    if (body.featured !== undefined) updates.featured = Boolean(body.featured);
    if (body.popular !== undefined) updates.popular = Boolean(body.popular);

    const updated = await Donghua.findByIdAndUpdate(existing._id, updates, { new: true }).lean();
    await invalidateCatalogCache();
    res.json(serializeDonghua(updated));
  } catch (err) {
    console.error('Update donghua error:', err);
    res.status(500).json({ error: 'Failed to update donghua' });
  }
});

router.delete('/donghua/:id', async (req, res) => {
  try {
    const existing = await findDonghuaByIdentifier(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Donghua not found' });
    }
    const { Donghua, Episode } = getAdminModels();
    const { User, Comment, EpisodeUnlock, WatchHistory } = getUserModels();
    const eps = await Episode.find({ donghuaId: existing._id }).select('_id').lean();
    const epIds = eps.map((e) => String(e._id));

    await Promise.all([
      Episode.deleteMany({ donghuaId: existing._id }),
      Donghua.deleteOne({ _id: existing._id }),
      WatchHistory.deleteMany({
        contentId: { $in: [existing.slug, String(existing._id)] },
      }),
      User.updateMany(
        {},
        {
          $pull: {
            watchlist: existing.slug,
          },
        }
      ),
      epIds.length
        ? Comment.deleteMany({ targetType: 'episode', targetId: { $in: epIds } })
        : Promise.resolve(),
      epIds.length
        ? EpisodeUnlock.deleteMany({ targetType: 'episode', targetId: { $in: epIds } })
        : Promise.resolve(),
    ]);
    await invalidateCatalogCache();
    res.json({ deleted: true, id: existing.slug });
  } catch {
    res.status(500).json({ error: 'Failed to delete donghua' });
  }
});

/**
 * =========================
 * DONGHUA MOVIES MANAGEMENT
 * =========================
 */
router.get('/movies', async (req, res) => {
  try {
    const { DonghuaMovie } = getAdminModels();
    const list = await DonghuaMovie.find().sort({ featured: -1, createdAt: -1 }).lean();
    res.json(
      list.map((doc) => ({
        ...serializeMovie(doc),
        videoUrl: doc.videoUrl || '',
        embedUrl: doc.embedUrl || '',
      }))
    );
  } catch {
    res.status(500).json({ error: 'Failed to fetch donghua movies' });
  }
});

router.post('/movies', async (req, res) => {
  try {
    const { DonghuaMovie, MoviePart } = getAdminModels();
    const body = req.body || {};

    if (!body.title || !String(body.title).trim()) {
      return res.status(400).json({ error: 'Movie title is required.' });
    }

    let videoResult = { ok: true, videoProvider: 'youtube', videoId: '', videoUrl: '', embedUrl: '' };
    if (String(body.videoUrl || '').trim()) {
      videoResult = await processVideoInput({
        videoProvider: body.videoProvider,
        videoUrl: body.videoUrl,
      });
      if (!videoResult.ok) {
        return res.status(400).json({ error: videoResult.error });
      }
    }

    let slug = slugify(body.slug || body.title);
    if (!slug) slug = `movie-${Date.now()}`;

    const existing = await DonghuaMovie.findOne({ slug });
    if (existing) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const movieAccessType = body.accessType === 'premium' ? 'premium' : 'free';
    const coinPriceCheck = normalizeCoinPriceInput(movieAccessType, body.coinPrice ?? 10);
    if (!coinPriceCheck.ok) {
      return res.status(400).json({ error: coinPriceCheck.error });
    }

    const thumbnailImage = sanitizeImageField(body.thumbnailImage ?? body.poster ?? body.cover, '');
    const bannerImage = sanitizeImageField(body.bannerImage ?? body.banner, '');

    const created = await DonghuaMovie.create({
      slug,
      title: String(body.title).trim(),
      altTitle: String(body.altTitle || '').trim(),
      description: String(body.description || body.synopsis || '').trim(),
      genres: normalizeArrayField(body.genres, ['Action', 'Fantasy']),
      releaseYear: Number(body.releaseYear) || new Date().getFullYear(),
      duration: String(body.duration || '1h 45m').trim(),
      languages: normalizeArrayField(body.languages, ['Chinese', 'Tamil']),
      rating: Number(body.rating) || 8.0,
      subDub: String(body.subDub || 'SUB • DUB').trim(),
      thumbnailImage,
      bannerImage,
      poster: thumbnailImage,
      cover: thumbnailImage,
      banner: bannerImage,
      accessType: movieAccessType,
      coinType: body.coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: coinPriceCheck.coinPrice,
      videoProvider: videoResult.videoProvider,
      videoId: videoResult.videoId,
      videoUrl: videoResult.videoUrl,
      embedUrl: videoResult.embedUrl,
      partCount: videoResult.videoUrl ? 1 : 0,
      featured: Boolean(body.featured),
    });

    if (videoResult.videoUrl) {
      await MoviePart.create({
        movieId: created._id,
        movieSlug: created.slug,
        partNumber: 1,
        title: 'Part 01',
        duration: created.duration || '25m',
        accessType: created.accessType,
        coinType: created.coinType,
        coinPrice: created.coinPrice,
        videoProvider: created.videoProvider,
        videoId: created.videoId,
        videoUrl: created.videoUrl,
        embedUrl: created.embedUrl,
      });
    }

    await invalidateCatalogCache();
    res.status(201).json(serializeMovie(created));
  } catch (err) {
    console.error('Create movie error:', err);
    res.status(500).json({ error: 'Failed to create donghua movie' });
  }
});

router.put('/movies/:id', async (req, res) => {
  try {
    const existing = await findMovieByIdentifier(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Donghua Movie not found' });
    }

    const { DonghuaMovie } = getAdminModels();
    const body = req.body || {};
    const updates = {};

    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.altTitle !== undefined) updates.altTitle = String(body.altTitle).trim();
    if (body.description !== undefined || body.synopsis !== undefined) {
      updates.description = String(body.description ?? body.synopsis ?? '').trim();
    }
    if (body.genres !== undefined) updates.genres = normalizeArrayField(body.genres, ['Action']);
    if (body.languages !== undefined) {
      updates.languages = normalizeArrayField(body.languages, ['Chinese', 'Tamil']);
    }
    if (body.releaseYear !== undefined) {
      updates.releaseYear = Number(body.releaseYear) || existing.releaseYear;
    }
    if (body.duration !== undefined) updates.duration = String(body.duration).trim();
    if (body.rating !== undefined) updates.rating = Number(body.rating) || existing.rating;
    if (body.subDub !== undefined) updates.subDub = String(body.subDub).trim();
    if (body.thumbnailImage !== undefined) {
      const thumb = sanitizeImageField(body.thumbnailImage, '');
      updates.thumbnailImage = thumb;
      updates.poster = thumb;
      updates.cover = thumb;
    } else {
      if (body.poster !== undefined) updates.poster = sanitizeImageField(body.poster, '');
      if (body.cover !== undefined) updates.cover = sanitizeImageField(body.cover, '');
    }
    if (body.bannerImage !== undefined) {
      const bnr = sanitizeImageField(body.bannerImage, '');
      updates.bannerImage = bnr;
      updates.banner = bnr;
    } else if (body.banner !== undefined) {
      updates.banner = sanitizeImageField(body.banner, '');
    }
    if (body.accessType !== undefined || body.coinPrice !== undefined) {
      const nextAccess =
        body.accessType !== undefined
          ? body.accessType === 'premium'
            ? 'premium'
            : 'free'
          : existing.accessType;
      const coinPriceCheck = normalizeCoinPriceInput(
        nextAccess,
        body.coinPrice !== undefined ? body.coinPrice : existing.coinPrice || 10
      );
      if (!coinPriceCheck.ok) {
        return res.status(400).json({ error: coinPriceCheck.error });
      }
      updates.accessType = nextAccess;
      updates.coinPrice = coinPriceCheck.coinPrice;
    }
    if (body.coinType !== undefined) {
      updates.coinType = body.coinType === 'silver' ? 'silver' : 'gold';
    }
    if (body.featured !== undefined) updates.featured = Boolean(body.featured);

    if (String(body.videoUrl || '').trim()) {
      const videoResult = await processVideoInput({
        videoProvider: body.videoProvider || existing.videoProvider,
        videoUrl: body.videoUrl,
      });
      if (!videoResult.ok) {
        return res.status(400).json({ error: videoResult.error });
      }
      updates.videoProvider = videoResult.videoProvider;
      updates.videoId = videoResult.videoId;
      updates.videoUrl = videoResult.videoUrl;
      updates.embedUrl = videoResult.embedUrl;
    }

    const updated = await DonghuaMovie.findByIdAndUpdate(existing._id, updates, { new: true }).lean();
    await invalidateCatalogCache();
    res.json(serializeMovie(updated));
  } catch (err) {
    console.error('Update movie error:', err);
    res.status(500).json({ error: 'Failed to update donghua movie' });
  }
});

router.delete('/movies/:id', async (req, res) => {
  try {
    const existing = await findMovieByIdentifier(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Donghua Movie not found' });
    }
    const { DonghuaMovie, MoviePart } = getAdminModels();
    const { User, Comment, EpisodeUnlock, WatchHistory } = getUserModels();

    await Promise.all([
      MoviePart.deleteMany({ movieId: existing._id }),
      DonghuaMovie.deleteOne({ _id: existing._id }),
      WatchHistory.deleteMany({ contentId: { $in: [existing.slug, String(existing._id)] } }),
      User.updateMany(
        {},
        {
          $pull: {
            watchlist: existing.slug,
          },
        }
      ),
      Comment.deleteMany({ targetType: 'movie', targetId: { $in: [existing.slug, String(existing._id)] } }),
      EpisodeUnlock.deleteMany({ targetType: 'movie', targetId: String(existing._id) }),
    ]);
    await invalidateCatalogCache();
    res.json({ deleted: true, id: existing.slug });
  } catch {
    res.status(500).json({ error: 'Failed to delete donghua movie' });
  }
});

/**
 * =========================
 * MOVIE PLAYLIST PARTS CRUD
 * =========================
 */
router.get('/movie-parts/:movieId', requirePermission('movies'), async (req, res) => {
  try {
    const movie = await findMovieByIdentifier(req.params.movieId);
    if (!movie) return res.status(404).json({ error: 'Movie playlist not found' });
    const { MoviePart } = getAdminModels();
    const parts = await MoviePart.find({ movieId: movie._id }).sort({ partNumber: 1 }).lean();
    res.json(
      parts.map((p) => ({
        id: String(p._id),
        _id: String(p._id),
        movieId: String(p.movieId),
        movieSlug: p.movieSlug,
        partNumber: p.partNumber,
        title: p.title,
        duration: p.duration,
        accessType: p.accessType || 'free',
        coinType: p.coinType || 'gold',
        coinPrice: p.coinPrice || 0,
        videoProvider: p.videoProvider || 'youtube',
        videoUrl: p.videoUrl || '',
        embedUrl: p.embedUrl || '',
      }))
    );
  } catch {
    res.status(500).json({ error: 'Failed to load movie parts' });
  }
});

router.post('/movie-parts', requirePermission('movies'), async (req, res) => {
  try {
    const { MoviePart, DonghuaMovie } = getAdminModels();
    const body = req.body || {};
    const movie = await findMovieByIdentifier(body.movieId);
    if (!movie) return res.status(404).json({ error: 'Movie playlist not found' });

    const partNumber = Math.max(1, Math.floor(Number(body.partNumber) || 1));
    const dup = await MoviePart.exists({ movieId: movie._id, partNumber });
    if (dup) {
      return res.status(409).json({
        error: `Part ${String(partNumber).padStart(2, '0')} already exists in this movie playlist.`,
      });
    }

    const videoResult = await processVideoInput({
      videoProvider: body.videoProvider,
      videoUrl: body.videoUrl,
    });
    if (!videoResult.ok) {
      return res.status(400).json({ error: videoResult.error });
    }

    const accessType = body.accessType === 'premium' ? 'premium' : 'free';
    const coinPriceCheck = normalizeCoinPriceInput(accessType, body.coinPrice ?? 10);
    if (!coinPriceCheck.ok) {
      return res.status(400).json({ error: coinPriceCheck.error });
    }

    const created = await MoviePart.create({
      movieId: movie._id,
      movieSlug: movie.slug,
      partNumber,
      title: String(body.title || `Part ${String(partNumber).padStart(2, '0')}`).trim(),
      duration: String(body.duration || '25m').trim(),
      accessType,
      coinType: body.coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: coinPriceCheck.coinPrice,
      videoProvider: videoResult.videoProvider,
      videoId: videoResult.videoId,
      videoUrl: videoResult.videoUrl,
      embedUrl: videoResult.embedUrl,
    });

    const count = await MoviePart.countDocuments({ movieId: movie._id });
    await DonghuaMovie.updateOne({ _id: movie._id }, { $set: { partCount: count } });
    await invalidateCatalogCache();
    res.status(201).json({ ...created.toObject(), id: String(created._id) });
  } catch (err) {
    console.error('Create movie part error:', err);
    res.status(500).json({ error: 'Failed to add movie part' });
  }
});

router.post('/movie-parts/bulk', requirePermission('movies'), async (req, res) => {
  try {
    const { MoviePart, DonghuaMovie } = getAdminModels();
    const body = req.body || {};
    const movie = await findMovieByIdentifier(body.movieId);
    if (!movie) return res.status(404).json({ error: 'Movie playlist not found' });

    const rawParts = Array.isArray(body.parts) ? body.parts : [];
    if (rawParts.length === 0) {
      return res.status(400).json({ error: 'Please provide at least one movie part.' });
    }
    if (rawParts.length > 100) {
      return res.status(400).json({ error: 'Cannot add more than 100 parts in a single batch.' });
    }

    const existingParts = await MoviePart.find({ movieId: movie._id })
      .select('partNumber')
      .lean();
    const existingSet = new Set(existingParts.map((p) => p.partNumber));
    const batchSet = new Set();
    const docsToInsert = [];

    for (let i = 0; i < rawParts.length; i++) {
      const item = rawParts[i] || {};
      const partNumber = Math.floor(Number(item.partNumber));
      if (!Number.isFinite(partNumber) || partNumber < 1) {
        return res.status(400).json({
          error: `Part #${i + 1}: Part number must be at least 1.`,
        });
      }
      const partLabel = `Part ${String(partNumber).padStart(2, '0')}`;

      if (batchSet.has(partNumber)) {
        return res.status(400).json({
          error: `Duplicate ${partLabel} in the submission. Each part must have a unique part number.`,
        });
      }
      if (existingSet.has(partNumber)) {
        return res.status(409).json({
          error: `${partLabel} already exists in this movie playlist.`,
        });
      }
      batchSet.add(partNumber);

      const videoResult = await processVideoInput({
        videoProvider: item.videoProvider,
        videoUrl: item.videoUrl,
      });
      if (!videoResult.ok) {
        return res.status(400).json({ error: `${partLabel}: ${videoResult.error}` });
      }

      const accessType = item.accessType === 'premium' ? 'premium' : 'free';
      const coinPriceCheck = normalizeCoinPriceInput(accessType, item.coinPrice ?? 10);
      if (!coinPriceCheck.ok) {
        return res.status(400).json({ error: `${partLabel}: ${coinPriceCheck.error}` });
      }

      docsToInsert.push({
        movieId: movie._id,
        movieSlug: movie.slug,
        partNumber,
        title: String(item.title || partLabel).trim() || partLabel,
        duration: String(item.duration || '25m').trim() || '25m',
        accessType,
        coinType: item.coinType === 'silver' ? 'silver' : 'gold',
        coinPrice: coinPriceCheck.coinPrice,
        videoProvider: videoResult.videoProvider,
        videoId: videoResult.videoId,
        videoUrl: videoResult.videoUrl,
        embedUrl: videoResult.embedUrl,
      });
    }

    const created = await MoviePart.insertMany(docsToInsert);
    const count = await MoviePart.countDocuments({ movieId: movie._id });
    await DonghuaMovie.updateOne({ _id: movie._id }, { $set: { partCount: count } });
    await invalidateCatalogCache();
    res.status(201).json({
      createdCount: created.length,
      parts: created.map((doc) => ({ ...doc.toObject(), id: String(doc._id) })),
    });
  } catch (err) {
    console.error('Bulk create movie parts error:', err);
    res.status(500).json({ error: 'Failed to save movie parts' });
  }
});

router.put('/movie-parts/:id', requirePermission('movies'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid movie part ID' });
    }
    const { MoviePart } = getAdminModels();
    const part = await MoviePart.findById(req.params.id);
    if (!part) return res.status(404).json({ error: 'Movie part not found' });

    const body = req.body || {};
    if (body.partNumber !== undefined) {
      const nextNum = Math.max(1, Math.floor(Number(body.partNumber) || 1));
      if (nextNum !== part.partNumber) {
        const dup = await MoviePart.exists({
          movieId: part.movieId,
          partNumber: nextNum,
          _id: { $ne: part._id },
        });
        if (dup) {
          return res.status(409).json({
            error: `Part ${String(nextNum).padStart(2, '0')} already exists in this playlist.`,
          });
        }
        part.partNumber = nextNum;
      }
    }
    if (body.title !== undefined) {
      part.title = String(body.title).trim() || `Part ${String(part.partNumber).padStart(2, '0')}`;
    }
    if (body.duration !== undefined) part.duration = String(body.duration).trim();
    if (body.accessType !== undefined || body.coinPrice !== undefined) {
      const nextAccess =
        body.accessType !== undefined
          ? body.accessType === 'premium'
            ? 'premium'
            : 'free'
          : part.accessType;
      const coinPriceCheck = normalizeCoinPriceInput(
        nextAccess,
        body.coinPrice !== undefined ? body.coinPrice : part.coinPrice || 10
      );
      if (!coinPriceCheck.ok) return res.status(400).json({ error: coinPriceCheck.error });
      part.accessType = nextAccess;
      part.coinPrice = coinPriceCheck.coinPrice;
    }
    if (body.coinType !== undefined) {
      part.coinType = body.coinType === 'silver' ? 'silver' : 'gold';
    }
    if (String(body.videoUrl || '').trim()) {
      const videoResult = await processVideoInput({
        videoProvider: body.videoProvider || part.videoProvider,
        videoUrl: body.videoUrl,
      });
      if (!videoResult.ok) return res.status(400).json({ error: videoResult.error });
      part.videoProvider = videoResult.videoProvider;
      part.videoId = videoResult.videoId;
      part.videoUrl = videoResult.videoUrl;
      part.embedUrl = videoResult.embedUrl;
    }

    await part.save();
    await invalidateCatalogCache();
    res.json({ ...part.toObject(), id: String(part._id) });
  } catch {
    res.status(500).json({ error: 'Failed to update movie part' });
  }
});

router.delete('/movie-parts/:id', requirePermission('movies'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid movie part ID' });
    }
    const { MoviePart, DonghuaMovie } = getAdminModels();
    const { WatchHistory } = getUserModels();
    const part = await MoviePart.findByIdAndDelete(req.params.id);
    if (!part) return res.status(404).json({ error: 'Movie part not found' });

    const count = await MoviePart.countDocuments({ movieId: part.movieId });
    await Promise.all([
      DonghuaMovie.updateOne({ _id: part.movieId }, { $set: { partCount: count } }),
      WatchHistory.deleteMany({
        contentId: { $in: [part.movieSlug, String(part.movieId)] },
        episodeNumber: part.partNumber,
      }),
    ]);
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete movie part' });
  }
});

/**
 * =========================
 * EPISODES MANAGEMENT
 * =========================
 */
router.get('/episodes/:donghuaId', async (req, res) => {
  try {
    const donghua = await findDonghuaByIdentifier(req.params.donghuaId);
    if (!donghua) {
      return res.status(404).json({ error: 'Donghua not found' });
    }
    const { Episode } = getAdminModels();
    const list = await Episode.find({ donghuaId: donghua._id }).sort({ episodeNumber: 1 }).lean();
    res.json(
      list.map((ep) => ({
        ...serializeEpisodeMeta(ep),
        videoUrl: ep.videoUrl || '',
        sources: ep.sources || [],
        driveJob: ep.driveJob || 'idle',
        embedUrl: ep.embedUrl || '',
      }))
    );
  } catch {
    res.status(500).json({ error: 'Failed to load episodes' });
  }
});

router.post('/episodes', async (req, res) => {
  try {
    const { donghuaId, episodeNumber, title, thumbnail, duration, accessType, coinPrice } =
      req.body || {};

    if (!donghuaId) {
      return res.status(400).json({ error: 'Donghua selection is required.' });
    }

    const donghua = await findDonghuaByIdentifier(donghuaId);
    if (!donghua) {
      return res.status(404).json({ error: 'Target Donghua not found' });
    }

    const epNum = Number(episodeNumber);
    if (!Number.isFinite(epNum) || epNum < 1) {
      return res.status(400).json({ error: 'Valid episode number is required.' });
    }

    const resolvedAccessType = accessType === 'premium' ? 'premium' : 'free';
    const coinPriceCheck = normalizeCoinPriceInput(resolvedAccessType, coinPrice);
    if (!coinPriceCheck.ok) {
      return res.status(400).json({ error: coinPriceCheck.error });
    }

    const videoResult = await processVideoInput({
      videoProvider: req.body?.videoProvider,
      videoUrl: req.body?.videoUrl,
      sources: req.body?.sources,
    });

    if (!videoResult.ok) {
      return res.status(400).json({ error: videoResult.error });
    }

    const { Donghua, Episode } = getAdminModels();
    const existingEp = await Episode.findOne({ donghuaId: donghua._id, episodeNumber: epNum });
    if (existingEp) {
      return res.status(409).json({
        error: `Episode ${epNum} already exists for "${donghua.title}".`,
      });
    }

    const created = await Episode.create({
      donghuaId: donghua._id,
      donghuaSlug: donghua.slug,
      episodeNumber: epNum,
      title: String(title || `Episode ${epNum}`).trim(),
      thumbnail: sanitizeImageField(thumbnail, ''),
      duration: String(duration || '24:00').trim(),
      accessType: resolvedAccessType,
      coinType: req.body?.coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: coinPriceCheck.coinPrice,
      videoProvider: videoResult.videoProvider,
      videoId: videoResult.videoId,
      videoUrl: videoResult.videoUrl,
      embedUrl: videoResult.embedUrl,
      sources: videoResult.sources,
      driveJob: req.body.queueDrive === true && videoResult.videoProvider === 'direct' &&
        videoResult.videoId ? 'queued' : 'idle',
    });

    const count = await Episode.countDocuments({ donghuaId: donghua._id });
    await Donghua.findByIdAndUpdate(donghua._id, {
      episodeCount: count,
      totalEpisodes: Math.max(donghua.totalEpisodes || 0, count),
    });

    await invalidateCatalogCache();
    res.status(201).json(serializeEpisodeMeta(created));
  } catch (err) {
    console.error('Create episode error:', err);
    res.status(500).json({ error: 'Failed to create episode' });
  }
});

router.put('/episodes/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }

    const { Episode } = getAdminModels();
    const existing = await Episode.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const body = req.body || {};
    const updates = {};

    if (body.episodeNumber !== undefined) updates.episodeNumber = Number(body.episodeNumber);
    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.thumbnail !== undefined) updates.thumbnail = sanitizeImageField(body.thumbnail, '');
    if (body.duration !== undefined) updates.duration = String(body.duration).trim();
    if (body.accessType !== undefined || body.coinPrice !== undefined) {
      const nextAccess =
        body.accessType !== undefined
          ? body.accessType === 'premium'
            ? 'premium'
            : 'free'
          : existing.accessType;
      const coinPriceCheck = normalizeCoinPriceInput(
        nextAccess,
        body.coinPrice !== undefined ? body.coinPrice : existing.coinPrice || 10
      );
      if (!coinPriceCheck.ok) {
        return res.status(400).json({ error: coinPriceCheck.error });
      }
      updates.accessType = nextAccess;
      updates.coinPrice = coinPriceCheck.coinPrice;
    }
    if (body.coinType !== undefined) {
      updates.coinType = body.coinType === 'silver' ? 'silver' : 'gold';
    }

    if (
      String(body.videoUrl || '').trim() ||
      (Array.isArray(body.sources) && body.sources.length > 0)
    ) {
      const videoResult = await processVideoInput({
        videoProvider: body.videoProvider || existing.videoProvider,
        videoUrl: body.videoUrl !== undefined ? body.videoUrl : existing.videoUrl,
        sources: body.sources !== undefined ? body.sources : existing.sources,
      });

      if (!videoResult.ok) {
        return res.status(400).json({ error: videoResult.error });
      }

      updates.videoProvider = videoResult.videoProvider;
      updates.videoId = videoResult.videoId;
      updates.videoUrl = videoResult.videoUrl;
      updates.embedUrl = videoResult.embedUrl;
      updates.sources = videoResult.sources;
      if (videoResult.videoProvider !== 'direct' || !videoResult.videoId) {
        updates.driveJob = 'idle';
      } else if (body.queueDrive === true) {
        updates.driveJob = 'queued';
      } else if (videoResult.videoId !== existing.videoId) {
        updates.driveJob = 'idle';
      }
    }

    if (Array.isArray(body.expectedDriveSources)) {
      const signature = list => JSON.stringify((list || []).map(s => [s?.quality, s?.url]));
      if (signature(existing.sources) !== signature(body.expectedDriveSources))
        return res.status(409).json({error:'Drive versions changed. Refresh and reopen this episode.'});
    }
    const updated = await Episode.findOneAndUpdate(
      { _id: existing._id, driveJob: { $ne: 'running' }, updatedAt: existing.updatedAt },
      updates, { new: true }
    ).lean();
    if (!updated) return res.status(409).json({error:'Episode changed or encoding in progress. Reload and retry.'});
    await invalidateCatalogCache();
    res.json(serializeEpisodeMeta(updated));
  } catch (err) {
    console.error('Update episode error:', err);
    res.status(500).json({ error: 'Failed to update episode' });
  }
});

router.delete('/episodes/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }

    const { Donghua, Episode } = getAdminModels();
    const { Comment, EpisodeUnlock, WatchHistory } = getUserModels();
    const episode = await Episode.findById(req.params.id);
    if (!episode) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    await Episode.deleteOne({ _id: episode._id });
    const count = await Episode.countDocuments({ donghuaId: episode.donghuaId });
    await Promise.all([
      Donghua.findByIdAndUpdate(episode.donghuaId, { episodeCount: count }),
      WatchHistory.deleteMany({
        contentId: { $in: [episode.donghuaSlug, String(episode.donghuaId)] },
        episodeNumber: episode.episodeNumber,
      }),
      Comment.deleteMany({ targetType: 'episode', targetId: String(episode._id) }),
      EpisodeUnlock.deleteMany({ targetType: 'episode', targetId: String(episode._id) }),
    ]);
    await invalidateCatalogCache();

    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete episode' });
  }
});

/**
 * =========================
 * CLOUD IMAGE & MEDIA ASSET MANAGEMENT
 * =========================
 */
router.get('/media', async (req, res) => {
  try {
    const { MediaAsset } = getAdminModels();
    const assets = await MediaAsset.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({
      googleDriveConfigured: isGoogleDriveConfigured(),
      cloudinaryConfigured: isCloudinaryConfigured(),
      cloudStorageConfigured: isCloudStorageConfigured(),
      assets: assets.map((asset) => ({
        id: String(asset._id),
        label: asset.label,
        kind: asset.kind,
        url: asset.url,
        provider: asset.provider,
        publicId: asset.publicId || '',
        driveFileId: asset.driveFileId || '',
        driveFolderId: asset.driveFolderId || '',
        mimeType: asset.mimeType || '',
        sizeBytes: asset.sizeBytes || 0,
        createdAt: asset.createdAt,
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load media library' });
  }
});

function isValidImageMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  // GIF: 47 49 46 38
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return true;
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return true;
  }
  return false;
}

router.post('/media/upload', (req, res) => {
  imageUpload.single('image')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Image upload failed' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided.' });
    }
    if (!isValidImageMagicBytes(req.file.buffer)) {
      return res.status(400).json({ error: 'Invalid or corrupted image file signature.' });
    }

    try {
      const requestedKind = ALLOWED_MEDIA_KINDS.has(req.body?.kind) ? req.body.kind : 'poster';
      if (requestedKind === 'logo' && !hasAdminPermission(req.account, 'settings')) {
        return res.status(403).json({ error: 'Settings permission required.' });
      }
      const uploaded = await uploadImageToCloud(
        req.file.buffer,
        req.file.mimetype,
        req.file.originalname,
        requestedKind
      );

      const { MediaAsset } = getAdminModels();
      const label =
        String(req.body?.label || req.file.originalname || 'Uploaded Image')
          .trim()
          .slice(0, 80) || 'Uploaded Image';

      const asset = await MediaAsset.create({
        label,
        kind: requestedKind,
        url: uploaded.url,
        provider: uploaded.provider,
        publicId: uploaded.publicId || '',
        driveFileId: uploaded.driveFileId || '',
        driveFolderId: uploaded.driveFolderId || '',
        mimeType: uploaded.mimeType || req.file.mimetype || '',
        sizeBytes: uploaded.sizeBytes || req.file.size || 0,
      });
      if (requestedKind === 'logo') invalidateCatalogCache();

      res.status(201).json({
        id: String(asset._id),
        url: asset.url,
        label: asset.label,
        kind: asset.kind,
        provider: asset.provider,
        publicId: asset.publicId,
        driveFileId: asset.driveFileId,
        driveFolderId: asset.driveFolderId,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        createdAt: asset.createdAt,
      });
    } catch (uploadErr) {
      console.error('Cloud image upload error:', uploadErr);
      res.status(uploadErr.statusCode || 500).json({
        error:
          uploadErr.message ||
          'Google Drive upload failed. Check your Google Drive environment variables.',
      });
    }
  });
});

router.post('/media/drive-upload-session', async (req, res) => {
  try {
    if (!isGoogleDriveConfigured()) {
      return res.status(503).json({
        error:
          'Google Drive is not configured. Set GOOGLE_DRIVE_CLIENT_EMAIL + GOOGLE_DRIVE_PRIVATE_KEY (or OAuth credentials) in environment variables.',
      });
    }

    const requestedKind = ALLOWED_MEDIA_KINDS.has(req.body?.kind) ? req.body.kind : 'video';
    const fileName = String(req.body?.fileName || `${requestedKind}-${Date.now()}`).trim();
    const mimeType = String(req.body?.mimeType || 'video/mp4').trim();
    const origin = String(req.headers?.origin || '').trim();

    const session = await createResumableUploadSession({
      fileName,
      mimeType,
      kind: requestedKind,
      origin,
    });

    res.json(session);
  } catch (err) {
    console.error('Google Drive upload session error:', err);
    res.status(500).json({ error: err.message || 'Failed to start Google Drive upload session' });
  }
});

router.post('/media/drive-complete', async (req, res) => {
  try {
    const fileId = String(req.body?.fileId || '').trim();
    if (!fileId) {
      return res.status(400).json({ error: 'Google Drive fileId is required.' });
    }

    const requestedKind = ALLOWED_MEDIA_KINDS.has(req.body?.kind) ? req.body.kind : 'video';
    const meta = await getDriveFileMetadata(fileId);
    const isVideo =
      requestedKind === 'video' ||
      requestedKind === 'movie' ||
      String(meta.mimeType || '').startsWith('video/');

    const url = isVideo ? `/api/media/stream/${meta.fileId}` : `/api/media/file/${meta.fileId}`;
    const label =
      String(req.body?.label || meta.name || 'Google Drive File')
        .trim()
        .slice(0, 80) || 'Google Drive File';

    const { MediaAsset } = getAdminModels();
    const asset = await MediaAsset.findOneAndUpdate(
      { driveFileId: meta.fileId },
      {
        $set: {
          label,
          kind: requestedKind,
          url,
          provider: 'gdrive',
          publicId: meta.fileId,
          driveFileId: meta.fileId,
          driveFolderId: meta.folderId || String(req.body?.folderId || ''),
          mimeType: meta.mimeType || String(req.body?.mimeType || ''),
          sizeBytes: meta.sizeBytes || Number(req.body?.sizeBytes) || 0,
        },
      },
      { upsert: true, new: true }
    );

    if (requestedKind === 'logo') invalidateCatalogCache();

    res.status(201).json({
      id: String(asset._id),
      url: asset.url,
      label: asset.label,
      kind: asset.kind,
      provider: asset.provider,
      driveFileId: asset.driveFileId,
      driveFolderId: asset.driveFolderId,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      createdAt: asset.createdAt,
    });
  } catch (err) {
    console.error('Google Drive upload completion error:', err);
    res.status(500).json({ error: err.message || 'Failed to finalize Google Drive upload' });
  }
});

router.post('/media/upload-video', (req, res) => {
  videoUpload.single('video')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Video upload failed' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No video file provided.' });
    }
    if (!isGoogleDriveConfigured()) {
      return res.status(503).json({
        error: 'Google Drive is not configured in environment variables.',
      });
    }

    try {
      const requestedKind = req.body?.kind === 'movie' ? 'movie' : 'video';
      const uploaded = await uploadBufferToDrive(req.file.buffer, {
        mimeType: req.file.mimetype || 'video/mp4',
        originalName: req.file.originalname,
        kind: requestedKind,
      });

      const { MediaAsset } = getAdminModels();
      const label =
        String(req.body?.label || req.file.originalname || 'Uploaded Video')
          .trim()
          .slice(0, 80) || 'Uploaded Video';

      const url = `/api/media/stream/${uploaded.fileId}`;
      const asset = await MediaAsset.findOneAndUpdate(
        { driveFileId: uploaded.fileId },
        {
          $set: {
            label,
            kind: requestedKind,
            url,
            provider: 'gdrive',
            publicId: uploaded.fileId,
            driveFileId: uploaded.fileId,
            driveFolderId: uploaded.folderId,
            mimeType: uploaded.mimeType,
            sizeBytes: uploaded.sizeBytes,
          },
        },
        { upsert: true, new: true }
      );

      res.status(201).json({
        id: String(asset._id),
        url: asset.url,
        label: asset.label,
        kind: asset.kind,
        provider: asset.provider,
        driveFileId: asset.driveFileId,
        driveFolderId: asset.driveFolderId,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        createdAt: asset.createdAt,
      });
    } catch (uploadErr) {
      console.error('Google Drive video upload error:', uploadErr);
      res.status(500).json({ error: uploadErr.message || 'Google Drive video upload failed' });
    }
  });
});

router.post('/media/external', async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    if (!isValidExternalImageUrl(rawUrl)) {
      return res.status(400).json({
        error: 'Please enter a valid http(s) image URL.',
      });
    }

    const { MediaAsset } = getAdminModels();
    const allowedKinds = new Set(['poster', 'cover', 'banner', 'thumbnail', 'logo', 'other']);
    const kind = allowedKinds.has(req.body?.kind) ? req.body.kind : 'poster';
    const label = String(req.body?.label || 'External Image').trim().slice(0, 80) || 'External Image';

    const asset = await MediaAsset.create({
      label,
      kind,
      url: rawUrl,
      provider: 'external',
      publicId: '',
    });
    if (kind === 'logo') invalidateCatalogCache();

    res.status(201).json({
      id: String(asset._id),
      url: asset.url,
      label: asset.label,
      kind: asset.kind,
      provider: asset.provider,
      createdAt: asset.createdAt,
    });
  } catch (err) {
    console.error('Save external media error:', err);
    res.status(500).json({ error: 'Failed to save external image URL' });
  }
});

router.delete('/media/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid media ID' });
    }
    const { MediaAsset } = getAdminModels();
    const existing = await MediaAsset.findById(req.params.id).lean();
    if (existing?.driveFileId) {
      await deleteDriveFile(existing.driveFileId);
    }
    await MediaAsset.deleteOne({ _id: req.params.id });
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete media asset' });
  }
});

router.put('/users/:id/avatar', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    const avatarUrl = String(req.body?.avatarUrl || '').trim();
    if (avatarUrl && !avatarUrl.startsWith('/api/media/file/') && !isValidExternalImageUrl(avatarUrl)) {
      return res.status(400).json({ error: 'Invalid profile image URL.' });
    }
    const { User } = getUserModels();
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { avatarUrl } },
      { new: true }
    )
      .select('-passwordHash')
      .lean();
    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: sanitizeAccount(updated) });
  } catch {
    res.status(500).json({ error: 'Failed to update user profile image' });
  }
});

/**
 * =========================
 * USER WALLET & ACCOUNT MANAGEMENT
 * =========================
 */
router.get('/users', async (req, res) => {
  try {
    const { User, EpisodeUnlock } = getUserModels();
    const [users, unlockCounts] = await Promise.all([
      User.find().sort({ createdAt: -1 }).select('-passwordHash').lean(),
      EpisodeUnlock.aggregate([{ $group: { _id: '$userId', count: { $sum: 1 } } }]),
    ]);
    const unlockMap = new Map(unlockCounts.map((row) => [String(row._id), row.count]));
    res.json(
      users.map((u) => ({
        ...sanitizeAccount(u),
        unlockedCount: unlockMap.get(String(u._id)) || 0,
      }))
    );
  } catch {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

router.get('/users/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    const { User, EpisodeUnlock, CoinPurchase, CoinTransaction } = getUserModels();
    const userId = req.params.id;
    const [user, unlocks, purchases, transactions] = await Promise.all([
      User.findById(userId).select('-passwordHash').lean(),
      EpisodeUnlock.find({ userId }).sort({ unlockedAt: -1 }).limit(100).lean(),
      CoinPurchase.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
      CoinTransaction.find({ userId }).sort({ createdAt: -1 }).limit(100).lean(),
    ]);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      user: sanitizeAccount(user),
      unlockedCount: unlocks.length,
      unlockedItems: unlocks.map((u) => ({
        id: String(u._id),
        targetType: u.targetType,
        targetId: u.targetId,
        contentSlug: u.contentSlug,
        episodeNumber: u.episodeNumber,
        title: u.title,
        coinType: u.coinType === 'silver' ? 'silver' : 'gold',
        coinsSpent: u.coinsSpent,
        unlockedAt: u.unlockedAt,
      })),
      purchases: purchases.map((p) => ({
        id: String(p._id),
        packageName: p.packageName,
        coins: p.coins,
        amount: p.amount,
        currency: p.currency || 'INR',
        status: p.status,
        createdAt: p.createdAt,
      })),
      transactions: transactions.map((tx) => ({
        id: String(tx._id),
        coinType: tx.coinType === 'silver' ? 'silver' : 'gold',
        type: tx.type,
        coins: tx.coins,
        direction: tx.direction,
        description: tx.description,
        episodeName: tx.episodeName || '',
        performedByName: tx.performedByName || '',
        balanceAfter: tx.balanceAfter,
        createdAt: tx.createdAt,
      })),
    });
  } catch (err) {
    console.error('Admin user detail error:', err);
    res.status(500).json({ error: 'Failed to load user profile details' });
  }
});

router.post('/users/:id/coins', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const operation = req.body?.operation === 'deduct' ? 'deduct' : 'add';
    const coinType = req.body?.coinType === 'silver' ? 'silver' : 'gold';
    const coinLabel = coinType === 'silver' ? 'Silver Coins' : 'Gold Coins';
    const coins = Math.floor(Number(req.body?.coins));
    if (!Number.isFinite(coins) || coins < 1 || coins > 100000) {
      return res.status(400).json({ error: 'Enter a valid coin amount (1 - 100,000).' });
    }

    const adminName = req.account?.displayName || 'Administrator';
    const defaultNote =
      operation === 'deduct'
        ? `Admin Deducted ${coins} ${coinLabel}`
        : `Admin Added ${coins} ${coinLabel}`;
    const note = String(req.body?.note || defaultNote).trim().slice(0, 120) || defaultNote;

    let resultUser = null;
    let tx = null;

    if (operation === 'deduct') {
      const debit = await debitUserCoins({
        userId: req.params.id,
        coinType,
        coins,
        type: 'admin_grant',
        description: note,
        performedByName: adminName,
      });
      if (!debit.ok) {
        return res.status(debit.notFound ? 404 : 400).json({ error: debit.error });
      }
      resultUser = debit.user;
      tx = debit.transaction;
    } else {
      const credit = await creditUserCoins({
        userId: req.params.id,
        coinType,
        coins,
        type: 'admin_grant',
        description: note,
        performedByName: adminName,
        countAsEarnedOrPurchased: false,
      });
      if (!credit) {
        return res.status(404).json({ error: 'User not found' });
      }
      resultUser = credit.user;
      tx = credit.transaction;
    }

    res.json({
      ...sanitizeAccount(resultUser),
      transaction: {
        id: String(tx._id),
        coinType: tx.coinType,
        type: tx.type,
        coins: tx.coins,
        direction: tx.direction,
        description: tx.description,
        performedByName: tx.performedByName || adminName,
        balanceAfter: tx.balanceAfter,
        createdAt: tx.createdAt,
      },
    });
  } catch (err) {
    console.error('Admin coin adjustment error:', err);
    res.status(500).json({ error: 'Failed to update user coin balance' });
  }
});

// Explicit manual entitlement, separate from coin balances and payment records.
router.post('/users/:id/ad-free', requirePermission('payments'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid user ID' });
    // 30 days, as for both combo packages. The transaction makes the user
    // entitlement and the manual subscription history record atomic.
    const result = await getUserDb().transaction(async (session) => activateAdFreeSubscription({
      session,
      userId: req.params.id,
      planId: 'admin_grant',
      planName: 'Admin-granted Ad-Free Access',
      adFreeDays: 30,
      paymentStatus: 'admin_granted',
    }));
    if (!result) return res.status(404).json({ error: 'User not found' });
    res.json({ user: sanitizeAccount(result.user) });
  } catch (err) {
    console.error('Admin ad-free grant failed:', err?.name || 'Error');
    res.status(500).json({ error: 'Failed to grant Ad-Free access.' });
  }
});

router.get('/coins/activity', async (req, res) => {
  try {
    const { User, CoinTransaction } = getUserModels();
    const list = await CoinTransaction.find({ type: { $in: ['admin_grant', 'refund'] } })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const userIds = [...new Set(list.map((t) => String(t.userId)))];
    const users = await User.find({ _id: { $in: userIds } })
      .select('displayName mobileNumber')
      .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    res.json(
      list.map((tx) => {
        const u = userMap.get(String(tx.userId));
        return {
          id: String(tx._id),
          userId: String(tx.userId),
          userName: u?.displayName || 'User',
          userMobile: u?.mobileNumber || '',
          coins: tx.coins,
          direction: tx.direction,
          description: tx.description,
          performedByName: tx.performedByName || 'Administrator',
          balanceAfter: tx.balanceAfter,
          createdAt: tx.createdAt,
        };
      })
    );
  } catch {
    res.status(500).json({ error: 'Failed to load admin coin activity' });
  }
});

router.delete('/users/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    const { User, WatchHistory, EpisodeUnlock, CoinPurchase, CoinTransaction } = getUserModels();
    await Promise.all([
      User.deleteOne({ _id: req.params.id }),
      WatchHistory.deleteMany({ userId: req.params.id }),
      EpisodeUnlock.deleteMany({ userId: req.params.id }),
      CoinPurchase.deleteMany({ userId: req.params.id }),
      CoinTransaction.deleteMany({ userId: req.params.id }),
    ]);
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

/**
 * =========================
 * COIN PACKAGES MANAGEMENT
 * =========================
 */
router.get('/coins/stats', async (req, res) => {
  try {
    const { AdRewardSession, CoinTransaction, CoinPurchase, User } = getUserModels();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [
      totalAdSessions,
      verifiedAdCount,
      pendingAdCount,
      totalAdClaims,
      todayAdClaims,
      rejectedAdCount,
      silverAgg,
      dupAgg,
      recentAdSessions,
      recentSilverTx,
      recentGoldTx,
      failedPayments,
    ] = await Promise.all([
      AdRewardSession.countDocuments(),
      AdRewardSession.countDocuments({ status: 'verified' }),
      AdRewardSession.countDocuments({ status: 'started' }),
      AdRewardSession.countDocuments({ status: 'claimed' }),
      AdRewardSession.countDocuments({ status: 'claimed', claimedAt: { $gte: startOfDay } }),
      AdRewardSession.countDocuments({
        $or: [{ status: 'rejected' }, { status: 'expired' }, { rejectionReason: { $ne: '' } }],
      }),
      AdRewardSession.aggregate([
        { $match: { status: 'claimed' } },
        { $group: { _id: null, total: { $sum: '$rewardCoins' } } },
      ]),
      AdRewardSession.aggregate([
        { $group: { _id: null, total: { $sum: '$duplicateAttempts' } } },
      ]),
      AdRewardSession.find()
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
      CoinTransaction.find({ coinType: 'silver' }).sort({ createdAt: -1 }).limit(30).lean(),
      CoinTransaction.find({ coinType: { $ne: 'silver' } }).sort({ createdAt: -1 }).limit(30).lean(),
      CoinPurchase.find({ status: { $in: ['failed', 'expired'] } })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
    ]);

    const totalSilverDistributed = silverAgg?.[0]?.total || 0;
    const duplicateAttemptsTotal = dupAgg?.[0]?.total || 0;

    const userIds = [
      ...new Set([
        ...recentAdSessions.map((s) => String(s.userId)),
        ...recentSilverTx.map((t) => String(t.userId)),
        ...recentGoldTx.map((t) => String(t.userId)),
        ...failedPayments.map((p) => String(p.userId)),
      ]),
    ];
    const users = await User.find({ _id: { $in: userIds } })
      .select('displayName mobileNumber')
      .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    const mapTx = (tx) => {
      const u = userMap.get(String(tx.userId));
      return {
        id: String(tx._id),
        userName: u?.displayName || 'User',
        userMobile: u?.mobileNumber || '',
        coinType: tx.coinType === 'silver' ? 'silver' : 'gold',
        type: tx.type,
        coins: tx.coins,
        direction: tx.direction,
        description: tx.description,
        balanceAfter: tx.balanceAfter,
        createdAt: tx.createdAt,
      };
    };

    res.json({
      adStats: {
        totalAdSessions,
        verifiedAdCount,
        pendingAdCount,
        totalAdClaims,
        todayAdClaims,
        rejectedAdCount,
        totalSilverDistributed,
        duplicateAttemptsTotal,
        recentSessions: recentAdSessions.map((s) => {
          const u = userMap.get(String(s.userId));
          return {
            id: String(s._id),
            sessionId: s.sessionId,
            userName: u?.displayName || 'User',
            userMobile: u?.mobileNumber || '',
            rewardCoins: s.rewardCoins,
            verificationMethod: s.verificationMethod || 'pending',
            duplicateAttempts: s.duplicateAttempts || 0,
            status: s.status,
            rejectionReason: s.rejectionReason || '',
            createdAt: s.claimedAt || s.createdAt,
          };
        }),
      },
      silverTransactions: recentSilverTx.map(mapTx),
      goldTransactions: recentGoldTx.map(mapTx),
      failedPayments: failedPayments.map((p) => {
        const u = userMap.get(String(p.userId));
        return {
          id: String(p._id),
          orderId: p.orderId,
          userName: u?.displayName || 'User',
          amount: p.amount,
          currency: p.currency || 'INR',
          status: p.status,
          failureReason: p.failureReason || '',
          createdAt: p.createdAt,
        };
      }),
    });
  } catch (err) {
    console.error('Admin coin stats error:', err);
    res.status(500).json({ error: 'Failed to load coin & ad statistics' });
  }
});

router.post('/coins/packages', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const coins = Math.floor(Number(req.body?.coins));
    const priceInr = Math.floor(Number(req.body?.priceInr));
    if (!name || !Number.isFinite(coins) || coins < 1 || !Number.isFinite(priceInr) || priceInr < 1) {
      return res.status(400).json({ error: 'Package name, coins (>=1), and priceInr (>=1) are required.' });
    }
    const { CoinPackage } = getAdminModels();
    const pkg = await CoinPackage.create({
      name,
      coins,
      priceInr,
      badge: String(req.body?.badge || '').trim(),
      active: req.body?.active !== undefined ? Boolean(req.body.active) : true,
      sortOrder: Number(req.body?.sortOrder) || 0,
    });
    await invalidateCatalogCache();
    res.status(201).json({
      id: String(pkg._id),
      name: pkg.name,
      coins: pkg.coins,
      priceInr: pkg.priceInr,
      currency: pkg.currency || 'INR',
      badge: pkg.badge || '',
      active: Boolean(pkg.active),
      sortOrder: pkg.sortOrder || 0,
    });
  } catch {
    res.status(500).json({ error: 'Failed to create Gold Coin package' });
  }
});

router.get('/coins/packages', async (req, res) => {
  try {
    const { CoinPackage } = getAdminModels();
    const list = await CoinPackage.find().sort({ sortOrder: 1, coins: 1 }).lean();
    res.json(
      list.map((pkg) => ({
        id: String(pkg._id),
        name: pkg.name,
        coins: pkg.coins,
        priceInr: pkg.priceInr,
        currency: pkg.currency || 'INR',
        badge: pkg.badge || '',
        active: Boolean(pkg.active),
        sortOrder: pkg.sortOrder || 0,
      }))
    );
  } catch {
    res.status(500).json({ error: 'Failed to load coin packages' });
  }
});

router.put('/coins/packages/:id', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid package ID' });
    }
    const { CoinPackage } = getAdminModels();
    const updates = {};
    if (req.body?.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body?.coins !== undefined) {
      const c = Math.floor(Number(req.body.coins));
      if (!Number.isFinite(c) || c < 1) {
        return res.status(400).json({ error: 'Coins must be >= 1' });
      }
      updates.coins = c;
    }
    if (req.body?.priceInr !== undefined) {
      const p = Math.floor(Number(req.body.priceInr));
      if (!Number.isFinite(p) || p < 1) {
        return res.status(400).json({ error: 'Price must be >= 1' });
      }
      updates.priceInr = p;
    }
    if (req.body?.badge !== undefined) updates.badge = String(req.body.badge).trim();
    if (req.body?.active !== undefined) updates.active = Boolean(req.body.active);

    const updated = await CoinPackage.findByIdAndUpdate(req.params.id, updates, { new: true }).lean();
    if (!updated) return res.status(404).json({ error: 'Package not found' });
    await invalidateCatalogCache();
    res.json({
      id: String(updated._id),
      name: updated.name,
      coins: updated.coins,
      priceInr: updated.priceInr,
      currency: updated.currency || 'INR',
      badge: updated.badge || '',
      active: Boolean(updated.active),
      sortOrder: updated.sortOrder || 0,
    });
  } catch {
    res.status(500).json({ error: 'Failed to update coin package' });
  }
});

/**
 * =========================
 * PAYMENT MANAGEMENT & MERCHANT UPI CONFIG
 * =========================
 */
router.get('/payments', async (req, res) => {
  try {
    const statusFilter = String(req.query.status || '').trim();
    const { User, CoinPurchase } = getUserModels();
    // A payment-only staff account must not gain access to user wallets.
    const canOpenCustomerWallet = hasAdminPermission(req.account, 'users') &&
      hasAdminPermission(req.account, 'coins');

    const query = {};
    if (['pending', 'processing', 'completed', 'failed', 'cancelled', 'expired'].includes(statusFilter)) {
      query.status = statusFilter;
    }

    if (statusFilter === 'refunds') query['refunds.0'] = { $exists: true };

    const [orders, allSummary] = await Promise.all([
      CoinPurchase.find(query).sort({ createdAt: -1 }).limit(100).lean(),
      CoinPurchase.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
            coins: { $sum: '$coins' },
          },
        },
      ]),
    ]);

    const userIds = [...new Set(orders.map((o) => String(o.userId)))];
    const users = await User.find({ _id: { $in: userIds } })
      .select('displayName mobileNumber email')
      .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    const summary = {
      totalOrders: 0,
      completedCount: 0,
      pendingCount: 0,
      failedCount: 0,
      totalRevenueInr: 0,
      totalCoinsCredited: 0,
    };
    for (const row of allSummary) {
      summary.totalOrders += row.count;
      if (row._id === 'completed') {
        summary.completedCount += row.count;
        summary.totalRevenueInr += row.amount;
        summary.totalCoinsCredited += row.coins;
      } else if (row._id === 'pending' || row._id === 'processing') {
        summary.pendingCount += row.count;
      } else if (['failed', 'cancelled', 'expired'].includes(row._id)) {
        summary.failedCount += row.count;
      }
    }

    res.json({
      summary,
      payments: orders.map((o) => {
        const u = userMap.get(String(o.userId));
        return {
          id: String(o._id),
          orderId: o.orderId || String(o._id),
          transactionRef: o.transactionRef || '',
          userId: canOpenCustomerWallet && u ? String(o.userId) : '',
          customerName: u?.displayName || 'User',
          customerMobile: u?.mobileNumber || '',
          customerEmail: u?.email || '',
          packageName: o.packageName,
          coins: o.coins,
          goldCoins: Number(o.goldCoins ?? o.coins) || 0,
          silverCoins: Number(o.silverCoins) || 0,
          adFree: Boolean(o.adFree),
          adFreeDays: Number(o.adFreeDays) || 0,
          amount: o.amount,
          currency: o.currency || 'INR',
          paymentCountry: o.paymentCountry || 'IN',
          paymentMethod: o.paymentMethod || 'cashfree_checkout',
          status: o.status,
          gatewayProvider: o.gatewayProvider || 'cashfree',
          gatewayOrderId: o.gatewayOrderId || '',
          gatewayPaymentId: o.gatewayPaymentId || '',
          refunds: o.refunds || [],
          completedAt: o.completedAt || null,
          createdAt: o.createdAt,
        };
      }),
    });
  } catch (err) {
    console.error('Admin payments list error:', err);
    res.status(500).json({ error: 'Failed to load payment transactions' });
  }
});

/**
 * =========================
 * MONETIZATION: COIN & SUBSCRIPTION PLANS
 * =========================
 */
router.get('/plans', requirePermission('payments'), async (req, res) => {
  try {
    const { CoinPackage } = getAdminModels();
    const list = await CoinPackage.find({}).sort({ sortOrder: 1, priceInr: 1 }).lean();
    res.json(
      list.map((p) => {
        const baseGold = Number(p.baseCoins) || 0;
        const bonusGold = Number(p.bonusCoins) || 0;
        const totalGold = Number(p.coins) || baseGold + bonusGold;
        const baseSilver = Number(p.baseSilverCoins) || 0;
        const bonusSilver = Number(p.bonusSilverCoins) || 0;
        const totalSilver = Number(p.silverCoins) || Math.round((baseSilver + bonusSilver) * 100) / 100;
        return {
          id: String(p._id),
          planKey: p.planKey || '',
          name: p.name,
          description: p.description || '',
          priceInr: p.priceInr,
          baseGoldCoins: baseGold,
          bonusGoldCoins: bonusGold,
          goldCoins: totalGold,
          baseSilverCoins: baseSilver,
          bonusSilverCoins: bonusSilver,
          silverCoins: totalSilver,
          adFree: Boolean(p.adFree),
          adFreeDays: p.adFree ? Math.max(1, Math.floor(Number(p.adFreeDays) || 30)) : 0,
          badge: p.badge || '',
          sortOrder: p.sortOrder || 0,
          active: p.active !== false,
        };
      })
    );
  } catch (err) {
    console.error('Get plans error:', err);
    res.status(500).json({ error: 'Failed to load subscription plans' });
  }
});

router.post('/plans', requirePermission('payments'), async (req, res) => {
  try {
    const { CoinPackage } = getAdminModels();
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const priceInr = Number(body.priceInr);
    if (!name || !Number.isFinite(priceInr) || priceInr < 1) {
      return res.status(400).json({ error: 'Plan name and valid price (₹1+) are required.' });
    }
    const baseGold = Math.max(0, Math.floor(Number(body.baseGoldCoins ?? body.baseCoins) || 0));
    const bonusGold = Math.max(0, Math.floor(Number(body.bonusGoldCoins ?? body.bonusCoins) || 0));
    const totalGold = baseGold + bonusGold;
    const baseSilver = Math.round(Math.max(0, Number(body.baseSilverCoins) || 0) * 100) / 100;
    const bonusSilver = Math.round(Math.max(0, Number(body.bonusSilverCoins) || 0) * 100) / 100;
    const totalSilver = Math.round((baseSilver + bonusSilver) * 100) / 100;
    const adFree = Boolean(body.adFree);
    const adFreeDays = adFree ? Math.max(1, Math.floor(Number(body.adFreeDays) || 30)) : 0;

    const created = await CoinPackage.create({
      planKey: String(body.planKey || name.toLowerCase().replace(/[^a-z0-9]+/g, '_')).slice(0, 50),
      name,
      description: String(body.description || '').trim(),
      priceInr,
      baseCoins: baseGold,
      bonusCoins: bonusGold,
      coins: totalGold,
      baseSilverCoins: baseSilver,
      bonusSilverCoins: bonusSilver,
      silverCoins: totalSilver,
      adFree,
      adFreeDays,
      badge: String(body.badge || '').trim(),
      sortOrder: Math.floor(Number(body.sortOrder) || 0),
      active: body.active !== false,
    });
    await invalidateCatalogCache();
    res.status(201).json({ id: String(created._id), ...created.toObject() });
  } catch (err) {
    console.error('Create plan error:', err);
    res.status(500).json({ error: 'Failed to create plan' });
  }
});

router.put('/plans/:id', requirePermission('payments'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid plan ID' });
    const { CoinPackage } = getAdminModels();
    const existing = await CoinPackage.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Plan not found' });

    const body = req.body || {};
    if (body.name !== undefined) existing.name = String(body.name).trim() || existing.name;
    if (body.description !== undefined) existing.description = String(body.description).trim();
    if (body.priceInr !== undefined) {
      const p = Number(body.priceInr);
      if (!Number.isFinite(p) || p < 1) return res.status(400).json({ error: 'Invalid price' });
      existing.priceInr = p;
    }
    if (body.baseGoldCoins !== undefined || body.bonusGoldCoins !== undefined) {
      const baseG = Math.max(0, Math.floor(Number(body.baseGoldCoins ?? existing.baseCoins) || 0));
      const bonusG = Math.max(0, Math.floor(Number(body.bonusGoldCoins ?? existing.bonusCoins) || 0));
      existing.baseCoins = baseG;
      existing.bonusCoins = bonusG;
      existing.coins = baseG + bonusG;
    }
    if (body.baseSilverCoins !== undefined || body.bonusSilverCoins !== undefined) {
      const baseS = Math.round(Math.max(0, Number(body.baseSilverCoins ?? existing.baseSilverCoins) || 0) * 100) / 100;
      const bonusS = Math.round(Math.max(0, Number(body.bonusSilverCoins ?? existing.bonusSilverCoins) || 0) * 100) / 100;
      existing.baseSilverCoins = baseS;
      existing.bonusSilverCoins = bonusS;
      existing.silverCoins = Math.round((baseS + bonusS) * 100) / 100;
    }
    if (body.adFree !== undefined) existing.adFree = Boolean(body.adFree);
    if (body.adFreeDays !== undefined) {
      existing.adFreeDays = existing.adFree ? Math.max(1, Math.floor(Number(body.adFreeDays) || 30)) : 0;
    }
    if (body.badge !== undefined) existing.badge = String(body.badge).trim();
    if (body.sortOrder !== undefined) existing.sortOrder = Math.floor(Number(body.sortOrder) || 0);
    if (body.active !== undefined) existing.active = Boolean(body.active);

    await existing.save();
    await invalidateCatalogCache();
    res.json({ id: String(existing._id), ...existing.toObject() });
  } catch (err) {
    console.error('Update plan error:', err);
    res.status(500).json({ error: 'Failed to update plan' });
  }
});

router.delete('/plans/:id', requirePermission('payments'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid plan ID' });
    const { CoinPackage } = getAdminModels();
    const deleted = await CoinPackage.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Plan not found' });
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete plan' });
  }
});

/**
 * =========================
 * MONETIZATION: DYNAMIC SILVER COIN REWARD PROVIDERS
 * =========================
 */
const { validAdUrl, providerEnvName, resolveProviderKey, resolveLaunchMode, parseLegacyReturnUrl, ensureRewardDestination, defaultRewardCooldownMinutes, validRewardCooldownMinutes, resolveRewardCooldownMinutes } = require('../utils/rewardAds');

function invalidRewardUrls(body) {
  for (const [field, label] of [['shortUrl', 'Advertisement redirect URL'], ['apiEndpoint', 'API endpoint']]) {
    if (body[field] !== undefined && String(body[field]).trim() && !validAdUrl(body[field])) {
      return label + ' must be a valid HTTP or HTTPS URL without credentials.';
    }
  }
  if (body.launchMode !== undefined && !['direct', 'api'].includes(body.launchMode)) return 'Invalid redirect mode.';
  if (body.legacyReturnUrl !== undefined && String(body.legacyReturnUrl).trim() && !parseLegacyReturnUrl(body.legacyReturnUrl)) {
    return 'Enter the actual Donghua Tamil /watch-ad-complete/ destination URL, not the shortened advertisement URL.';
  }
  return '';
}

router.get('/reward-providers', requirePermission('payments'), async (req, res) => {
  try {
    const { RewardProvider } = getAdminModels();
    res.set('Cache-Control', 'private, no-store');
    const list = await RewardProvider.find({}).sort({ displayOrder: 1, createdAt: 1, _id: 1 }).lean();
    res.json(
      list.map((p, idx) => {
        const envVarName = providerEnvName(p.name);
        const apiKey = resolveProviderKey(p, idx + 1);
        const launchMode = resolveLaunchMode(p, idx + 1, apiKey);
        return {
          id: String(p._id),
          name: p.name,
          slug: p.slug,
          shortUrl: p.shortUrl || '',
          envVarName,
          slot: idx + 1,
          launchMode,
          apiEndpoint: p.apiEndpoint || '',
          legacyReturnUrl: p.legacyReturnKey ? `https://www.donghuatamil.site/watch-ad-complete/${p.legacyReturnKey}` : '',
          apiKeyConfigured: Boolean(apiKey),
          silverReward: Math.round((Number(p.silverReward) || 0) * 100) / 100,
          cooldownMinutes: resolveRewardCooldownMinutes(p, idx + 1),
          defaultCooldownMinutes: defaultRewardCooldownMinutes(idx + 1),
          active: Boolean(p.active),
          totalSuccessClaims: p.totalSuccessClaims || 0,
          totalFailedClaims: p.totalFailedClaims || 0,
        };
      })
    );
  } catch {
    res.status(500).json({ error: 'Failed to load reward providers' });
  }
});

router.post('/reward-providers', requirePermission('payments'), async (req, res) => {
  try {
    const { RewardProvider } = getAdminModels();
    const body = req.body || {};
    const invalid = invalidRewardUrls(body);
    if (invalid) return res.status(400).json({ error: invalid });
    if (body.cooldownMinutes !== undefined && !validRewardCooldownMinutes(body.cooldownMinutes)) {
      return res.status(400).json({ error: 'Reset duration must be a whole number of minutes between 0 and 10080.' });
    }
    const name = String(body.name || '').trim();
    const silverReward = Math.round(Number(body.silverReward) * 100) / 100;
    if (!name || !Number.isFinite(silverReward) || silverReward < 0.01) {
      return res.status(400).json({ error: 'Provider name and valid Silver Coin reward (>= 0.01) are required.' });
    }
    const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'provider';
    const slug = `${baseSlug}-${crypto.randomBytes(8).toString('hex')}`;
    const last = await RewardProvider.findOne({}).sort({ displayOrder: -1 }).lean();
    const created = await RewardProvider.create({
      name,
      slug,
      shortUrl: String(body.shortUrl || '').trim(),
      launchMode: body.launchMode || 'direct',
      apiEndpoint: String(body.apiEndpoint || '').trim(),
      apiKey: String(body.apiKey || '').trim(),
      secretKey: String(body.secretKey || '').trim(),
      callbackUrl: String(body.callbackUrl || '').trim(),
      legacyReturnKey: parseLegacyReturnUrl(body.legacyReturnUrl),
      silverReward,
      verificationMethod: ['redirect_return', 'api_callback', 'postback'].includes(body.verificationMethod)
        ? body.verificationMethod
        : 'redirect_return',
      verificationDurationSec: Math.min(180, Math.max(5, Math.floor(Number(body.verificationDurationSec) || 15))),
      cooldownMinutes: body.cooldownMinutes !== undefined ? Number(body.cooldownMinutes) : defaultRewardCooldownMinutes((Number(last?.displayOrder) || 0) + 1),
      cooldownScheduleVersion: body.cooldownMinutes !== undefined ? 1 : 0,
      dailyClaimLimit: Math.min(100, Math.max(1, Math.floor(Number(body.dailyClaimLimit ?? 1)))),
      displayOrder: body.displayOrder !== undefined ? Math.floor(Number(body.displayOrder) || 0) : (Number(last?.displayOrder) || 0) + 1,
      active: Boolean(body.active),
    });
    await invalidateCatalogCache();
    res.status(201).json({ id: String(created._id), name: created.name, slug: created.slug });
  } catch (err) {
    console.error('Create reward provider error:', err);
    res.status(500).json({ error: 'Failed to create reward provider' });
  }
});

router.put('/reward-providers/:id', requirePermission('payments'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid provider ID' });
    const { RewardProvider } = getAdminModels();
    const doc = await RewardProvider.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Reward provider not found' });

    const body = req.body || {};
    const invalid = invalidRewardUrls(body);
    if (invalid) return res.status(400).json({ error: invalid });
    if (body.cooldownMinutes !== undefined && !validRewardCooldownMinutes(body.cooldownMinutes)) {
      return res.status(400).json({ error: 'Reset duration must be a whole number of minutes between 0 and 10080.' });
    }
    if (body.name !== undefined) doc.name = String(body.name).trim() || doc.name;
    if (body.launchMode !== undefined) doc.launchMode = body.launchMode;
    if (body.shortUrl !== undefined) {
      const nextShortUrl = String(body.shortUrl).trim();
      // A different short link must not inherit a legacy callback configured
      // for the previous link unless the admin explicitly supplies it again.
      if (nextShortUrl !== String(doc.shortUrl || '') && body.legacyReturnUrl === undefined) doc.legacyReturnKey = '';
      doc.shortUrl = nextShortUrl;
    }
    if (body.legacyReturnUrl !== undefined) doc.legacyReturnKey = parseLegacyReturnUrl(body.legacyReturnUrl);
    if (body.apiEndpoint !== undefined) doc.apiEndpoint = String(body.apiEndpoint).trim();
    if (body.apiKey !== undefined && String(body.apiKey).trim()) {
      doc.apiKey = String(body.apiKey).trim();
    }
    if (body.secretKey !== undefined && String(body.secretKey).trim()) {
      doc.secretKey = String(body.secretKey).trim();
    }
    if (body.callbackUrl !== undefined) {
      doc.callbackUrl = String(body.callbackUrl).trim();
    }
    if (body.silverReward !== undefined) {
      const val = Math.round(Number(body.silverReward) * 100) / 100;
      if (!Number.isFinite(val) || val < 0.01) {
        return res.status(400).json({ error: 'Silver Coin reward must be at least 0.01' });
      }
      doc.silverReward = val;
    }
    if (body.verificationMethod !== undefined && ['redirect_return', 'api_callback', 'postback'].includes(body.verificationMethod)) {
      doc.verificationMethod = body.verificationMethod;
    }
    if (body.verificationDurationSec !== undefined) {
      doc.verificationDurationSec = Math.min(180, Math.max(5, Math.floor(Number(body.verificationDurationSec) || 15)));
    }
    if (body.cooldownMinutes !== undefined) {
      doc.cooldownMinutes = Number(body.cooldownMinutes);
      doc.cooldownScheduleVersion = 1;
    }
    if (body.dailyClaimLimit !== undefined) {
      doc.dailyClaimLimit = Math.min(100, Math.max(1, Math.floor(Number(body.dailyClaimLimit) || 1)));
    }
    if (body.displayOrder !== undefined) doc.displayOrder = Math.floor(Number(body.displayOrder) || 0);
    if (body.active !== undefined) doc.active = Boolean(body.active);

    await doc.save();
    await invalidateCatalogCache();
    res.json({ id: String(doc._id), updated: true });
  } catch (err) {
    console.error('Update reward provider error:', err);
    res.status(500).json({ error: 'Failed to update reward provider' });
  }
});

router.delete('/reward-providers/:id', requirePermission('payments'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid provider ID' });
    const { RewardProvider } = getAdminModels();
    const deleted = await RewardProvider.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Reward provider not found' });
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete reward provider' });
  }
});

router.post('/reward-providers/:id/test', requirePermission('payments'), async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid provider ID' });
    const { RewardProvider } = getAdminModels();
    const doc = await RewardProvider.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ error: 'Reward provider not found' });
    const hasShortUrl = validAdUrl(doc.shortUrl);
    const hasApi = Boolean(doc.apiEndpoint && doc.apiKey);
    res.json({
      ok: hasShortUrl || hasApi,
      hasShortUrl,
      hasApi,
      silverReward: doc.silverReward,
      message:
        hasShortUrl || hasApi
          ? `Configuration looks valid for ${doc.name} (${doc.silverReward} Silver Coins).`
          : `Missing valid Shortener URL or API Endpoint/Key for ${doc.name}.`,
    });
  } catch {
    res.status(500).json({ error: 'Failed to test provider configuration' });
  }
});

router.get('/payment-config', async (req, res) => {
  try {
    const { PaymentConfig } = getAdminModels();
    const doc = await ensureRewardDestination(PaymentConfig, await PaymentConfig.findOne({ key: 'default' }).lean());
    const watchAdDestinationKey = String(doc.watchAdDestinationKey).trim();
    res.json({
      gateway: 'razorpay',
      cashfreeMode: doc?.cashfreeMode === 'sandbox' ? 'sandbox' : 'production',
      indiaEnabled: doc?.indiaEnabled !== undefined ? Boolean(doc.indiaEnabled) : true,
      sriLankaEnabled: doc?.sriLankaEnabled !== undefined ? Boolean(doc.sriLankaEnabled) : true,
      sriLankaCurrency: doc?.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD',
      lkrExchangeRate: Number(doc?.lkrExchangeRate) || 3.55,
      usdExchangeRate: Number(doc?.usdExchangeRate) || 84,
      orderExpiryMinutes: Number(doc?.orderExpiryMinutes) || 15,
      adsEnabled: doc?.adsEnabled !== undefined ? Boolean(doc.adsEnabled) : true,
      watchAdShortUrl: String(doc?.watchAdShortUrl || '').trim(),
      watchAdShortUrl1: String(doc?.watchAdShortUrl1 ?? doc?.watchAdShortUrl ?? '').trim(),
      watchAdShortUrl2: String(doc?.watchAdShortUrl2 || '').trim(),
      watchAdShortUrl3: String(doc?.watchAdShortUrl3 || '').trim(),
      watchAdEnabled1: doc?.watchAdEnabled1 !== undefined ? Boolean(doc.watchAdEnabled1) : true,
      watchAdEnabled2: doc?.watchAdEnabled2 !== undefined ? Boolean(doc.watchAdEnabled2) : true,
      watchAdEnabled3: doc?.watchAdEnabled3 !== undefined ? Boolean(doc.watchAdEnabled3) : true,
      watchAdApiEndpoint1: String(doc?.watchAdApiEndpoint1 || '').trim(),
      watchAdApiEndpoint2: String(doc?.watchAdApiEndpoint2 || '').trim(),
      adApiStatus: {
        slot1Configured: Boolean(doc?.watchAdApiKey1 || process.env.AD_SLOT_1_API_KEY),
        slot2Configured: Boolean(doc?.watchAdApiKey2 || process.env.AD_SLOT_2_API_KEY),
        slot3Configured: Boolean(doc?.watchAdApiKey3 || process.env.AD_SLOT_3_API_KEY),
        slot4Configured: Boolean(doc?.watchAdApiKey4 || process.env.AD_SLOT_4_API_KEY),
        slot5Configured: Boolean(doc?.watchAdApiKey5 || process.env.AD_SLOT_5_API_KEY),
        slot6Configured: Boolean(doc?.watchAdApiKey6 || process.env.AD_SLOT_6_API_KEY),
      },
      watchAdDestinationKey,
      silverRewardPerAd: Number(doc?.silverRewardPerAd) || 5,
      adReward1: Number(doc?.adReward1 ?? 0),
      adReward2: Number(doc?.adReward2 ?? 0),
      adReward3: Number(doc?.adReward3 ?? 0),
      adMinWatchSeconds: Number(doc?.adMinWatchSeconds) || 15,
      adCooldownSeconds: Number(doc?.adCooldownSeconds ?? 0),
      adCycleCooldownHours: Number(doc?.adCycleCooldownHours ?? 12),
      adCooldownMinutes1: Number(
        doc?.adCooldownMinutes1 ?? Math.round(Number(doc?.adCycleCooldownHours ?? 12) * 60)
      ),
      adCooldownMinutes2: Number(
        doc?.adCooldownMinutes2 ?? Math.round(Number(doc?.adCycleCooldownHours ?? 12) * 60)
      ),
      adCooldownMinutes3: Number(
        doc?.adCooldownMinutes3 ?? Math.round(Number(doc?.adCycleCooldownHours ?? 12) * 60)
      ),
      adDailyLimit: Number(doc?.adDailyLimit) || 6,
      bannersDisabled: doc?.bannersDisabled !== undefined ? Boolean(doc.bannersDisabled) : true,
      socialBarEnabled: doc?.socialBarEnabled !== undefined ? Boolean(doc.socialBarEnabled) : false,
      popunderEnabled: doc?.popunderEnabled !== undefined ? Boolean(doc.popunderEnabled) : true,
      popunderIntervalHours: Number(doc?.popunderIntervalHours) || 24,
      nativeBannerBelowPlayer:
        doc?.nativeBannerBelowPlayer !== undefined ? Boolean(doc.nativeBannerBelowPlayer) : true,
      envSecrets: { ...getCashfreeEnvStatus(), ...getRazorpayEnvStatus() },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load Cashfree configuration' });
  }
});

router.put('/payment-config', async (req, res) => {
  try {
    const cashfreeMode = req.body?.cashfreeMode === 'sandbox' ? 'sandbox' : 'production';
    const indiaEnabled = req.body?.indiaEnabled !== undefined ? Boolean(req.body.indiaEnabled) : true;
    const sriLankaEnabled =
      req.body?.sriLankaEnabled !== undefined ? Boolean(req.body.sriLankaEnabled) : true;
    const sriLankaCurrency = req.body?.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD';
    const lkrExchangeRate = Math.min(100, Math.max(0.1, Number(req.body?.lkrExchangeRate) || 3.55));
    const usdExchangeRate = Math.min(1000, Math.max(1, Number(req.body?.usdExchangeRate) || 84));
    const orderExpiryMinutes = Math.min(
      60,
      Math.max(3, Math.floor(Number(req.body?.orderExpiryMinutes) || 15))
    );

    const adsEnabled = req.body?.adsEnabled !== undefined ? Boolean(req.body.adsEnabled) : true;
    const watchAdShortUrl1 = String(req.body?.watchAdShortUrl1 ?? req.body?.watchAdShortUrl ?? '').trim().slice(0, 500);
    const watchAdShortUrl2 = String(req.body?.watchAdShortUrl2 || '').trim().slice(0, 500);
    const watchAdShortUrl3 = String(req.body?.watchAdShortUrl3 || '').trim().slice(0, 500);
    const watchAdEnabled1 = req.body?.watchAdEnabled1 !== undefined ? Boolean(req.body.watchAdEnabled1) : true;
    const watchAdEnabled2 = req.body?.watchAdEnabled2 !== undefined ? Boolean(req.body.watchAdEnabled2) : true;
    const watchAdEnabled3 = req.body?.watchAdEnabled3 !== undefined ? Boolean(req.body.watchAdEnabled3) : true;
    const watchAdShortUrl = watchAdShortUrl1 || String(req.body?.watchAdShortUrl || '').trim().slice(0, 500);
    for (const [label, url] of [
      ['Ad 1 Short URL', watchAdShortUrl1],
      ['Ad 2 Short URL', watchAdShortUrl2],
      ['Ad 3 Short URL', watchAdShortUrl3],
    ]) {
      if (url && !/^https?:\/\//i.test(url)) {
        return res.status(400).json({ error: `${label} must start with http:// or https://` });
      }
    }
    const regenerateWatchAdKey = req.body?.regenerateWatchAdKey === true;
    const silverRewardPerAd = Math.min(
      1000,
      Math.max(1, Math.floor(Number(req.body?.silverRewardPerAd) || 5))
    );
    const adReward1 = Math.min(1000, Math.max(0, Math.floor(Number(req.body?.adReward1 ?? 0))));
    const adReward2 = Math.min(1000, Math.max(0, Math.floor(Number(req.body?.adReward2 ?? 0))));
    const adReward3 = Math.min(1000, Math.max(0, Math.floor(Number(req.body?.adReward3 ?? 0))));
    const adMinWatchSeconds = Math.min(
      180,
      Math.max(5, Math.floor(Number(req.body?.adMinWatchSeconds) || 15))
    );
    const adCooldownSeconds = Math.min(
      3600,
      Math.max(0, Math.floor(Number(req.body?.adCooldownSeconds ?? 0)))
    );
    const adCycleCooldownHours = Math.min(
      72,
      Math.max(0, Number(req.body?.adCycleCooldownHours ?? 12))
    );
    const defaultCooldownMinutes = Math.round(adCycleCooldownHours * 60);
    const adCooldownMinutes1 = Math.min(
      10080,
      Math.max(0, Math.floor(Number(req.body?.adCooldownMinutes1 ?? defaultCooldownMinutes)))
    );
    const adCooldownMinutes2 = Math.min(
      10080,
      Math.max(0, Math.floor(Number(req.body?.adCooldownMinutes2 ?? defaultCooldownMinutes)))
    );
    const adCooldownMinutes3 = Math.min(
      10080,
      Math.max(0, Math.floor(Number(req.body?.adCooldownMinutes3 ?? defaultCooldownMinutes)))
    );
    const adDailyLimit = Math.min(
      500,
      Math.max(1, Math.floor(Number(req.body?.adDailyLimit) || 6))
    );

    const { PaymentConfig } = getAdminModels();
    const existingCfg = await ensureRewardDestination(PaymentConfig, await PaymentConfig.findOne({ key: 'default' }).lean());
    const existingKey = String(existingCfg.watchAdDestinationKey).trim();
    // Ordinary settings edits never write the destination key. Explicit
    // rotation atomically keeps only the real previous generated key.
    const updated = await PaymentConfig.findOneAndUpdate(
      regenerateWatchAdKey ? { key: 'default', watchAdDestinationKey: existingKey } : { key: 'default' },
      {
        ...(regenerateWatchAdKey ? { $addToSet: { watchAdPreviousDestinationKeys: existingKey } } : {}),
        $set: {
          gateway: 'razorpay',
          cashfreeMode,
          indiaEnabled,
          sriLankaEnabled,
          sriLankaCurrency,
          lkrExchangeRate,
          usdExchangeRate,
          orderExpiryMinutes,
          adsEnabled,
          watchAdShortUrl,
          watchAdShortUrl1,
          watchAdShortUrl2,
          watchAdShortUrl3,
          watchAdEnabled1,
          watchAdEnabled2,
          watchAdEnabled3,
          watchAdApiEndpoint1: String(req.body?.watchAdApiEndpoint1 || '').trim(),
          watchAdApiEndpoint2: String(req.body?.watchAdApiEndpoint2 || '').trim(),
          ...(req.body?.watchAdApiKey1 !== undefined && String(req.body.watchAdApiKey1).trim()
            ? { watchAdApiKey1: String(req.body.watchAdApiKey1).trim() }
            : {}),
          ...(req.body?.watchAdApiKey2 !== undefined && String(req.body.watchAdApiKey2).trim()
            ? { watchAdApiKey2: String(req.body.watchAdApiKey2).trim() }
            : {}),
          ...(regenerateWatchAdKey ? { watchAdDestinationKey: crypto.randomBytes(16).toString('hex') } : {}),
          silverRewardPerAd,
          adReward1,
          adReward2,
          adReward3,
          adMinWatchSeconds,
          adCooldownSeconds,
          adCycleCooldownHours,
          adCooldownMinutes1,
          adCooldownMinutes2,
          adCooldownMinutes3,
          adDailyLimit,
          adConfigVersion: 3,
        },
      },
      { new: true }
    ).lean();
    if (!updated) return res.status(409).json({ error: 'Destination settings changed concurrently. Refresh and retry.' });
    publicApiCache.delete('effective_payment_config');

    res.json({
      gateway: 'razorpay',
      cashfreeMode: updated.cashfreeMode,
      indiaEnabled: Boolean(updated.indiaEnabled),
      sriLankaEnabled: Boolean(updated.sriLankaEnabled),
      sriLankaCurrency: updated.sriLankaCurrency,
      lkrExchangeRate: Number(updated.lkrExchangeRate) || 3.55,
      usdExchangeRate: Number(updated.usdExchangeRate) || 84,
      orderExpiryMinutes: Number(updated.orderExpiryMinutes) || 15,
      adsEnabled: Boolean(updated.adsEnabled),
      watchAdShortUrl: updated.watchAdShortUrl || '',
      watchAdShortUrl1: updated.watchAdShortUrl1 || '',
      watchAdShortUrl2: updated.watchAdShortUrl2 || '',
      watchAdShortUrl3: updated.watchAdShortUrl3 || '',
      watchAdEnabled1: updated.watchAdEnabled1 !== undefined ? Boolean(updated.watchAdEnabled1) : true,
      watchAdEnabled2: updated.watchAdEnabled2 !== undefined ? Boolean(updated.watchAdEnabled2) : true,
      watchAdEnabled3: updated.watchAdEnabled3 !== undefined ? Boolean(updated.watchAdEnabled3) : true,
      watchAdDestinationKey: updated.watchAdDestinationKey || '',
      silverRewardPerAd: Number(updated.silverRewardPerAd) || 5,
      adReward1: Number(updated.adReward1 ?? 0),
      adReward2: Number(updated.adReward2 ?? 0),
      adReward3: Number(updated.adReward3 ?? 0),
      adMinWatchSeconds: Number(updated.adMinWatchSeconds) || 15,
      adCooldownSeconds: Number(updated.adCooldownSeconds ?? 0),
      adCycleCooldownHours: Number(updated.adCycleCooldownHours ?? 12),
      adCooldownMinutes1: Number(updated.adCooldownMinutes1 ?? 720),
      adCooldownMinutes2: Number(updated.adCooldownMinutes2 ?? 720),
      adCooldownMinutes3: Number(updated.adCooldownMinutes3 ?? 720),
      adDailyLimit: Number(updated.adDailyLimit) || 6,
      envSecrets: { ...getCashfreeEnvStatus(), ...getRazorpayEnvStatus() },
    });
  } catch (err) {
    console.error('Update payment config error:', err);
    res.status(500).json({ error: 'Failed to update Cashfree payment settings' });
  }
});

router.get('/audit-logs', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const statusFilter = String(req.query.status || '').trim();
    const actionFilter = String(req.query.action || '').trim();

    const query = {};
    if (['success', 'failed', 'blocked'].includes(statusFilter)) {
      query.status = statusFilter;
    }
    if (actionFilter) {
      query.action = new RegExp(escapeRegex(actionFilter), 'i');
    }

    const { AdminAuditLog } = getAdminModels();
    const [logs, total] = await Promise.all([
      AdminAuditLog.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AdminAuditLog.countDocuments(query),
    ]);

    res.json({
      page,
      limit,
      total,
      logs: logs.map((l) => ({
        id: String(l._id),
        action: l.action,
        status: l.status,
        actorMobile: l.actorMobile || '',
        actorName: l.actorName || '',
        targetType: l.targetType || '',
        targetId: l.targetId || '',
        details: l.details || '',
        ip: l.ip || '',
        createdAt: l.createdAt,
      })),
    });
  } catch (err) {
    console.error('Get admin audit logs error:', err);
    res.status(500).json({ error: 'Failed to load admin activity logs' });
  }
});

function resolveAnalyticsWindow(period, fromStr, toStr) {
  const now = new Date();
  if (period === 'custom' && fromStr) {
    const start = new Date(fromStr);
    const end = toStr ? new Date(toStr) : now;
    if (!Number.isNaN(start.getTime())) {
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
  }
  if (period === 'today') {
    return { start: new Date(now.getFullYear(), now.getMonth(), now.getDate()), end: now };
  }
  if (period === '7d') {
    return { start: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), end: now };
  }
  if (period === '30d') {
    return { start: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), end: now };
  }
  if (period === 'month') {
    return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now };
  }
  if (period === 'year') {
    return { start: new Date(now.getFullYear(), 0, 1), end: now };
  }
  return { start: null, end: now };
}

/**
 * GET /api/admin/content-analytics/:contentType/:id
 * Detailed per-title and per-episode analytics from real WatchAnalyticsSession & Comment records.
 */
router.get(
  '/content-analytics/:contentType/:id',
  requirePermission('analytics'),
  async (req, res) => {
    try {
      const { contentType, id } = req.params;
      if (!['donghua', 'movie'].includes(contentType)) {
        return res.status(400).json({ error: 'contentType must be donghua or movie' });
      }

      const period = String(req.query.period || 'all');
      const { start, end } = resolveAnalyticsWindow(period, req.query.from, req.query.to);

      const { Donghua, DonghuaMovie, Episode } = getAdminModels();
      const { WatchAnalyticsSession, Comment } = getUserModels();

      const isObjId = mongoose.Types.ObjectId.isValid(id);
      const doc =
        contentType === 'movie'
          ? await DonghuaMovie.findOne(isObjId ? { $or: [{ _id: id }, { slug: id }] } : { slug: id }).lean()
          : await Donghua.findOne(isObjId ? { $or: [{ _id: id }, { slug: id }] } : { slug: id }).lean();

      if (!doc) return res.status(404).json({ error: 'Content not found' });

      const contentIdStr = String(doc._id);
      const sessionFilter = { contentType, contentId: contentIdStr };
      if (start) sessionFilter.startedAt = { $gte: start, $lte: end };

      const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const [
        sessions,
        activeViewersCount,
        totalComments,
        episodes,
        dailyViewsCount,
        weeklyViewsCount,
        monthlyViewsCount,
      ] = await Promise.all([
        WatchAnalyticsSession.find(sessionFilter).lean(),
        WatchAnalyticsSession.distinct('viewerKey', {
          contentType,
          contentId: contentIdStr,
          lastPingAt: { $gte: fifteenMinAgo },
        }).then((arr) => arr.length),
        Comment.countDocuments({ targetId: doc.slug }),
        contentType === 'donghua'
          ? Episode.find({ donghuaId: doc._id }).sort({ episodeNumber: 1 }).lean()
          : Promise.resolve([]),
        WatchAnalyticsSession.countDocuments({
          contentType,
          contentId: contentIdStr,
          startedAt: { $gte: todayStart },
        }),
        WatchAnalyticsSession.countDocuments({
          contentType,
          contentId: contentIdStr,
          startedAt: { $gte: weekStart },
        }),
        WatchAnalyticsSession.countDocuments({
          contentType,
          contentId: contentIdStr,
          startedAt: { $gte: monthStart },
        }),
      ]);

      const uniqueViewerSet = new Set();
      let periodViews = 0;
      let periodWatchSeconds = 0;
      let completedWatches = 0;
      let partialWatches = 0;
      const dailyMap = new Map();
      const epStatsMap = new Map();

      for (const s of sessions) {
        uniqueViewerSet.add(s.viewerKey);
        const viewsForSession = 1 + (Number(s.replayCount) || 0);
        periodViews += viewsForSession;
        periodWatchSeconds += Number(s.watchSeconds) || 0;
        if (s.completed) completedWatches += 1;
        else partialWatches += 1;

        const dayKey = new Date(s.startedAt).toISOString().slice(0, 10);
        const dayEntry = dailyMap.get(dayKey) || { date: dayKey, views: 0, watchMinutes: 0, completions: 0 };
        dayEntry.views += viewsForSession;
        dayEntry.watchMinutes += Math.round((Number(s.watchSeconds) || 0) / 60);
        if (s.completed) dayEntry.completions += 1;
        dailyMap.set(dayKey, dayEntry);

        if (s.episodeId) {
          const epEntry = epStatsMap.get(s.episodeId) || {
            views: 0,
            viewers: new Set(),
            completions: 0,
            watchSeconds: 0,
            sessions: 0,
          };
          epEntry.views += viewsForSession;
          epEntry.viewers.add(s.viewerKey);
          if (s.completed) epEntry.completions += 1;
          epEntry.watchSeconds += Number(s.watchSeconds) || 0;
          epEntry.sessions += 1;
          epStatsMap.set(s.episodeId, epEntry);
        }
      }

      const totalSessions = sessions.length;
      const avgWatchDuration =
        totalSessions > 0 ? Math.round(periodWatchSeconds / totalSessions) : 0;
      const completionRate =
        totalSessions > 0 ? Math.round((completedWatches / totalSessions) * 100) : 0;

      const episodeAnalytics = await Promise.all(
        episodes.map(async (ep) => {
          const epIdStr = String(ep._id);
          const stat = epStatsMap.get(epIdStr);
          const epComments = await Comment.countDocuments({
            targetType: 'episode',
            targetId: epIdStr,
          });
          const views = period === 'all' ? Math.max(ep.viewsCount || 0, stat?.views || 0) : stat?.views || 0;
          const uniqueViewers =
            period === 'all'
              ? Math.max(ep.uniqueViewersCount || 0, stat?.viewers.size || 0)
              : stat?.viewers.size || 0;
          const completions =
            period === 'all'
              ? Math.max(ep.completedCount || 0, stat?.completions || 0)
              : stat?.completions || 0;
          const watchSec =
            period === 'all'
              ? Math.max(ep.watchTimeSeconds || 0, stat?.watchSeconds || 0)
              : stat?.watchSeconds || 0;
          const sessCount = stat?.sessions || views || 0;

          return {
            id: epIdStr,
            episodeNumber: ep.episodeNumber,
            title: ep.title,
            views,
            uniqueViewers,
            completions,
            avgWatchDuration: sessCount > 0 ? Math.round(watchSec / sessCount) : 0,
            retentionPercent: views > 0 ? Math.min(100, Math.round((completions / views) * 100)) : 0,
            comments: epComments,
            likes: ep.likesCount || 0,
          };
        })
      );

      const totalEpisodeViews = episodeAnalytics.reduce((sum, e) => sum + e.views, 0);

      res.json({
        content: {
          id: contentIdStr,
          slug: doc.slug,
          title: doc.title,
          poster: doc.poster,
          contentType,
          artistName: doc.artistName || '',
          approvalStatus: doc.approvalStatus || 'approved',
        },
        period,
        summary: {
          totalViews: period === 'all' ? Math.max(doc.viewsCount || 0, periodViews) : periodViews,
          uniqueViewers:
            period === 'all'
              ? Math.max(doc.uniqueViewersCount || 0, uniqueViewerSet.size)
              : uniqueViewerSet.size,
          totalEpisodeViews,
          totalWatchTimeSeconds:
            period === 'all'
              ? Math.max(doc.watchTimeSeconds || 0, periodWatchSeconds)
              : periodWatchSeconds,
          completedWatches:
            period === 'all'
              ? Math.max(doc.completedCount || 0, completedWatches)
              : completedWatches,
          partialWatches,
          totalComments,
          totalLikes: doc.likesCount || 0,
          totalBookmarks: doc.bookmarksCount || 0,
          activeViewers: activeViewersCount,
          avgWatchDuration,
          completionRate,
        },
        periodBreakdown: {
          today: dailyViewsCount,
          weekly: weeklyViewsCount,
          monthly: monthlyViewsCount,
          allTime: Math.max(doc.viewsCount || 0, periodViews),
        },
        dailyTrend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
        episodes: episodeAnalytics,
      });
    } catch (err) {
      console.error('Admin content analytics error:', err);
      res.status(500).json({ error: 'Failed to load content analytics' });
    }
  }
);

/**
 * GET /api/admin/top-views
 */
router.get('/top-views', requirePermission('analytics'), async (req, res) => {
  try {
    const period = String(req.query.period || 'all');
    const type = ['all', 'donghua', 'movie'].includes(req.query.type) ? req.query.type : 'all';
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const { start, end } = resolveAnalyticsWindow(period, req.query.from, req.query.to);

    const { Donghua, DonghuaMovie } = getAdminModels();
    const { WatchAnalyticsSession } = getUserModels();

    const match = {};
    if (start) match.startedAt = { $gte: start, $lte: end };
    if (type !== 'all') match.contentType = type;

    const [agg, allD, allM] = await Promise.all([
      WatchAnalyticsSession.aggregate([
        { $match: match },
        {
          $group: {
            _id: { contentType: '$contentType', contentId: '$contentId' },
            views: { $sum: { $add: [1, { $ifNull: ['$replayCount', 0] }] } },
            watchSeconds: { $sum: '$watchSeconds' },
            completions: { $sum: { $cond: ['$completed', 1, 0] } },
            viewers: { $addToSet: '$viewerKey' },
          },
        },
      ]),
      type === 'movie' ? [] : Donghua.find().lean(),
      type === 'donghua' ? [] : DonghuaMovie.find().lean(),
    ]);

    const aggMap = new Map(
      agg.map((r) => [`${r._id.contentType}:${r._id.contentId}`, r])
    );

    const combined = [
      ...allD.map((d) => {
        const id = String(d._id);
        const stat = aggMap.get(`donghua:${id}`);
        const views = period === 'all' ? Math.max(d.viewsCount || 0, stat?.views || 0) : stat?.views || 0;
        const uniqueViewers =
          period === 'all'
            ? Math.max(d.uniqueViewersCount || 0, stat?.viewers?.length || 0)
            : stat?.viewers?.length || 0;
        const watchTimeSeconds =
          period === 'all'
            ? Math.max(d.watchTimeSeconds || 0, stat?.watchSeconds || 0)
            : stat?.watchSeconds || 0;
        const completedCount =
          period === 'all'
            ? Math.max(d.completedCount || 0, stat?.completions || 0)
            : stat?.completions || 0;
        return {
          id,
          slug: d.slug,
          title: d.title,
          poster: d.poster,
          contentType: 'donghua',
          artistName: d.artistName || 'Admin',
          approvalStatus: d.approvalStatus || 'approved',
          views,
          uniqueViewers,
          watchTimeSeconds,
          completedCount,
          likesCount: d.likesCount || 0,
          bookmarksCount: d.bookmarksCount || 0,
        };
      }),
      ...allM.map((m) => {
        const id = String(m._id);
        const stat = aggMap.get(`movie:${id}`);
        const views = period === 'all' ? Math.max(m.viewsCount || 0, stat?.views || 0) : stat?.views || 0;
        const uniqueViewers =
          period === 'all'
            ? Math.max(m.uniqueViewersCount || 0, stat?.viewers?.length || 0)
            : stat?.viewers?.length || 0;
        const watchTimeSeconds =
          period === 'all'
            ? Math.max(m.watchTimeSeconds || 0, stat?.watchSeconds || 0)
            : stat?.watchSeconds || 0;
        const completedCount =
          period === 'all'
            ? Math.max(m.completedCount || 0, stat?.completions || 0)
            : stat?.completions || 0;
        return {
          id,
          slug: m.slug,
          title: m.title,
          poster: m.poster,
          contentType: 'movie',
          artistName: m.artistName || 'Admin',
          approvalStatus: m.approvalStatus || 'approved',
          views,
          uniqueViewers,
          watchTimeSeconds,
          completedCount,
          likesCount: m.likesCount || 0,
          bookmarksCount: m.bookmarksCount || 0,
        };
      }),
    ]
      .sort((a, b) => b.views - a.views || b.watchTimeSeconds - a.watchTimeSeconds)
      .slice(0, limit);

    res.json({ period, type, items: combined });
  } catch (err) {
    console.error('Admin top-views error:', err);
    res.status(500).json({ error: 'Failed to load top views' });
  }
});

/**
 * GET /api/admin/artists
 * Lists artist applications, approved/suspended artists, and pending artist content submissions.
 */
router.get('/artists', requirePermission('artists'), async (req, res) => {
  try {
    const { User, ArtistApplication } = getUserModels();
    const { Donghua, DonghuaMovie } = getAdminModels();

    const [applications, artistUsers, pendingDonghuas, pendingMovies, allArtistDonghuas, allArtistMovies] =
      await Promise.all([
        ArtistApplication.find().sort({ createdAt: -1 }).lean(),
        User.find({ role: 'artist' }).select('-passwordHash').sort({ createdAt: -1 }).lean(),
        Donghua.find({ approvalStatus: 'pending' }).sort({ createdAt: -1 }).lean(),
        DonghuaMovie.find({ approvalStatus: 'pending' }).sort({ createdAt: -1 }).lean(),
        Donghua.find({ artistId: { $ne: '' } }).select('artistId viewsCount').lean(),
        DonghuaMovie.find({ artistId: { $ne: '' } }).select('artistId viewsCount').lean(),
      ]);

    const artistStats = new Map();
    for (const item of [...allArtistDonghuas, ...allArtistMovies]) {
      const s = artistStats.get(item.artistId) || { contentCount: 0, totalViews: 0 };
      s.contentCount += 1;
      s.totalViews += Number(item.viewsCount) || 0;
      artistStats.set(item.artistId, s);
    }

    const artists = artistUsers.map((u) => {
      const id = String(u._id);
      const stat = artistStats.get(id) || { contentCount: 0, totalViews: 0 };
      return {
        id,
        mobileNumber: u.mobileNumber,
        countryCode: u.countryCode || '+91',
        username: u.username || '',
        email: u.email || '',
        displayName: u.displayName,
        bio: u.bio || '',
        preferredLanguage: u.preferredLanguage || 'Tamil',
        gender: u.gender || '',
        dob: u.dob || '',
        address: u.address || '',
        avatarUrl: u.avatarUrl || '',
        artistProfile: u.artistProfile || {},
        artistSuspended: Boolean(u.artistSuspended),
        createdAt: u.createdAt,
        contentCount: stat.contentCount,
        totalViews: stat.totalViews,
      };
    });

    const pendingContent = [
      ...pendingDonghuas.map((d) => ({ ...d, id: String(d._id), contentType: 'donghua' })),
      ...pendingMovies.map((m) => ({ ...m, id: String(m._id), contentType: 'movie' })),
    ];

    res.json({ applications, artists, pendingContent });
  } catch (err) {
    console.error('Admin artists error:', err);
    res.status(500).json({ error: 'Failed to load artists data' });
  }
});

/**
 * POST /api/admin/artists/applications/:id/review
 */
router.post('/artists/applications/:id/review', requirePermission('artists'), async (req, res) => {
  try {
    const { action, reviewNote = '' } = req.body || {};
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }
    const { ArtistApplication, User } = getUserModels();
    const appDoc = await ArtistApplication.findById(req.params.id);
    if (!appDoc) return res.status(404).json({ error: 'Application not found' });

    appDoc.status = action === 'approve' ? 'approved' : 'rejected';
    appDoc.reviewNote = String(reviewNote).trim().slice(0, 300);
    appDoc.reviewedBy = req.account.displayName || req.account.mobileNumber;
    appDoc.reviewedAt = new Date();
    await appDoc.save();

    if (action === 'approve') {
      await User.updateOne(
        { _id: appDoc.userId },
        {
          $set: {
            role: 'artist',
            artistSuspended: false,
            artistProfile: {
              artistName: appDoc.artistName,
              bio: appDoc.bio,
              portfolioUrl: appDoc.portfolioUrl,
              approvedAt: new Date(),
            },
          },
        }
      );
    }

    await logAdminAudit({
      action: `artist_application_${appDoc.status}`,
      status: 'success',
      req,
      account: req.account,
      targetType: 'artist_application',
      targetId: String(appDoc._id),
      details: `${appDoc.status} artist application for ${appDoc.artistName}`,
    });

    res.json({ application: appDoc });
  } catch (err) {
    console.error('Review artist application error:', err);
    res.status(500).json({ error: 'Failed to review application' });
  }
});

/**
 * PUT /api/admin/artists/:userId/status
 */
router.put('/artists/:userId/status', requirePermission('artists'), async (req, res) => {
  try {
    const suspended = Boolean(req.body?.suspended);
    const { User } = getUserModels();
    const updated = await User.findOneAndUpdate(
      { _id: req.params.userId, role: 'artist' },
      { $set: { artistSuspended: suspended } },
      { new: true }
    ).select('-passwordHash');
    if (!updated) return res.status(404).json({ error: 'Artist not found' });

    await logAdminAudit({
      action: suspended ? 'artist_suspended' : 'artist_reactivated',
      status: 'success',
      req,
      account: req.account,
      targetType: 'artist',
      targetId: String(updated._id),
      details: `${suspended ? 'Suspended' : 'Reactivated'} artist ${updated.displayName}`,
    });

    res.json({ artist: sanitizeAccount(updated) });
  } catch {
    res.status(500).json({ error: 'Failed to update artist status' });
  }
});

/**
 * POST /api/admin/content-approval/:contentType/:id
 */
router.post(
  '/content-approval/:contentType/:id',
  requirePermission('content_approval'),
  async (req, res) => {
    try {
      const { contentType, id } = req.params;
      const { approvalStatus, approvalNote = '' } = req.body || {};
      if (!['donghua', 'movie'].includes(contentType)) {
        return res.status(400).json({ error: 'Invalid contentType' });
      }
      if (!['approved', 'rejected'].includes(approvalStatus)) {
        return res.status(400).json({ error: 'approvalStatus must be approved or rejected' });
      }
      const { Donghua, DonghuaMovie, Episode } = getAdminModels();
      const Model = contentType === 'movie' ? DonghuaMovie : Donghua;
      const updated = await Model.findByIdAndUpdate(
        id,
        { $set: { approvalStatus, approvalNote: String(approvalNote).trim() } },
        { new: true }
      );
      if (!updated) return res.status(404).json({ error: 'Content not found' });

      if (contentType === 'donghua') {
        await Episode.updateMany({ donghuaId: updated._id }, { $set: { approvalStatus } });
      }
      publicApiCache.clear();

      await logAdminAudit({
        action: `content_${approvalStatus}`,
        status: 'success',
        req,
        account: req.account,
        targetType: contentType,
        targetId: String(updated._id),
        details: `${approvalStatus} ${contentType}: ${updated.title}`,
      });

      res.json(updated);
    } catch {
      res.status(500).json({ error: 'Failed to update content approval status' });
    }
  }
);

/**
 * GET /api/admin/staff
 * Lists all Admin / Sub-Admin / Staff accounts and RBAC definitions.
 */
router.get('/staff', requirePermission('staff'), async (req, res) => {
  try {
    const { Admin } = getAdminModels();
    const staff = await Admin.find().select('-passwordHash').sort({ createdAt: -1 }).lean();
    res.json({
      staff: staff.map((s) => sanitizeAccount(s)),
      roles: ADMIN_ROLES,
      allPermissions: ALL_ADMIN_PERMISSIONS,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load staff list' });
  }
});

/**
 * POST /api/admin/staff
 */
router.post('/staff', requirePermission('staff'), async (req, res) => {
  try {
    const mobileNumber = String(req.body?.mobileNumber || '').trim();
    const displayName = String(req.body?.displayName || '').trim();
    const password = String(req.body?.password || '');
    const role = ADMIN_ROLES.includes(req.body?.role) ? req.body.role : 'sub_admin';
    const permissions = Array.isArray(req.body?.permissions)
      ? req.body.permissions.filter((p) => ALL_ADMIN_PERMISSIONS.includes(p))
      : [];

    if (!mobileNumber || password.length < 6) {
      return res.status(400).json({ error: 'Mobile/Login ID and password (min 6 chars) required.' });
    }
    if (role === 'super_admin' && req.account.role !== 'super_admin' && req.account.role !== 'admin') {
      return res.status(403).json({ error: 'Only Super Admin can create another Super Admin.' });
    }

    const { Admin } = getAdminModels();
    const { User } = getUserModels();
    const [existsAdmin, existsUser] = await Promise.all([
      Admin.exists({ mobileNumber }),
      User.exists({ mobileNumber }),
    ]);
    if (existsAdmin || existsUser) {
      return res.status(409).json({ error: 'An account with this login ID already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const created = await Admin.create({
      mobileNumber,
      displayName: displayName || `Staff (${role})`,
      passwordHash,
      role,
      permissions,
      active: true,
      createdBy: req.account.displayName || req.account.mobileNumber,
    });

    await logAdminAudit({
      action: 'staff_created',
      status: 'success',
      req,
      account: req.account,
      targetType: 'admin',
      targetId: String(created._id),
      details: `Created ${role} account ${created.displayName} (${mobileNumber})`,
    });

    res.status(201).json({ staff: sanitizeAccount(created) });
  } catch (err) {
    console.error('Create staff error:', err);
    res.status(500).json({ error: 'Failed to create staff account' });
  }
});

/**
 * PUT /api/admin/staff/:id
 */
router.put('/staff/:id', requirePermission('staff'), async (req, res) => {
  try {
    const { Admin } = getAdminModels();
    const target = await Admin.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'Staff account not found' });

    if (target.role === 'super_admin' && req.account.role !== 'super_admin') {
      return res.status(403).json({ error: 'Super Admin required.' });
    }
    if (String(target._id) === String(req.account.id) && req.body?.active === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own active session.' });
    }

    if (req.body?.displayName) target.displayName = String(req.body.displayName).trim();
    if (req.body?.role && ADMIN_ROLES.includes(req.body.role)) target.role = req.body.role;
    if (Array.isArray(req.body?.permissions)) {
      target.permissions = req.body.permissions.filter((p) => ALL_ADMIN_PERMISSIONS.includes(p));
    }
    if (req.body?.active !== undefined) target.active = Boolean(req.body.active);
    if (req.body?.password && String(req.body.password).length >= 6) {
      target.passwordHash = await bcrypt.hash(String(req.body.password), 12);
    }
    target.tokenVersion = (target.tokenVersion || 0) + 1;
    await target.save();

    await logAdminAudit({
      action: 'staff_updated',
      status: 'success',
      req,
      account: req.account,
      targetType: 'admin',
      targetId: String(target._id),
      details: `Updated ${target.displayName} (${target.role}, active=${target.active})`,
    });

    res.json({ staff: sanitizeAccount(target) });
  } catch {
    res.status(500).json({ error: 'Failed to update staff account' });
  }
});

/**
 * DELETE /api/admin/staff/:id
 */
router.delete('/staff/:id', requirePermission('staff'), async (req, res) => {
  try {
    if (String(req.params.id) === String(req.account.id)) {
      return res.status(400).json({ error: 'You cannot delete your own account.' });
    }
    const { Admin } = getAdminModels();
    const target = await Admin.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'Staff account not found' });
    if (target.role === 'super_admin') {
      return res.status(403).json({ error: 'Super Admin accounts cannot be deleted directly.' });
    }
    await Admin.deleteOne({ _id: target._id });

    await logAdminAudit({
      action: 'staff_deleted',
      status: 'success',
      req,
      account: req.account,
      targetType: 'admin',
      targetId: String(target._id),
      details: `Deleted staff account ${target.displayName}`,
    });

    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete staff account' });
  }
});

/**
 * POST /api/admin/episodes/cleanup-orphans
 * Removes any orphaned episode records whose parent Donghua no longer exists.
 */
router.post('/episodes/cleanup-orphans', requirePermission('episodes'), async (req, res) => {
  try {
    const { Donghua, Episode } = getAdminModels();
    const validDonghuaIds = await Donghua.distinct('_id');
    const result = await Episode.deleteMany({ donghuaId: { $nin: validDonghuaIds } });
    await invalidateCatalogCache();
    await logAdminAudit({
      action: 'cleanup_orphan_episodes',
      status: 'success',
      req,
      account: req.account,
      targetType: 'episode',
      targetId: 'orphans',
      details: `Removed ${result.deletedCount || 0} orphaned episode record(s)`,
    });
    res.json({ deletedCount: result.deletedCount || 0 });
  } catch (err) {
    console.error('Cleanup orphan episodes error:', err);
    res.status(500).json({ error: 'Failed to clean up orphaned episodes' });
  }
});

/**
 * POST /api/admin/artists
 * Creates a new Artist account with full profile & login credentials.
 */
router.post('/artists', requirePermission('artists'), async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const countryCode = String(req.body?.countryCode || '+91').trim();
    const mobileNumber = String(req.body?.mobileNumber || '').trim();
    const password = String(req.body?.password || '');
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const username =
      rawUsername ||
      `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'artist'}_${Date.now().toString(36).slice(-4)}`;

    if (!fullName || !email || !mobileNumber || password.length < 6) {
      return res.status(400).json({
        error: 'Full Name, Email, Mobile Number, and Password (min 6 chars) are required.',
      });
    }

    const { Admin } = getAdminModels();
    const { User } = getUserModels();

    const [dupAdmin, dupUser] = await Promise.all([
      Admin.exists({ mobileNumber }),
      User.exists({ $or: [{ mobileNumber }, { username }, ...(email ? [{ email }] : [])] }),
    ]);
    if (dupAdmin || dupUser) {
      return res.status(409).json({
        error: 'An account with this mobile number, username, or email already exists.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const allowedLanguages = ['Tamil', 'English', 'Chinese'];
    const preferredLanguage = allowedLanguages.includes(req.body?.language)
      ? req.body.language
      : 'Tamil';

    const created = await User.create({
      mobileNumber,
      countryCode,
      username,
      email,
      passwordHash,
      displayName: fullName,
      bio: String(req.body?.bio || '').trim().slice(0, 500),
      preferredLanguage,
      gender: String(req.body?.gender || '').trim(),
      dob: String(req.body?.dob || '').trim(),
      address: String(req.body?.address || '').trim(),
      avatarUrl: String(req.body?.avatarUrl || '').trim(),
      role: 'artist',
      artistSuspended: status === 'inactive',
      blocked: status === 'inactive',
      artistProfile: {
        artistName: fullName,
        bio: String(req.body?.bio || '').trim().slice(0, 500),
        portfolioUrl: '',
        approvedAt: new Date(),
      },
    });

    await logAdminAudit({
      action: 'artist_created',
      status: 'success',
      req,
      account: req.account,
      targetType: 'artist',
      targetId: String(created._id),
      details: `Created Artist ${fullName} (@${username}, ${mobileNumber})`,
    });

    res.status(201).json({ artist: sanitizeAccount(created) });
  } catch (err) {
    console.error('Create artist error:', err);
    res.status(500).json({ error: 'Failed to create artist account' });
  }
});

/**
 * PUT /api/admin/artists/:userId
 */
router.put('/artists/:userId', requirePermission('artists'), async (req, res) => {
  try {
    const { User } = getUserModels();
    const artist = await User.findOne({ _id: req.params.userId, role: 'artist' });
    if (!artist) return res.status(404).json({ error: 'Artist not found' });

    if (req.body?.fullName) {
      artist.displayName = String(req.body.fullName).trim().slice(0, 80);
      artist.artistProfile = {
        ...(artist.artistProfile || {}),
        artistName: artist.displayName,
      };
    }
    if (req.body?.username !== undefined && String(req.body.username).trim()) {
      artist.username = String(req.body.username).trim().toLowerCase();
    }
    if (req.body?.email !== undefined) artist.email = String(req.body.email).trim().toLowerCase();
    if (req.body?.countryCode !== undefined) artist.countryCode = String(req.body.countryCode).trim();
    if (req.body?.mobileNumber !== undefined && String(req.body.mobileNumber).trim()) {
      artist.mobileNumber = String(req.body.mobileNumber).trim();
    }
    if (req.body?.bio !== undefined) {
      artist.bio = String(req.body.bio).trim().slice(0, 500);
      artist.artistProfile = { ...(artist.artistProfile || {}), bio: artist.bio };
    }
    if (req.body?.gender !== undefined) artist.gender = String(req.body.gender).trim();
    if (req.body?.dob !== undefined) artist.dob = String(req.body.dob).trim();
    if (req.body?.address !== undefined) artist.address = String(req.body.address).trim();
    if (req.body?.avatarUrl !== undefined) artist.avatarUrl = String(req.body.avatarUrl).trim();
    if (['Tamil', 'English', 'Chinese'].includes(req.body?.language)) {
      artist.preferredLanguage = req.body.language;
    }
    if (req.body?.status) {
      const inactive = req.body.status === 'inactive';
      artist.artistSuspended = inactive;
      artist.blocked = inactive;
    }
    if (req.body?.password && String(req.body.password).length >= 6) {
      artist.passwordHash = await bcrypt.hash(String(req.body.password), 12);
      artist.tokenVersion = (artist.tokenVersion || 0) + 1;
    }

    await artist.save();

    await logAdminAudit({
      action: 'artist_updated',
      status: 'success',
      req,
      account: req.account,
      targetType: 'artist',
      targetId: String(artist._id),
      details: `Updated Artist ${artist.displayName}`,
    });

    res.json({ artist: sanitizeAccount(artist) });
  } catch (err) {
    console.error('Update artist error:', err);
    res.status(500).json({ error: 'Failed to update artist account' });
  }
});

/**
 * DELETE /api/admin/artists/:userId
 */
router.delete('/artists/:userId', requirePermission('artists'), async (req, res) => {
  try {
    const { User } = getUserModels();
    const deleted = await User.findOneAndDelete({ _id: req.params.userId, role: 'artist' });
    if (!deleted) return res.status(404).json({ error: 'Artist not found' });

    await logAdminAudit({
      action: 'artist_deleted',
      status: 'success',
      req,
      account: req.account,
      targetType: 'artist',
      targetId: String(deleted._id),
      details: `Deleted Artist ${deleted.displayName}`,
    });

    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete artist account' });
  }
});

/**
 * POST /api/admin/system/fresh-start-reset
 * Super-Admin-only: Preserves all User, Artist, Admin, Content, CoinPackage & PaymentConfig
 * records while resetting old coin balances, test payments, ad claims, watch history & analytics.
 */
router.post('/system/fresh-start-reset', async (req, res) => {
  try {
    if (req.account.role !== 'super_admin' && req.account.role !== 'admin') {
      return res.status(403).json({ error: 'Only Super Admin can run a Fresh Start Reset.' });
    }
    const { confirmPhrase, password } = req.body || {};
    if (confirmPhrase !== 'FRESH_START_RESET' || !password) {
      return res.status(400).json({ error: 'Confirmation phrase and Admin password required.' });
    }

    const { Admin, Donghua, DonghuaMovie, Episode, AdminAuditLog, PaymentConfig } = getAdminModels();
    const adminDoc = await Admin.findById(req.account.id);
    if (!adminDoc || !(await bcrypt.compare(String(password), adminDoc.passwordHash))) {
      return res.status(401).json({ error: 'Invalid Super Admin password.' });
    }

    const {
      User,
      WatchHistory,
      WatchAnalyticsSession,
      EpisodeUnlock,
      CoinPurchase,
      CoinTransaction,
      AdRewardSession,
      AdLinkCooldown,
      LoginAttempt,
      Comment,
      ContentLike,
    } = getUserModels();

    const resetAt = new Date();
    await Promise.all([
      User.updateMany(
        {},
        {
          $set: {
            silverBalance: 0,
            totalSilverEarned: 0,
            totalSilverSpent: 0,
            goldBalance: 0,
            totalGoldPurchased: 0,
            totalGoldSpent: 0,
            coinBalance: 0,
            totalCoinsPurchased: 0,
            totalCoinsSpent: 0,
          },
        }
      ),
      Donghua.updateMany(
        {},
        {
          $set: {
            viewsCount: 0,
            uniqueViewersCount: 0,
            completedCount: 0,
            watchTimeSeconds: 0,
            likesCount: 0,
            bookmarksCount: 0,
          },
        }
      ),
      DonghuaMovie.updateMany(
        {},
        {
          $set: {
            viewsCount: 0,
            uniqueViewersCount: 0,
            completedCount: 0,
            watchTimeSeconds: 0,
            likesCount: 0,
            bookmarksCount: 0,
          },
        }
      ),
      Episode.updateMany(
        {},
        {
          $set: {
            viewsCount: 0,
            uniqueViewersCount: 0,
            completedCount: 0,
            watchTimeSeconds: 0,
            likesCount: 0,
          },
        }
      ),
      AdminAuditLog.deleteMany({}),
      WatchHistory.deleteMany({}),
      WatchAnalyticsSession.deleteMany({}),
      EpisodeUnlock.deleteMany({}),
      CoinPurchase.deleteMany({}),
      CoinTransaction.deleteMany({}),
      AdRewardSession.deleteMany({}),
      AdLinkCooldown.deleteMany({}),
      LoginAttempt.deleteMany({}),
      Comment.deleteMany({}),
      ContentLike.deleteMany({}),
      PaymentConfig.updateOne(
        { key: 'default' },
        { $set: { analyticsResetAt: resetAt } },
        { upsert: true }
      ),
    ]);

    await invalidateCatalogCache();
    const preservedUsers = await User.countDocuments();

    res.json({
      ok: true,
      analyticsResetAt: resetAt,
      preservedUsers,
    });
  } catch (err) {
    console.error('Fresh start reset error:', err);
    res.status(500).json({ error: 'Fresh start reset failed' });
  }
});

module.exports = router;

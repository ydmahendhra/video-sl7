const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { optionalAuth, resolveAccountFromReq } = require('../middleware/auth');
const { serializeDonghua, serializeMovie } = require('./publicRoutes');
const { resolveItemCoinRequirement, extractUserCoinBalances } = require('../utils/coinService');
const {
  resolveYouTubeEmbed,
  resolveRumbleEmbed,
  detectProviderFromUrl,
} = require('../utils/videoProviders');

const router = express.Router();
const { TtlCache } = require('../utils/cache');
const rumbleBackfillCache = new TtlCache(500);
const pendingBackfills = new Map();

async function getPlaybackAccount(req, doc) {
  const { accessType, coinPrice } = resolveItemCoinRequirement(doc);
  // Free playback never needs a user DB lookup. Premium access still resolves
  // the actual account and unlock record server-side on every authorization.
  return accessType === 'premium' && coinPrice > 0 ? resolveAccountFromReq(req) : null;
}

async function rememberRumbleEmbed(Model, doc, embedUrl) {
  if (!Model || !doc?._id || doc.embedUrl || !embedUrl) return;
  const key = String(Model.modelName || 'content') + ':' + doc._id + ':' + doc.videoUrl;
  if (rumbleBackfillCache.get(key)) return;
  if (!pendingBackfills.has(key)) {
    const pending = Promise.resolve().then(() =>
      Model.updateOne({ _id: doc._id, videoUrl: doc.videoUrl, embedUrl: { $in: [null, ''] } },
        { $set: { embedUrl } })
    ).then(() => rumbleBackfillCache.set(key, true, 3600000))
      .catch(() => {}).finally(() => pendingBackfills.delete(key));
    pendingBackfills.set(key, pending);
  }
  await pendingBackfills.get(key);
}

function isValidObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ''));
}

async function checkAccess(doc, targetType, account) {
  const { accessType, coinType, coinPrice: requiredCoins } = resolveItemCoinRequirement(doc);
  const coinLabel = coinType === 'silver' ? 'Silver Coins' : 'Gold Coins';

  if (accessType !== 'premium' || requiredCoins <= 0) {
    return { allowed: true, unlocked: true, requiredCoins: 0, coinType: 'gold' };
  }
  if (!account) {
    return {
      allowed: false,
      status: 401,
      requiredCoins,
      coinType,
      silverBalance: 0,
      goldBalance: 0,
      coinBalance: 0,
      canAfford: false,
      error: `This ${targetType} requires ${requiredCoins} ${coinLabel}. Please log in to unlock or watch.`,
    };
  }
  if (account.role === 'admin') {
    return { allowed: true, unlocked: true, requiredCoins, coinType };
  }

  const { EpisodeUnlock } = getUserModels();
  const unlocked = Boolean(
    await EpisodeUnlock.exists({
      userId: account.id,
      targetType,
      targetId: String(doc._id),
    })
  );

  if (unlocked) {
    return { allowed: true, unlocked: true, requiredCoins, coinType };
  }

  const { silverBalance, goldBalance } = extractUserCoinBalances(account);
  const relevantBalance = coinType === 'silver' ? silverBalance : goldBalance;
  return {
    allowed: false,
    status: 402,
    requiresCoins: true,
    requiredCoins,
    coinType,
    silverBalance,
    goldBalance,
    coinBalance: relevantBalance,
    canAfford: relevantBalance >= requiredCoins,
    error: `Unlock this ${targetType} permanently using ${requiredCoins} ${coinLabel}.`,
  };
}

/**
 * Resolves safe playback configuration for a Donghua episode or movie.
 * Supports official YouTube and Rumble embeds (plus legacy direct videos if present).
 */
async function buildPlaybackPayload(doc, ModelToBackfill = null) {
  const provider =
    doc.videoProvider ||
    detectProviderFromUrl(doc.videoUrl || doc.sources?.[0]?.url) ||
    'youtube';

  if (provider === 'youtube') {
    const resolved = await resolveYouTubeEmbed(
      doc.videoUrl || doc.videoId,
      doc.embedUrl || '',
      true // Validated YouTube IDs are resolved locally; the official iframe handles playback errors.
    );
    if (!resolved.ok) {
      return {
        videoProvider: 'youtube',
        videoId: doc.videoId || '',
        videoUrl: doc.videoUrl || '',
        embedUrl: '',
        sources: [],
        playbackError: resolved.error || 'This YouTube video cannot be embedded.',
      };
    }
    return {
      videoProvider: 'youtube',
      videoId: resolved.videoId,
      videoUrl: resolved.originalUrl || doc.videoUrl || '',
      embedUrl: resolved.embedUrl,
      sources: [],
      playbackError: null,
    };
  }

  if (provider === 'rumble') {
    const resolved = await resolveRumbleEmbed(doc.videoUrl, doc.embedUrl);
    if (!resolved.ok) {
      return {
        videoProvider: 'rumble',
        videoId: resolved.videoId || doc.videoId || '',
        videoUrl: doc.videoUrl || '',
        embedUrl: '',
        sources: [],
        playbackError:
          resolved.error ||
          'This Rumble video is unavailable or does not permit embedding.',
      };
    }
    await rememberRumbleEmbed(ModelToBackfill, doc, resolved.embedUrl);
    return {
      videoProvider: 'rumble',
      videoId: resolved.videoId || doc.videoId || '',
      videoUrl: doc.videoUrl || '',
      embedUrl: resolved.embedUrl,
      sources: [],
      playbackError: null,
    };
  }

  const rawDirectUrl = doc.videoUrl || doc.sources?.[0]?.url || '';
  const { extractDriveFileIdFromUrl } = require('../utils/googleDrive');
  const driveId =
    extractDriveFileIdFromUrl(rawDirectUrl) ||
    extractDriveFileIdFromUrl(doc.embedUrl) ||
    '';

  const toStreamUrl = (url) => {
    const id = extractDriveFileIdFromUrl(url);
    if (!id) return url;
    let rk = '';
    try {
      rk = new URL(String(url), 'https://donghuatamil.site').searchParams.get('resourcekey') || '';
    } catch {
      // ignore
    }
    return rk ? `/api/media/stream/${id}?resourcekey=${encodeURIComponent(rk)}` : `/api/media/stream/${id}`;
  };

  const normalizedSources = Array.isArray(doc.sources) && doc.sources.length > 0
    ? doc.sources.map((s) => ({
        quality: s.quality || 'Auto',
        url: toStreamUrl(s.url),
      }))
    : driveId
      ? [{ quality: 'Auto', url: toStreamUrl(rawDirectUrl || doc.embedUrl) }]
      : [];

  const finalVideoUrl = driveId
    ? toStreamUrl(rawDirectUrl || doc.embedUrl)
    : rawDirectUrl;

  return {
    videoProvider: 'direct',
    videoId: driveId || doc.videoId || '',
    videoUrl: finalVideoUrl,
    embedUrl: driveId ? '' : doc.embedUrl || '',
    sources: normalizedSources,
    playbackError:
      finalVideoUrl || normalizedSources.length > 0
        ? null
        : 'No playable video source available for this item.',
  };
}

/**
 * GET /api/watch/movie/:movieId
 * Protected playback endpoint for Donghua Movies.
 */
router.get('/movie/:movieId', async (req, res) => {
  try {
    const { DonghuaMovie, MoviePart } = getAdminModels();
    const movieId = req.params.movieId;
    const requestedPartNum = req.query?.partNumber ? Number(req.query.partNumber) : null;
    const requestedPartId = req.query?.partId ? String(req.query.partId) : '';

    const movie = isValidObjectId(movieId)
      ? await DonghuaMovie.findById(movieId).lean()
      : await DonghuaMovie.findOne({ slug: movieId }).lean();

    if (!movie) {
      return res.status(404).json({ error: 'Donghua Movie not found' });
    }

    res.set('Cache-Control', 'private, no-store');

    const parts = await MoviePart.find({ movieId: movie._id }).sort({ partNumber: 1 }).lean();
    let targetDoc = movie;
    let targetTypeForAccess = 'movie';
    let activePart = null;

    if (parts.length > 0) {
      activePart =
        (requestedPartId && parts.find((p) => String(p._id) === requestedPartId)) ||
        (requestedPartNum && parts.find((p) => p.partNumber === requestedPartNum)) ||
        parts[0];
      targetDoc = activePart;
      targetTypeForAccess = 'movie';
    }

    req.account = await getPlaybackAccount(req, targetDoc);
    const accessCheck = await checkAccess(targetDoc, targetTypeForAccess, req.account);
    if (!accessCheck.allowed) {
      return res.status(accessCheck.status).json({
        error: accessCheck.error,
        accessType: targetDoc.accessType || 'free',
        coinPrice: accessCheck.requiredCoins,
        coinType: accessCheck.coinType,
        requiresAuth: !req.account,
        requiresCoins: Boolean(accessCheck.requiresCoins),
        requiredCoins: accessCheck.requiredCoins,
        silverBalance: accessCheck.silverBalance ?? 0,
        goldBalance: accessCheck.goldBalance ?? 0,
        coinBalance: accessCheck.coinBalance,
        canAfford: accessCheck.canAfford,
        movie: serializeMovie(movie),
        part: activePart
          ? {
              id: String(activePart._id),
              partNumber: activePart.partNumber,
              title: activePart.title || `Part ${String(activePart.partNumber).padStart(2, '0')}`,
              duration: activePart.duration,
              accessType: activePart.accessType,
              coinType: activePart.coinType || 'gold',
              coinPrice: accessCheck.requiredCoins,
            }
          : null,
      });
    }

    const playback = await buildPlaybackPayload(targetDoc, activePart ? MoviePart : DonghuaMovie);
    res.json({
      allowed: true,
      unlocked: Boolean(accessCheck.unlocked),
      accessType: targetDoc.accessType || 'free',
      coinPrice: accessCheck.requiredCoins,
      movie: serializeMovie(movie),
      part: activePart
        ? {
            id: String(activePart._id),
            _id: String(activePart._id),
            partNumber: activePart.partNumber,
            title: activePart.title || `Part ${String(activePart.partNumber).padStart(2, '0')}`,
            duration: activePart.duration,
            accessType: activePart.accessType,
            coinType: activePart.coinType || 'gold',
            coinPrice: accessCheck.requiredCoins,
            ...playback,
          }
        : null,
      ...playback,
    });
  } catch (err) {
    console.error('Watch movie error:', err);
    res.status(500).json({ error: 'Failed to verify movie playback access' });
  }
});

/**
 * GET /api/watch/:episodeId
 * Protected playback endpoint for Donghua episodes.
 */
router.get('/:episodeId', async (req, res) => {
  try {
    const { Donghua, Episode } = getAdminModels();
    const { episodeId } = req.params;

    if (!isValidObjectId(episodeId)) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }

    const episode = await Episode.findById(episodeId).lean();
    if (!episode) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const donghua = await Donghua.findById(episode.donghuaId).lean();
    if (!donghua) {
      return res.status(404).json({ error: 'Donghua not found' });
    }

    res.set('Cache-Control', 'private, no-store');

    req.account = await getPlaybackAccount(req, episode);
    const accessCheck = await checkAccess(episode, 'episode', req.account);
    if (!accessCheck.allowed) {
      return res.status(accessCheck.status).json({
        error: accessCheck.error,
        accessType: episode.accessType,
        coinType: accessCheck.coinType,
        coinPrice: accessCheck.requiredCoins,
        requiresAuth: !req.account,
        requiresCoins: Boolean(accessCheck.requiresCoins),
        requiredCoins: accessCheck.requiredCoins,
        silverBalance: accessCheck.silverBalance ?? 0,
        goldBalance: accessCheck.goldBalance ?? 0,
        coinBalance: accessCheck.coinBalance,
        canAfford: accessCheck.canAfford,
        donghua: serializeDonghua(donghua),
        episode: {
          id: String(episode._id),
          episodeNumber: episode.episodeNumber,
          title: episode.title,
          duration: episode.duration,
          accessType: episode.accessType,
          coinType: accessCheck.coinType,
          coinPrice: accessCheck.requiredCoins,
          videoProvider: episode.videoProvider || 'youtube',
        },
      });
    }

    const playback = await buildPlaybackPayload(episode, Episode);
    if (playback.videoProvider === 'direct' && playback.videoId) {
      const choices = require('../utils/driveVariants').variants(episode);
      if (choices.length) {
        playback.sources = choices.map(({ quality }) => ({
          quality, url: '/api/episodes/' + episode._id + '/drive?quality=' + quality,
        }));
      }
    }
    res.json({
      allowed: true,
      unlocked: Boolean(accessCheck.unlocked),
      accessType: episode.accessType,
      coinType: accessCheck.coinType,
      coinPrice: accessCheck.requiredCoins,
      donghua: serializeDonghua(donghua),
      episode: {
        id: String(episode._id),
        _id: String(episode._id),
        donghuaId: String(episode.donghuaId),
        donghuaSlug: episode.donghuaSlug,
        episodeNumber: episode.episodeNumber,
        title: episode.title,
        thumbnail: episode.thumbnail || '',
        duration: episode.duration,
        accessType: episode.accessType,
        coinType: accessCheck.coinType,
        coinPrice: accessCheck.requiredCoins,
        ...playback,
      },
    });
  } catch (err) {
    console.error('Watch episode error:', err);
    res.status(500).json({ error: 'Failed to verify playback access' });
  }
});

/**
 * POST /api/watch/track
 * Tracks actual playback start, watch duration, completion threshold (>=80%), and replays.
 * Deduplicates refreshes and separates unique viewers from total views.
 */
router.post('/track', optionalAuth, async (req, res) => {
  try {
    const {
      playbackSessionId,
      guestId = '',
      eventType = 'progress',
      contentType = 'donghua',
      contentId,
      episodeId = '',
      episodeNumber = 1,
      currentTime = 0,
      duration = 0,
      deltaSeconds = 0,
    } = req.body || {};

    if (!playbackSessionId || !contentId) {
      return res.status(400).json({ error: 'playbackSessionId and contentId are required' });
    }

    const safeSessionId = String(playbackSessionId).trim().slice(0, 120);
    const normalizedType = contentType === 'movie' ? 'movie' : 'donghua';
    const { Donghua, DonghuaMovie, Episode } = getAdminModels();
    const { WatchAnalyticsSession } = getUserModels();

    let parentDoc = null;
    if (normalizedType === 'movie') {
      parentDoc = isValidObjectId(contentId)
        ? await DonghuaMovie.findById(contentId).select('_id slug viewsCount').lean()
        : await DonghuaMovie.findOne({ slug: String(contentId) }).select('_id slug viewsCount').lean();
    } else {
      parentDoc = isValidObjectId(contentId)
        ? await Donghua.findById(contentId).select('_id slug viewsCount').lean()
        : await Donghua.findOne({ slug: String(contentId) }).select('_id slug viewsCount').lean();
    }

    if (!parentDoc) {
      return res.status(404).json({ error: 'Content not found' });
    }

    const resolvedContentId = String(parentDoc._id);
    const resolvedSlug = parentDoc.slug || String(contentId);
    const resolvedEpisodeId = isValidObjectId(episodeId) ? String(episodeId) : '';

    // Privacy-conscious viewer key: authenticated userId OR hashed guestId/IP+UA
    let viewerKey = '';
    if (req.account?.id) {
      viewerKey = `user:${req.account.id}`;
    } else if (guestId && String(guestId).trim()) {
      const hash = crypto.createHash('sha256').update(String(guestId).trim()).digest('hex').slice(0, 24);
      viewerKey = `guest:${hash}`;
    } else {
      const ipRaw = `${req.ip || ''}|${req.headers['user-agent'] || ''}`;
      const hash = crypto.createHash('sha256').update(ipRaw).digest('hex').slice(0, 24);
      viewerKey = `anon:${hash}`;
    }

    const safeDuration = Math.max(0, Number(duration) || 0);
    const safeCurrentTime = Math.max(0, Number(currentTime) || 0);
    const requestedDelta = Math.min(360, Math.max(0, Math.round(Number(deltaSeconds) || 0)));
    const pct =
      safeDuration > 0
        ? Math.min(100, Math.round((safeCurrentTime / safeDuration) * 100))
        : 0;

    let session = await WatchAnalyticsSession.findOne({ playbackSessionId: safeSessionId });
    if (session && (session.viewerKey !== viewerKey || session.contentId !== resolvedContentId || session.episodeId !== resolvedEpisodeId)) {
      return res.status(409).json({ error: 'Playback session does not match this viewer or content.' });
    }
    const elapsedSincePing = session ? Math.max(0, Math.floor((Date.now() - new Date(session.lastPingAt || session.startedAt).getTime()) / 1000)) : 0;
    const safeDelta = Math.min(requestedDelta, Number.isFinite(elapsedSincePing) ? elapsedSincePing : 0);
    const ParentModel = normalizedType === 'movie' ? DonghuaMovie : Donghua;

    if (!session) {
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
      const [hasPriorContentView, recentRefreshSession, hasPriorEpisodeView] = await Promise.all([
        WatchAnalyticsSession.exists({ contentId: resolvedContentId, viewerKey }),
        WatchAnalyticsSession.exists({
          contentId: resolvedContentId,
          episodeId: resolvedEpisodeId,
          viewerKey,
          startedAt: { $gte: fiveMinAgo },
        }),
        resolvedEpisodeId
          ? WatchAnalyticsSession.exists({ episodeId: resolvedEpisodeId, viewerKey })
          : Promise.resolve(true),
      ]);

      const agent = req.headers?.['user-agent'] || '';
      const deviceType = /android/i.test(agent) ? 'Android'
        : /iphone|ipad|ipod/i.test(agent) ? 'iOS'
        : /windows|macintosh|linux/i.test(agent) ? 'Desktop' : 'Other';
      session = await WatchAnalyticsSession.create({
        deviceType,
        playbackSessionId: safeSessionId,
        viewerKey,
        userId: req.account?.id ? String(req.account.id) : '',
        contentType: normalizedType,
        contentId: resolvedContentId,
        contentSlug: resolvedSlug,
        episodeId: resolvedEpisodeId,
        episodeNumber: Number(episodeNumber) || 1,
        watchSeconds: safeDelta,
        durationSeconds: Math.round(safeDuration),
        maxProgressPercent: pct,
        completed: false,
        startedAt: new Date(),
        lastPingAt: new Date(),
      });

      const parentInc = {};
      if (!recentRefreshSession) parentInc.viewsCount = 1;
      if (!hasPriorContentView) parentInc.uniqueViewersCount = 1;
      if (safeDelta > 0) parentInc.watchTimeSeconds = safeDelta;

      if (Object.keys(parentInc).length > 0) {
        await ParentModel.updateOne({ _id: parentDoc._id }, { $inc: parentInc });
      }

      if (resolvedEpisodeId) {
        const epInc = {};
        if (!recentRefreshSession) epInc.viewsCount = 1;
        if (!hasPriorEpisodeView) epInc.uniqueViewersCount = 1;
        if (safeDelta > 0) epInc.watchTimeSeconds = safeDelta;
        if (Object.keys(epInc).length > 0) {
          await Episode.updateOne({ _id: resolvedEpisodeId }, { $inc: epInc });
        }
      }
    } else {
      const parentInc = {};
      const epInc = {};

      if (safeDelta > 0) {
        session.watchSeconds += safeDelta;
        parentInc.watchTimeSeconds = safeDelta;
        epInc.watchTimeSeconds = safeDelta;
      }

      if (safeDuration > 0) {
        session.durationSeconds = Math.max(session.durationSeconds || 0, Math.round(safeDuration));
      }
      if (pct > (session.maxProgressPercent || 0)) {
        session.maxProgressPercent = pct;
      }

      if (eventType === 'replay') {
        session.replayCount = (session.replayCount || 0) + 1;
        parentInc.viewsCount = (parentInc.viewsCount || 0) + 1;
        epInc.viewsCount = (epInc.viewsCount || 0) + 1;
      }

      const meetsCompletion =
        !session.completed &&
        ((pct >= 80 && safeDuration >= 10) ||
          (eventType === 'complete' && (pct >= 75 || session.watchSeconds >= 30)));

      if (meetsCompletion) {
        session.completed = true;
        session.completedAt = new Date();
        parentInc.completedCount = 1;
        epInc.completedCount = 1;
      }

      session.lastPingAt = new Date();
      await session.save();

      if (Object.keys(parentInc).length > 0) {
        await ParentModel.updateOne({ _id: parentDoc._id }, { $inc: parentInc });
      }
      if (resolvedEpisodeId && Object.keys(epInc).length > 0) {
        await Episode.updateOne({ _id: resolvedEpisodeId }, { $inc: epInc });
      }
    }

    res.json({
      ok: true,
      completed: Boolean(session.completed),
      watchSeconds: session.watchSeconds,
      maxProgressPercent: session.maxProgressPercent,
    });
  } catch (err) {
    console.error('Watch track error:', err);
    res.status(500).json({ error: 'Failed to track watch session' });
  }
});

module.exports = router;

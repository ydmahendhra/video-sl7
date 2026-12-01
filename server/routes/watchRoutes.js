const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { hasActivePremium, optionalAuth } = require('../middleware/auth');
const { isValidRumbleUrl, resolveRumbleEmbed } = require('../utils/rumble');
const { serializeSeries } = require('./publicRoutes');

const router = express.Router();

function checkAccess(accessType, account) {
  if (accessType !== 'premium') {
    return { allowed: true };
  }
  if (!account) {
    return {
      allowed: false,
      status: 401,
      reason: 'LOGIN_REQUIRED',
      message: 'Please log in to watch this Premium content.',
    };
  }
  if (!hasActivePremium(account)) {
    return {
      allowed: false,
      status: 403,
      reason: 'PREMIUM_REQUIRED',
      message: 'This episode requires an active Premium subscription.',
    };
  }
  return { allowed: true };
}

/**
 * Builds provider-aware playback payload after access has been authorized.
 */
async function buildPlaybackPayload(doc) {
  const rawUrl = doc.videoUrl || doc.sources?.[0]?.url || '';
  const detectedProvider =
    doc.videoProvider === 'rumble' || isValidRumbleUrl(rawUrl) ? 'rumble' : 'direct';

  if (detectedProvider === 'rumble') {
    let embedUrl = doc.embedUrl || '';
    let embedError = '';

    if (!embedUrl) {
      const resolved = await resolveRumbleEmbed(rawUrl);
      if (resolved.ok) {
        embedUrl = resolved.embedUrl;
        doc.videoProvider = 'rumble';
        doc.videoUrl = rawUrl;
        doc.embedUrl = embedUrl;
        await doc.save().catch(() => {});
      } else {
        embedError = resolved.error || 'This Rumble video may not allow embedding or may be unavailable.';
        console.warn('[Watch API] Rumble playback error', {
          videoProvider: 'rumble',
          originalUrl: rawUrl,
          embedUrl: embedUrl || null,
          playbackError: embedError,
        });
      }
    }

    return {
      videoProvider: 'rumble',
      videoUrl: rawUrl,
      embedUrl: embedUrl || null,
      embedError: embedError || null,
      sources: [],
    };
  }

  return {
    videoProvider: 'direct',
    videoUrl: rawUrl,
    embedUrl: null,
    embedError: null,
    sources: doc.sources || (rawUrl ? [{ quality: '1080p', url: rawUrl }] : []),
  };
}

/**
 * GET /api/watch/movie/:movieId
 * Verifies Free/Premium access for a Movie and returns provider-aware playback info.
 */
router.get('/movie/:movieId', optionalAuth, async (req, res) => {
  try {
    const { Series } = getAdminModels();
    const id = req.params.movieId;
    let movie = await Series.findOne({ slug: id, category: 'Movie' });
    if (!movie && mongoose.Types.ObjectId.isValid(id)) {
      movie = await Series.findOne({ _id: id, category: 'Movie' });
    }

    if (!movie) {
      return res.status(404).json({ error: 'Movie not found' });
    }

    const decision = checkAccess(movie.accessType, req.account);
    if (!decision.allowed) {
      return res.status(decision.status).json({
        allowed: false,
        reason: decision.reason,
        message: decision.message.replace('episode', 'movie'),
        accessType: movie.accessType,
        series: serializeSeries(movie),
      });
    }

    const playback = await buildPlaybackPayload(movie);

    res.json({
      allowed: true,
      accessType: movie.accessType,
      series: serializeSeries(movie),
      episode: {
        id: String(movie._id),
        episodeNumber: 1,
        title: movie.title,
        duration: movie.duration || '1h 45m',
        thumbnail: movie.banner || movie.poster || '',
        accessType: movie.accessType,
        videoProvider: playback.videoProvider,
      },
      ...playback,
    });
  } catch (err) {
    console.error('Watch movie error:', err);
    res.status(500).json({ error: 'Failed to load movie stream' });
  }
});

/**
 * GET /api/watch/:episodeId
 * Verifies Free/Premium access for an Episode and returns provider-aware playback info.
 */
router.get('/:episodeId', optionalAuth, async (req, res) => {
  try {
    const { Series, Episode } = getAdminModels();
    const episodeId = req.params.episodeId;

    if (!mongoose.Types.ObjectId.isValid(episodeId)) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const episode = await Episode.findById(episodeId);
    if (!episode) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const series = await Series.findById(episode.seriesId);
    if (!series) {
      return res.status(404).json({ error: 'Parent series not found' });
    }

    const decision = checkAccess(episode.accessType, req.account);
    if (!decision.allowed) {
      return res.status(decision.status).json({
        allowed: false,
        reason: decision.reason,
        message: decision.message,
        accessType: episode.accessType,
        series: serializeSeries(series),
        episode: {
          id: String(episode._id),
          animeId: episode.animeSlug,
          episodeNumber: episode.episodeNumber,
          title: episode.title,
          duration: episode.duration,
          thumbnail: episode.thumbnail || '',
          accessType: episode.accessType,
          videoProvider: episode.videoProvider || 'direct',
        },
      });
    }

    const playback = await buildPlaybackPayload(episode);

    res.json({
      allowed: true,
      accessType: episode.accessType,
      series: serializeSeries(series),
      episode: {
        id: String(episode._id),
        animeId: episode.animeSlug,
        episodeNumber: episode.episodeNumber,
        title: episode.title,
        duration: episode.duration,
        thumbnail: episode.thumbnail || '',
        accessType: episode.accessType,
        videoProvider: playback.videoProvider,
      },
      ...playback,
    });
  } catch (err) {
    console.error('Watch episode error:', err);
    res.status(500).json({ error: 'Failed to verify episode playback access' });
  }
});

module.exports = router;

const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { hasActivePremium, optionalAuth } = require('../middleware/auth');
const { serializeDonghua, serializeMovie } = require('./publicRoutes');
const {
  resolveYouTubeEmbed,
  resolveRumbleEmbed,
  detectProviderFromUrl,
} = require('../utils/videoProviders');

const router = express.Router();

function isValidObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ''));
}

function checkAccess(accessType, account) {
  if (accessType !== 'premium') {
    return { allowed: true };
  }
  if (!account) {
    return {
      allowed: false,
      status: 401,
      error: 'Premium access required. Please login with a Premium account.',
    };
  }
  if (!hasActivePremium(account)) {
    return {
      allowed: false,
      status: 403,
      error: 'This video is locked for Premium members. Please activate Premium to watch.',
    };
  }
  return { allowed: true };
}

/**
 * Resolves safe playback configuration for a Donghua episode or movie.
 * Supports official YouTube and Rumble embeds (plus legacy direct videos if present).
 */
async function buildPlaybackPayload(doc) {
  const provider =
    doc.videoProvider ||
    detectProviderFromUrl(doc.videoUrl || doc.sources?.[0]?.url) ||
    'youtube';

  if (provider === 'youtube') {
    const resolved = resolveYouTubeEmbed(doc.videoUrl || doc.videoId);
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
      videoUrl: resolved.videoUrl,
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
    return {
      videoProvider: 'rumble',
      videoId: resolved.videoId || doc.videoId || '',
      videoUrl: doc.videoUrl || '',
      embedUrl: resolved.embedUrl,
      sources: [],
      playbackError: null,
    };
  }

  return {
    videoProvider: 'direct',
    videoId: '',
    videoUrl: doc.videoUrl || doc.sources?.[0]?.url || '',
    embedUrl: '',
    sources: doc.sources || [],
    playbackError:
      doc.sources && doc.sources.length > 0
        ? null
        : 'No playable video source available for this item.',
  };
}

/**
 * GET /api/watch/movie/:movieId
 * Protected playback endpoint for Donghua Movies.
 */
router.get('/movie/:movieId', optionalAuth, async (req, res) => {
  try {
    const { DonghuaMovie } = getAdminModels();
    const movieId = req.params.movieId;

    const movie = isValidObjectId(movieId)
      ? await DonghuaMovie.findById(movieId)
      : await DonghuaMovie.findOne({ slug: movieId });

    if (!movie) {
      return res.status(404).json({ error: 'Donghua Movie not found' });
    }

    const accessCheck = checkAccess(movie.accessType || 'free', req.account);
    if (!accessCheck.allowed) {
      return res.status(accessCheck.status).json({
        error: accessCheck.error,
        accessType: movie.accessType || 'free',
        requiresAuth: !req.account,
        requiresPremium: Boolean(req.account),
        movie: serializeMovie(movie),
      });
    }

    const playback = await buildPlaybackPayload(movie);
    res.json({
      allowed: true,
      accessType: movie.accessType || 'free',
      movie: serializeMovie(movie),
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
router.get('/:episodeId', optionalAuth, async (req, res) => {
  try {
    const { Donghua, Episode } = getAdminModels();
    const { episodeId } = req.params;

    if (!isValidObjectId(episodeId)) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }

    const episode = await Episode.findById(episodeId);
    if (!episode) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const donghua = await Donghua.findById(episode.donghuaId);
    if (!donghua) {
      return res.status(404).json({ error: 'Donghua not found' });
    }

    const accessCheck = checkAccess(episode.accessType, req.account);
    if (!accessCheck.allowed) {
      return res.status(accessCheck.status).json({
        error: accessCheck.error,
        accessType: episode.accessType,
        requiresAuth: !req.account,
        requiresPremium: Boolean(req.account),
        donghua: serializeDonghua(donghua),
        episode: {
          id: String(episode._id),
          episodeNumber: episode.episodeNumber,
          title: episode.title,
          duration: episode.duration,
          accessType: episode.accessType,
          videoProvider: episode.videoProvider || 'youtube',
        },
      });
    }

    const playback = await buildPlaybackPayload(episode);
    res.json({
      allowed: true,
      accessType: episode.accessType,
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
        ...playback,
      },
    });
  } catch (err) {
    console.error('Watch episode error:', err);
    res.status(500).json({ error: 'Failed to verify playback access' });
  }
});

module.exports = router;

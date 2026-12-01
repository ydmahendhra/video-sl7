const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');

const router = express.Router();

/**
 * Shapes a Series document for public consumption (omitting raw video sources).
 */
function serializeSeries(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: obj.slug,
    _id: String(obj._id),
    slug: obj.slug,
    title: obj.title,
    altTitle: obj.altTitle || '',
    category: obj.category,
    synopsis: obj.synopsis,
    genres: obj.genres || [],
    releaseYear: obj.releaseYear,
    rating: obj.rating,
    totalEpisodes: obj.totalEpisodes,
    episodeCount: obj.episodeCount,
    status: obj.status,
    subDub: obj.subDub,
    languages: obj.languages || [],
    poster: obj.poster || '',
    banner: obj.banner || '',
    duration: obj.duration || '24m',
    featured: Boolean(obj.featured),
    trending: Boolean(obj.trending),
    popularDonghua: Boolean(obj.popularDonghua),
    accessType: obj.accessType || 'free',
    videoProvider: obj.videoProvider || 'direct',
    videoId: obj.videoId || '',
    updatedAt: obj.updatedAt,
  };
}

/**
 * Shapes an Episode document for public listing (NEVER exposes raw video URLs).
 */
function serializeEpisodeMeta(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    animeId: obj.animeSlug,
    episodeNumber: obj.episodeNumber,
    title: obj.title,
    thumbnail: obj.thumbnail || '',
    duration: obj.duration || '24:00',
    accessType: obj.accessType || 'free',
    videoProvider: obj.videoProvider || 'direct',
    videoId: obj.videoId || '',
    qualityCount: Array.isArray(obj.sources) ? obj.sources.length : 0,
    updatedAt: obj.updatedAt,
  };
}

function buildFilterQuery(queryParams = {}) {
  const filter = {};
  const { category, status, genre, language, featured, trending, popularDonghua } = queryParams;

  if (category && category.toLowerCase() !== 'all') {
    filter.category = new RegExp(`^${category}$`, 'i');
  }
  if (status && status.toLowerCase() !== 'all') {
    filter.status = new RegExp(`^${status}$`, 'i');
  }
  if (genre && genre.toLowerCase() !== 'all') {
    filter.genres = { $regex: new RegExp(`^${genre}$`, 'i') };
  }
  if (language && language.toLowerCase() !== 'all') {
    filter.languages = { $regex: new RegExp(`^${language}$`, 'i') };
  }
  if (featured === 'true') filter.featured = true;
  if (trending === 'true') filter.trending = true;
  if (popularDonghua === 'true') {
    filter.$or = [{ popularDonghua: true }, { category: 'Donghua' }];
  }

  return filter;
}

function getSortOption(sort) {
  if (sort === 'rating') return { rating: -1, updatedAt: -1 };
  if (sort === 'year') return { releaseYear: -1, updatedAt: -1 };
  return { updatedAt: -1 };
}

async function findSeriesByIdentifier(id) {
  const { Series } = getAdminModels();
  let series = await Series.findOne({ slug: id });
  if (!series && mongoose.Types.ObjectId.isValid(id)) {
    series = await Series.findById(id);
  }
  return series;
}

/**
 * GET /api/anime
 */
router.get('/anime', async (req, res) => {
  try {
    const { Series } = getAdminModels();
    const filter = buildFilterQuery(req.query);
    const items = await Series.find(filter).sort(getSortOption(req.query.sort));
    res.json(items.map(serializeSeries));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load catalog' });
  }
});

/**
 * GET /api/anime/:id
 */
router.get('/anime/:id', async (req, res) => {
  try {
    const { Episode } = getAdminModels();
    const series = await findSeriesByIdentifier(req.params.id);
    if (!series) {
      return res.status(404).json({ error: 'Title not found' });
    }

    const episodes = await Episode.find({ seriesId: series._id }).sort({ episodeNumber: 1 });
    res.json({
      ...serializeSeries(series),
      availableEpisodes: episodes.length,
      episodes: episodes.map(serializeEpisodeMeta),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load details' });
  }
});

/**
 * GET /api/donghua
 */
router.get('/donghua', async (req, res) => {
  try {
    const { Series } = getAdminModels();
    const items = await Series.find({ category: 'Donghua' }).sort({ updatedAt: -1 });
    res.json(items.map(serializeSeries));
  } catch {
    res.status(500).json({ error: 'Failed to load Donghua list' });
  }
});

/**
 * GET /api/donghua/:id
 */
router.get('/donghua/:id', async (req, res) => {
  try {
    const { Episode } = getAdminModels();
    const series = await findSeriesByIdentifier(req.params.id);
    if (!series || series.category !== 'Donghua') {
      return res.status(404).json({ error: 'Donghua not found' });
    }
    const episodes = await Episode.find({ seriesId: series._id }).sort({ episodeNumber: 1 });
    res.json({
      ...serializeSeries(series),
      availableEpisodes: episodes.length,
      episodes: episodes.map(serializeEpisodeMeta),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load Donghua details' });
  }
});

/**
 * GET /api/movies
 */
router.get('/movies', async (req, res) => {
  try {
    const { Series } = getAdminModels();
    const items = await Series.find({ category: 'Movie' }).sort({ updatedAt: -1 });
    res.json(items.map(serializeSeries));
  } catch {
    res.status(500).json({ error: 'Failed to load movies' });
  }
});

/**
 * GET /api/movies/:id
 */
router.get('/movies/:id', async (req, res) => {
  try {
    const series = await findSeriesByIdentifier(req.params.id);
    if (!series || series.category !== 'Movie') {
      return res.status(404).json({ error: 'Movie not found' });
    }
    res.json(serializeSeries(series));
  } catch {
    res.status(500).json({ error: 'Failed to load movie details' });
  }
});

/**
 * GET /api/episodes/recent
 */
router.get('/episodes/recent', async (req, res) => {
  try {
    const { Series, Episode } = getAdminModels();
    const recentEps = await Episode.find().sort({ updatedAt: -1 }).limit(12);
    const seriesIds = [...new Set(recentEps.map((e) => String(e.seriesId)))];
    const seriesList = await Series.find({ _id: { $in: seriesIds } });
    const seriesMap = new Map(seriesList.map((s) => [String(s._id), s]));

    const payload = recentEps
      .map((ep) => {
        const parent = seriesMap.get(String(ep.seriesId));
        if (!parent) return null;
        return {
          ...serializeEpisodeMeta(ep),
          animeTitle: parent.title,
          animePoster: parent.poster,
          animeCategory: parent.category,
          animeSubDub: parent.subDub,
          animeStatus: parent.status,
          releaseYear: parent.releaseYear,
        };
      })
      .filter(Boolean);

    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load recent episodes' });
  }
});

/**
 * GET /api/episodes/:animeId
 */
router.get('/episodes/:animeId', async (req, res) => {
  try {
    const { Episode } = getAdminModels();
    const series = await findSeriesByIdentifier(req.params.animeId);
    if (!series) {
      return res.json([]);
    }
    const episodes = await Episode.find({ seriesId: series._id }).sort({ episodeNumber: 1 });
    res.json(episodes.map(serializeEpisodeMeta));
  } catch {
    res.status(500).json({ error: 'Failed to load episodes' });
  }
});

/**
 * GET /api/search?q=
 */
router.get('/search', async (req, res) => {
  try {
    const { Series } = getAdminModels();
    const q = String(req.query.q || '').trim();
    if (!q) {
      const all = await Series.find().sort({ updatedAt: -1 });
      return res.json(all.map(serializeSeries));
    }

    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const results = await Series.find({
      $or: [
        { title: regex },
        { altTitle: regex },
        { category: regex },
        { genres: regex },
        { languages: regex },
        { synopsis: regex },
      ],
    }).sort({ updatedAt: -1 });

    res.json(results.map(serializeSeries));
  } catch {
    res.status(500).json({ error: 'Search failed' });
  }
});

module.exports = {
  router,
  serializeSeries,
  serializeEpisodeMeta,
  findSeriesByIdentifier,
};

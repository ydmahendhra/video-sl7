const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { publicApiCache } = require('../utils/cache');
const { escapeRegex } = require('../middleware/security');

const router = express.Router();
const PUBLIC_CACHE_TTL_MS = 30 * 1000;

function setPublicCacheHeaders(res, maxAgeSec = 15, swrSec = 60) {
  res.set('Cache-Control', `public, max-age=${maxAgeSec}, s-maxage=${maxAgeSec}, stale-while-revalidate=${swrSec}`);
}

function isValidObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ''));
}

function serializeDonghua(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const poster = obj.poster || obj.cover || '/posters/placeholder.svg';
  const cover = obj.cover || poster;
  const banner = obj.banner || cover || poster;
  return {
    id: obj.slug,
    _id: String(obj._id),
    slug: obj.slug,
    title: obj.title,
    altTitle: obj.altTitle || '',
    category: 'Donghua',
    contentType: 'donghua',
    synopsis: obj.description || '',
    description: obj.description || '',
    genres: Array.isArray(obj.genres) ? obj.genres : [],
    releaseYear: obj.releaseYear || new Date().getFullYear(),
    rating: obj.rating || 8.0,
    totalEpisodes: obj.totalEpisodes || 0,
    episodeCount: obj.episodeCount || 0,
    status: obj.status || 'Ongoing',
    subDub: obj.subDub || 'SUB • DUB',
    languages: Array.isArray(obj.languages) ? obj.languages : ['Chinese', 'Tamil'],
    poster,
    cover,
    banner,
    duration: obj.duration || '24m',
    featured: Boolean(obj.featured),
    popular: Boolean(obj.popular),
    createdAt: obj.createdAt,
  };
}

function serializeMovie(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const poster = obj.poster || obj.cover || '/posters/placeholder.svg';
  const cover = obj.cover || poster;
  const banner = obj.banner || cover || poster;
  return {
    id: obj.slug,
    _id: String(obj._id),
    slug: obj.slug,
    title: obj.title,
    altTitle: obj.altTitle || '',
    category: 'Donghua Movie',
    contentType: 'movie',
    synopsis: obj.description || '',
    description: obj.description || '',
    genres: Array.isArray(obj.genres) ? obj.genres : [],
    releaseYear: obj.releaseYear || new Date().getFullYear(),
    rating: obj.rating || 8.0,
    totalEpisodes: 1,
    episodeCount: 1,
    status: 'Completed',
    subDub: obj.subDub || 'SUB • DUB',
    languages: Array.isArray(obj.languages) ? obj.languages : ['Chinese', 'Tamil'],
    poster,
    cover,
    banner,
    duration: obj.duration || '1h 45m',
    accessType: obj.accessType === 'premium' ? 'premium' : 'free',
    coinType: obj.accessType === 'premium' && obj.coinType === 'silver' ? 'silver' : 'gold',
    coinPrice:
      obj.accessType === 'premium' ? Math.max(1, Math.floor(Number(obj.coinPrice) || 10)) : 0,
    videoProvider: obj.videoProvider || 'youtube',
    videoId: obj.videoId || '',
    hasVideo: Boolean(obj.videoUrl || obj.embedUrl || obj.videoId),
    featured: Boolean(obj.featured),
    createdAt: obj.createdAt,
  };
}

function serializeEpisodeMeta(ep) {
  if (!ep) return null;
  const obj = typeof ep.toObject === 'function' ? ep.toObject() : { ...ep };
  return {
    id: String(obj._id),
    _id: String(obj._id),
    donghuaId: String(obj.donghuaId),
    donghuaSlug: obj.donghuaSlug,
    episodeNumber: obj.episodeNumber,
    title: obj.title,
    thumbnail: obj.thumbnail || '',
    duration: obj.duration || '24:00',
    accessType: obj.accessType === 'premium' ? 'premium' : 'free',
    coinType: obj.accessType === 'premium' && obj.coinType === 'silver' ? 'silver' : 'gold',
    coinPrice:
      obj.accessType === 'premium' ? Math.max(1, Math.floor(Number(obj.coinPrice) || 10)) : 0,
    videoProvider: obj.videoProvider || 'youtube',
    createdAt: obj.createdAt,
  };
}

async function findDonghuaByIdentifier(identifier, { lean = false } = {}) {
  const { Donghua } = getAdminModels();
  if (isValidObjectId(identifier)) {
    const q = Donghua.findById(identifier);
    const byId = await (lean ? q.lean() : q);
    if (byId) return byId;
  }
  const q = Donghua.findOne({ slug: identifier });
  return lean ? q.lean() : q;
}

async function findMovieByIdentifier(identifier, { lean = false } = {}) {
  const { DonghuaMovie } = getAdminModels();
  if (isValidObjectId(identifier)) {
    const q = DonghuaMovie.findById(identifier);
    const byId = await (lean ? q.lean() : q);
    if (byId) return byId;
  }
  const q = DonghuaMovie.findOne({ slug: identifier });
  return lean ? q.lean() : q;
}

/**
 * GET /api/branding
 * Returns active site logo URL (latest uploaded 'logo' asset or /logo.png).
 */
router.get('/branding', async (req, res) => {
  try {
    const cached = publicApiCache.get('branding');
    if (cached) {
      setPublicCacheHeaders(res, 60, 300);
      return res.json(cached);
    }
    const { MediaAsset } = getAdminModels();
    const latestLogo = await MediaAsset.findOne({ kind: 'logo' })
      .sort({ createdAt: -1 })
      .select('url')
      .lean();
    const payload = {
      brandName: 'DONGHUA TAMIL',
      logoUrl: latestLogo?.url || '/logo.png',
    };
    publicApiCache.set('branding', payload, 60 * 1000);
    setPublicCacheHeaders(res, 60, 300);
    res.json(payload);
  } catch {
    res.json({
      brandName: 'DONGHUA TAMIL',
      logoUrl: '/logo.png',
    });
  }
});

/**
 * GET /api/home
 * Fast, single-request homepage payload with field projections & caching.
 */
router.get('/home', async (req, res) => {
  try {
    const cached = publicApiCache.get('home_payload');
    if (cached) {
      setPublicCacheHeaders(res, 30, 300);
      return res.json(cached);
    }

    const { Donghua, DonghuaMovie, Episode } = getAdminModels();
    const donghuaCardFields =
      'slug title altTitle description genres releaseYear rating totalEpisodes episodeCount status subDub poster cover banner duration featured popular createdAt';
    const movieCardFields =
      'slug title altTitle description genres releaseYear rating duration subDub accessType coinType coinPrice videoProvider poster cover banner featured createdAt';

    const [
      featuredDonghua,
      featuredMovies,
      popularDonghuaRaw,
      latestDonghuaRaw,
      latestMoviesRaw,
      recentEpisodesRaw,
    ] = await Promise.all([
      Donghua.find({ featured: true })
        .sort({ createdAt: -1 })
        .limit(5)
        .select(donghuaCardFields)
        .lean(),
      DonghuaMovie.find({ featured: true })
        .sort({ createdAt: -1 })
        .limit(3)
        .select(movieCardFields)
        .lean(),
      Donghua.find({ popular: true })
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(donghuaCardFields)
        .lean(),
      Donghua.find()
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(donghuaCardFields)
        .lean(),
      DonghuaMovie.find()
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(movieCardFields)
        .lean(),
      Episode.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('-sources -videoUrl -embedUrl -videoId')
        .lean(),
    ]);

    const featuredCombined = [
      ...featuredDonghua.map(serializeDonghua),
      ...featuredMovies.map(serializeMovie),
    ];
    const heroItems = featuredCombined.length
      ? featuredCombined.slice(0, 5)
      : [...latestDonghuaRaw.map(serializeDonghua), ...latestMoviesRaw.map(serializeMovie)].slice(0, 5);

    const popularDonghua = (popularDonghuaRaw.length ? popularDonghuaRaw : latestDonghuaRaw)
      .slice(0, 6)
      .map(serializeDonghua);

    const movies = latestMoviesRaw.slice(0, 6).map(serializeMovie);

    const donghuaIds = [
      ...new Set(recentEpisodesRaw.map((e) => String(e?.donghuaId || '')).filter(isValidObjectId)),
    ];
    const epDonghuas = donghuaIds.length
      ? await Donghua.find({ _id: { $in: donghuaIds } })
          .select('slug title poster cover')
          .lean()
      : [];
    const donghuaMap = new Map(epDonghuas.map((d) => [String(d._id), serializeDonghua(d)]));

    const recentEpisodes = recentEpisodesRaw
      .map((ep) => {
        const d = donghuaMap.get(String(ep.donghuaId));
        if (!d) return null;
        return {
          ...serializeEpisodeMeta(ep),
          donghuaTitle: d.title,
          donghuaPoster: d.poster,
          donghuaSlug: d.slug,
        };
      })
      .filter(Boolean);

    const payload = {
      heroItems,
      popularDonghua,
      recentEpisodes,
      movies,
    };

    publicApiCache.set('home_payload', payload, 60 * 1000);
    setPublicCacheHeaders(res, 60, 300);
    res.json(payload);
  } catch (err) {
    console.error('Get home payload error:', err);
    res.status(500).json({ error: 'Failed to load homepage data' });
  }
});

/**
 * GET /api/donghua
 */
router.get('/donghua', async (req, res) => {
  try {
    const { Donghua } = getAdminModels();
    const { status, featured, popular, search, page, limit } = req.query;
    const query = {};

    if (status && ['Ongoing', 'Completed'].includes(status)) {
      query.status = status;
    }
    if (featured === 'true') query.featured = true;
    if (popular === 'true') query.popular = true;
    if (search) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [
        { title: regex },
        { altTitle: regex },
        { description: regex },
        { genres: regex },
      ];
    }

    const parsedLimit = limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 24)) : 0;
    const parsedPage = page ? Math.max(1, parseInt(page, 10) || 1) : 1;

    const cacheKey = search
      ? null
      : `donghua:${status || ''}:${featured || ''}:${popular || ''}:${parsedPage}:${parsedLimit}`;
    if (cacheKey) {
      const cached = publicApiCache.get(cacheKey);
      if (cached) {
        setPublicCacheHeaders(res);
        return res.json(cached);
      }
    }

    let q = Donghua.find(query)
      .select(
        'slug title altTitle description genres releaseYear rating totalEpisodes episodeCount status subDub poster cover banner duration featured popular createdAt'
      )
      .sort({ featured: -1, createdAt: -1 });
    if (parsedLimit > 0) {
      q = q.skip((parsedPage - 1) * parsedLimit).limit(parsedLimit);
    }
    const list = await q.lean();
    const payload = list.map(serializeDonghua);
    if (cacheKey) {
      publicApiCache.set(cacheKey, payload, PUBLIC_CACHE_TTL_MS);
      setPublicCacheHeaders(res);
    }
    res.json(payload);
  } catch (err) {
    console.error('Get donghua list error:', err);
    res.status(500).json({ error: 'Failed to load donghua catalog' });
  }
});

/**
 * GET /api/donghua/:id
 */
router.get('/donghua/:id', async (req, res) => {
  try {
    const cacheKey = `donghua_detail:${req.params.id}`;
    const cached = publicApiCache.get(cacheKey);
    if (cached) {
      setPublicCacheHeaders(res);
      return res.json(cached);
    }

    const donghua = await findDonghuaByIdentifier(req.params.id, { lean: true });
    if (!donghua) {
      return res.status(404).json({ error: 'Donghua not found' });
    }
    const { Episode } = getAdminModels();
    const episodes = await Episode.find({ donghuaId: donghua._id })
      .sort({ episodeNumber: 1 })
      .select('-sources -videoUrl -embedUrl -videoId')
      .lean();
    const payload = {
      ...serializeDonghua(donghua),
      episodeCount: episodes.length,
      episodes: episodes.map(serializeEpisodeMeta),
    };
    publicApiCache.set(cacheKey, payload, PUBLIC_CACHE_TTL_MS);
    setPublicCacheHeaders(res);
    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load donghua details' });
  }
});

/**
 * GET /api/movies
 */
router.get('/movies', async (req, res) => {
  try {
    const { DonghuaMovie } = getAdminModels();
    const { featured, search } = req.query;
    const query = {};

    if (featured === 'true') query.featured = true;
    if (search) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [
        { title: regex },
        { altTitle: regex },
        { description: regex },
        { genres: regex },
      ];
    }

    const cacheKey = search ? null : `movies:${featured || ''}`;
    if (cacheKey) {
      const cached = publicApiCache.get(cacheKey);
      if (cached) {
        setPublicCacheHeaders(res);
        return res.json(cached);
      }
    }

    const list = await DonghuaMovie.find(query).sort({ featured: -1, createdAt: -1 }).lean();
    const payload = list.map(serializeMovie);
    if (cacheKey) {
      publicApiCache.set(cacheKey, payload, PUBLIC_CACHE_TTL_MS);
      setPublicCacheHeaders(res);
    }
    res.json(payload);
  } catch (err) {
    console.error('Get donghua movies list error:', err);
    res.status(500).json({ error: 'Failed to load donghua movies catalog' });
  }
});

/**
 * GET /api/movies/:id
 */
router.get('/movies/:id', async (req, res) => {
  try {
    const cacheKey = `movie_detail:${req.params.id}`;
    const cached = publicApiCache.get(cacheKey);
    if (cached) {
      setPublicCacheHeaders(res);
      return res.json(cached);
    }

    const movie = await findMovieByIdentifier(req.params.id, { lean: true });
    if (!movie) {
      return res.status(404).json({ error: 'Donghua Movie not found' });
    }
    const payload = serializeMovie(movie);
    publicApiCache.set(cacheKey, payload, PUBLIC_CACHE_TTL_MS);
    setPublicCacheHeaders(res);
    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load donghua movie details' });
  }
});

/**
 * GET /api/episodes/recent
 */
router.get('/episodes/recent', async (req, res) => {
  try {
    const cached = publicApiCache.get('episodes_recent');
    if (cached) {
      setPublicCacheHeaders(res);
      return res.json(cached);
    }

    const { Donghua, Episode } = getAdminModels();
    const recentEpisodes = await Episode.find()
      .sort({ createdAt: -1 })
      .limit(12)
      .select('-sources -videoUrl -embedUrl -videoId')
      .lean();
    const donghuaIds = [...new Set(recentEpisodes.map((e) => String(e.donghuaId)))];
    const donghuas = await Donghua.find({ _id: { $in: donghuaIds } })
      .select('slug title poster cover')
      .lean();
    const donghuaMap = new Map(donghuas.map((d) => [String(d._id), serializeDonghua(d)]));

    const payload = recentEpisodes
      .map((ep) => {
        const donghua = donghuaMap.get(String(ep.donghuaId));
        if (!donghua) return null;
        return {
          ...serializeEpisodeMeta(ep),
          donghuaTitle: donghua.title,
          donghuaPoster: donghua.poster,
          donghuaSlug: donghua.slug,
        };
      })
      .filter(Boolean);

    publicApiCache.set('episodes_recent', payload, PUBLIC_CACHE_TTL_MS);
    setPublicCacheHeaders(res);
    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load recent episodes' });
  }
});

/**
 * GET /api/episodes/:donghuaId
 */
router.get('/episodes/:donghuaId', async (req, res) => {
  try {
    const cacheKey = `episodes_list:${req.params.donghuaId}`;
    const cached = publicApiCache.get(cacheKey);
    if (cached) {
      setPublicCacheHeaders(res);
      return res.json(cached);
    }

    const donghua = await findDonghuaByIdentifier(req.params.donghuaId, { lean: true });
    if (!donghua) {
      return res.status(404).json({ error: 'Donghua not found' });
    }
    const { Episode } = getAdminModels();
    const episodes = await Episode.find({ donghuaId: donghua._id })
      .sort({ episodeNumber: 1 })
      .select('-sources -videoUrl -embedUrl -videoId')
      .lean();
    const payload = episodes.map(serializeEpisodeMeta);
    publicApiCache.set(cacheKey, payload, PUBLIC_CACHE_TTL_MS);
    setPublicCacheHeaders(res);
    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load episodes' });
  }
});

/**
 * GET /api/search?q=
 */
router.get('/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.json({ donghua: [], movies: [], results: [] });
    }
    const { Donghua, DonghuaMovie } = getAdminModels();
    const regex = new RegExp(escapeRegex(q), 'i');
    const query = {
      $or: [
        { title: regex },
        { altTitle: regex },
        { description: regex },
        { genres: regex },
      ],
    };

    const [donghuas, movies] = await Promise.all([
      Donghua.find(query).sort({ featured: -1, createdAt: -1 }).lean(),
      DonghuaMovie.find(query).sort({ featured: -1, createdAt: -1 }).lean(),
    ]);

    const serializedDonghua = donghuas.map(serializeDonghua);
    const serializedMovies = movies.map(serializeMovie);

    res.json({
      donghua: serializedDonghua,
      movies: serializedMovies,
      results: [...serializedDonghua, ...serializedMovies],
    });
  } catch {
    res.status(500).json({ error: 'Search failed' });
  }
});

module.exports = {
  router,
  serializeDonghua,
  serializeMovie,
  serializeEpisodeMeta,
  findDonghuaByIdentifier,
  findMovieByIdentifier,
};

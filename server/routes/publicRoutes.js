const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { publicApiCache, getOrSetCatalogCache } = require('../utils/cache');
const { escapeRegex } = require('../middleware/security');

const router = express.Router();
const PUBLIC_CACHE_TTL_MS = 60 * 1000;

function setPublicCacheHeaders(res, seconds = 0) {
  // Only anonymous, non-personalized home and branding payloads opt in.
  if (seconds > 0 && !res.get('Set-Cookie')) {
    res.set('Cache-Control', 'public, max-age=0, must-revalidate');
    res.set('Vercel-CDN-Cache-Control', `public, s-maxage=${seconds}, stale-while-revalidate=10`);
    return;
  }
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
}

function isValidObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ''));
}

function serializeDonghua(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const thumbnailImage = obj.thumbnailImage || obj.poster || obj.cover || '';
  const bannerImage = obj.bannerImage || obj.banner || '';
  const poster = thumbnailImage || '/posters/placeholder.svg';
  const cover = thumbnailImage || poster;
  const banner = bannerImage;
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
    thumbnailImage,
    bannerImage,
    poster,
    cover,
    banner,
    duration: obj.duration || '24m',
    featured: Boolean(obj.featured),
    popular: Boolean(obj.popular),
    artistId: obj.artistId || '',
    artistName: obj.artistName || '',
    approvalStatus: obj.approvalStatus || 'approved',
    viewsCount: Math.max(0, Number(obj.viewsCount) || 0),
    uniqueViewersCount: Math.max(0, Number(obj.uniqueViewersCount) || 0),
    completedCount: Math.max(0, Number(obj.completedCount) || 0),
    likesCount: Math.max(0, Number(obj.likesCount) || 0),
    bookmarksCount: Math.max(0, Number(obj.bookmarksCount) || 0),
    createdAt: obj.createdAt,
  };
}

function serializeMovie(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const thumbnailImage = obj.thumbnailImage || obj.poster || obj.cover || '';
  const bannerImage = obj.bannerImage || obj.banner || '';
  const poster = thumbnailImage || '/posters/placeholder.svg';
  const cover = thumbnailImage || poster;
  const banner = bannerImage;
  const partCount = Math.max(0, Number(obj.partCount) || (obj.videoUrl ? 1 : 0));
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
    totalEpisodes: partCount || 1,
    episodeCount: partCount || 1,
    partCount,
    status: 'Completed',
    subDub: obj.subDub || 'SUB • DUB',
    languages: Array.isArray(obj.languages) ? obj.languages : ['Chinese', 'Tamil'],
    thumbnailImage,
    bannerImage,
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
    artistId: obj.artistId || '',
    artistName: obj.artistName || '',
    approvalStatus: obj.approvalStatus || 'approved',
    viewsCount: Math.max(0, Number(obj.viewsCount) || 0),
    uniqueViewersCount: Math.max(0, Number(obj.uniqueViewersCount) || 0),
    completedCount: Math.max(0, Number(obj.completedCount) || 0),
    likesCount: Math.max(0, Number(obj.likesCount) || 0),
    bookmarksCount: Math.max(0, Number(obj.bookmarksCount) || 0),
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
    viewsCount: Math.max(0, Number(obj.viewsCount) || 0),
    uniqueViewersCount: Math.max(0, Number(obj.uniqueViewersCount) || 0),
    completedCount: Math.max(0, Number(obj.completedCount) || 0),
    likesCount: Math.max(0, Number(obj.likesCount) || 0),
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
    const payload = await getOrSetCatalogCache(
      'branding',
      async () => {
        const { MediaAsset } = getAdminModels();
        const latestLogo = await MediaAsset.findOne({ kind: 'logo' })
          .sort({ createdAt: -1 })
          .select('url')
          .lean();
        return {
          brandName: 'DONGHUA TAMIL',
          logoUrl: latestLogo?.url || '/logo.png',
        };
      },
      { ttlMs: 60 * 1000 }
    );
    setPublicCacheHeaders(res, 60);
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
 * Fast, single-request homepage payload with field projections & multi-tier caching.
 */
router.get('/home', async (req, res) => {
  try {
    const payload = await getOrSetCatalogCache(
      'home_payload',
      async () => {
        const { Donghua, DonghuaMovie, Episode } = getAdminModels();
    const donghuaCardFields =
      'slug title altTitle description genres releaseYear rating totalEpisodes episodeCount status subDub poster cover banner thumbnailImage bannerImage duration featured popular createdAt';
    const movieCardFields =
      'slug title altTitle description genres releaseYear rating duration subDub accessType coinType coinPrice videoProvider partCount poster cover banner thumbnailImage bannerImage featured createdAt';

    const approvedFilter = { approvalStatus: { $nin: ['pending', 'rejected'] } };
    const hasBannerFilter = {
      ...approvedFilter,
      $or: [{ bannerImage: { $nin: ['', null] } }, { banner: { $nin: ['', null] } }],
    };

    const [
      featuredDonghua,
      featuredMovies,
      popularDonghuaRaw,
      latestDonghuaRaw,
      latestMoviesRaw,
      recentEpisodesRaw,
    ] = await Promise.all([
      Donghua.find(hasBannerFilter)
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(donghuaCardFields)
        .lean(),
      DonghuaMovie.find(hasBannerFilter)
        .sort({ featured: -1, createdAt: -1 })
        .limit(4)
        .select(movieCardFields)
        .lean(),
      Donghua.find({ ...approvedFilter, popular: true })
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(donghuaCardFields)
        .lean(),
      Donghua.find(approvedFilter)
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(donghuaCardFields)
        .lean(),
      DonghuaMovie.find(approvedFilter)
        .sort({ featured: -1, createdAt: -1 })
        .limit(6)
        .select(movieCardFields)
        .lean(),
      Episode.find(approvedFilter)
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
      ? await Donghua.find({ ...approvedFilter, _id: { $in: donghuaIds } })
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

        return {
          heroItems,
          popularDonghua,
          recentEpisodes,
          movies,
        };
      },
      { ttlMs: 60 * 1000 }
    );

    setPublicCacheHeaders(res, 10);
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
    const query = { approvalStatus: { $nin: ['pending', 'rejected'] } };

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

    const fetchDonghuaList = async () => {
      let q = Donghua.find(query)
        .select(
          'slug title altTitle description genres releaseYear rating totalEpisodes episodeCount status subDub poster cover banner duration featured popular createdAt'
        )
        .sort({ featured: -1, createdAt: -1 });
      if (parsedLimit > 0) {
        q = q.skip((parsedPage - 1) * parsedLimit).limit(parsedLimit);
      }
      const list = await q.lean();
      return list.map(serializeDonghua);
    };

    const payload = cacheKey
      ? await getOrSetCatalogCache(cacheKey, fetchDonghuaList, { ttlMs: PUBLIC_CACHE_TTL_MS })
      : await fetchDonghuaList();

    setPublicCacheHeaders(res);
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
    const payload = await getOrSetCatalogCache(
      cacheKey,
      async () => {
        const donghua = await findDonghuaByIdentifier(req.params.id, { lean: true });
        if (!donghua) {
          return null;
        }
        const { Episode } = getAdminModels();
        const episodes = await Episode.find({ donghuaId: donghua._id })
          .sort({ episodeNumber: 1 })
          .select('-sources -videoUrl -embedUrl -videoId')
          .lean();
        return {
          ...serializeDonghua(donghua),
          episodeCount: episodes.length,
          episodes: episodes.map(serializeEpisodeMeta),
        };
      },
      { ttlMs: PUBLIC_CACHE_TTL_MS }
    );

    if (!payload) {
      setPublicCacheHeaders(res);
      return res.status(404).json({ error: 'Donghua not found' });
    }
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
    const query = { approvalStatus: { $nin: ['pending', 'rejected'] } };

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
    const fetchMoviesList = async () => {
      const list = await DonghuaMovie.find(query).sort({ featured: -1, createdAt: -1 }).lean();
      return list.map(serializeMovie);
    };

    const payload = cacheKey
      ? await getOrSetCatalogCache(cacheKey, fetchMoviesList, { ttlMs: PUBLIC_CACHE_TTL_MS })
      : await fetchMoviesList();

    setPublicCacheHeaders(res);
    res.json(payload);
  } catch (err) {
    console.error('Get donghua movies list error:', err);
    res.status(500).json({ error: 'Failed to load donghua movies catalog' });
  }
});

function serializeMoviePartMeta(part) {
  if (!part) return null;
  const obj = typeof part.toObject === 'function' ? part.toObject() : { ...part };
  return {
    id: String(obj._id),
    _id: String(obj._id),
    movieId: String(obj.movieId),
    movieSlug: obj.movieSlug,
    partNumber: obj.partNumber,
    title: obj.title || `Part ${String(obj.partNumber || 1).padStart(2, '0')}`,
    duration: obj.duration || '25m',
    accessType: obj.accessType === 'premium' ? 'premium' : 'free',
    coinType: obj.accessType === 'premium' && obj.coinType === 'silver' ? 'silver' : 'gold',
    coinPrice:
      obj.accessType === 'premium' ? Math.max(1, Math.floor(Number(obj.coinPrice) || 10)) : 0,
    videoProvider: obj.videoProvider || 'youtube',
    createdAt: obj.createdAt,
  };
}

/**
 * GET /api/movies/:id
 */
router.get('/movies/:id', async (req, res) => {
  try {
    const cacheKey = `movie_detail:${req.params.id}`;
    const payload = await getOrSetCatalogCache(
      cacheKey,
      async () => {
        const movie = await findMovieByIdentifier(req.params.id, { lean: true });
        if (!movie) {
          return null;
        }
        const { MoviePart } = getAdminModels();
        const partsRaw = await MoviePart.find({ movieId: movie._id })
          .sort({ partNumber: 1 })
          .select('-sources -videoUrl -embedUrl -videoId')
          .lean();

        let parts = partsRaw.map(serializeMoviePartMeta);
        if (parts.length === 0 && (movie.videoUrl || movie.embedUrl || movie.videoId)) {
          parts = [
            {
              id: String(movie._id),
              _id: String(movie._id),
              movieId: String(movie._id),
              movieSlug: movie.slug,
              partNumber: 1,
              title: 'Part 01',
              duration: movie.duration || '1h 45m',
              accessType: movie.accessType === 'premium' ? 'premium' : 'free',
              coinType: movie.accessType === 'premium' && movie.coinType === 'silver' ? 'silver' : 'gold',
              coinPrice:
                movie.accessType === 'premium'
                  ? Math.max(1, Math.floor(Number(movie.coinPrice) || 10))
                  : 0,
              videoProvider: movie.videoProvider || 'youtube',
              isLegacyFallback: true,
            },
          ];
        }

        return {
          ...serializeMovie(movie),
          partCount: parts.length,
          parts,
        };
      },
      { ttlMs: PUBLIC_CACHE_TTL_MS }
    );

    if (!payload) {
      setPublicCacheHeaders(res);
      return res.status(404).json({ error: 'Donghua Movie not found' });
    }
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
    const payload = await getOrSetCatalogCache(
      'episodes_recent',
      async () => {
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

        return recentEpisodes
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
      },
      { ttlMs: PUBLIC_CACHE_TTL_MS }
    );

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
    const payload = await getOrSetCatalogCache(
      cacheKey,
      async () => {
        const donghua = await findDonghuaByIdentifier(req.params.donghuaId, { lean: true });
        if (!donghua) {
          return null;
        }
        const { Episode } = getAdminModels();
        const episodes = await Episode.find({ donghuaId: donghua._id })
          .sort({ episodeNumber: 1 })
          .select('-sources -videoUrl -embedUrl -videoId')
          .lean();
        return episodes.map(serializeEpisodeMeta);
      },
      { ttlMs: PUBLIC_CACHE_TTL_MS }
    );

    if (!payload) {
      setPublicCacheHeaders(res);
      return res.status(404).json({ error: 'Donghua not found' });
    }
    setPublicCacheHeaders(res);
    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load episodes' });
  }
});

/**
 * GET /api/top-views?period=today|7d|30d|all&type=all|donghua|movie&limit=10
 * Returns dynamically ranked top-viewed Donghua & Movies from real watch analytics.
 */
router.get('/top-views', async (req, res) => {
  try {
    const period = ['today', '7d', '30d', 'all'].includes(req.query.period)
      ? req.query.period
      : 'all';
    const type = ['all', 'donghua', 'movie'].includes(req.query.type) ? req.query.type : 'all';
    const limit = Math.min(30, Math.max(1, parseInt(req.query.limit, 10) || 10));

    const cacheKey = `top_views:${period}:${type}:${limit}`;
    const payload = await getOrSetCatalogCache(
      cacheKey,
      async () => {
        const { Donghua, DonghuaMovie } = getAdminModels();
        const { getUserModels } = require('../models/userModels');
        const { WatchAnalyticsSession } = getUserModels();
        const approvedFilter = { approvalStatus: { $nin: ['pending', 'rejected'] } };

        let results = [];

        if (period === 'all') {
          const [donghuas, movies] = await Promise.all([
            type === 'movie'
              ? Promise.resolve([])
              : Donghua.find(approvedFilter)
                  .sort({ viewsCount: -1, uniqueViewersCount: -1, likesCount: -1, createdAt: -1 })
                  .limit(limit)
                  .lean(),
            type === 'donghua'
              ? Promise.resolve([])
              : DonghuaMovie.find(approvedFilter)
                  .sort({ viewsCount: -1, uniqueViewersCount: -1, likesCount: -1, createdAt: -1 })
                  .limit(limit)
                  .lean(),
          ]);

          results = [
            ...donghuas.map((d) => ({
              ...serializeDonghua(d),
              contentType: 'donghua',
              periodViews: Math.max(0, Number(d.viewsCount) || 0),
            })),
            ...movies.map((m) => ({
              ...serializeMovie(m),
              contentType: 'movie',
              periodViews: Math.max(0, Number(m.viewsCount) || 0),
            })),
          ]
            .sort((a, b) => b.periodViews - a.periodViews || (b.likesCount || 0) - (a.likesCount || 0))
            .slice(0, limit);
        } else {
          const now = new Date();
          const since =
            period === 'today'
              ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
              : period === '7d'
                ? new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
                : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

          const match = { startedAt: { $gte: since } };
          if (type !== 'all') match.contentType = type;

          const agg = await WatchAnalyticsSession.aggregate([
            { $match: match },
            {
              $group: {
                _id: { contentType: '$contentType', contentId: '$contentId' },
                periodViews: { $sum: { $add: [1, { $ifNull: ['$replayCount', 0] }] } },
                periodWatchSeconds: { $sum: '$watchSeconds' },
                uniqueViewers: { $addToSet: '$viewerKey' },
              },
            },
            { $sort: { periodViews: -1, periodWatchSeconds: -1 } },
            { $limit: limit * 2 },
          ]);

          const dIds = agg.filter((r) => r._id.contentType === 'donghua').map((r) => r._id.contentId);
          const mIds = agg.filter((r) => r._id.contentType === 'movie').map((r) => r._id.contentId);

          const [dDocs, mDocs] = await Promise.all([
            dIds.length ? Donghua.find({ _id: { $in: dIds }, ...approvedFilter }).lean() : [],
            mIds.length ? DonghuaMovie.find({ _id: { $in: mIds }, ...approvedFilter }).lean() : [],
          ]);

          const dMap = new Map(dDocs.map((d) => [String(d._id), serializeDonghua(d)]));
          const mMap = new Map(mDocs.map((m) => [String(m._id), serializeMovie(m)]));

          for (const row of agg) {
            const doc =
              row._id.contentType === 'movie'
                ? mMap.get(String(row._id.contentId))
                : dMap.get(String(row._id.contentId));
            if (!doc) continue;
            results.push({
              ...doc,
              contentType: row._id.contentType,
              periodViews: row.periodViews || 0,
              periodUniqueViewers: Array.isArray(row.uniqueViewers) ? row.uniqueViewers.length : 0,
              periodWatchSeconds: row.periodWatchSeconds || 0,
            });
            if (results.length >= limit) break;
          }

          if (results.length === 0) {
            const [fallbackD, fallbackM] = await Promise.all([
              type === 'movie'
                ? []
                : Donghua.find(approvedFilter).sort({ viewsCount: -1, createdAt: -1 }).limit(limit).lean(),
              type === 'donghua'
                ? []
                : DonghuaMovie.find(approvedFilter).sort({ viewsCount: -1, createdAt: -1 }).limit(limit).lean(),
            ]);
            results = [
              ...fallbackD.map((d) => ({ ...serializeDonghua(d), contentType: 'donghua', periodViews: 0 })),
              ...fallbackM.map((m) => ({ ...serializeMovie(m), contentType: 'movie', periodViews: 0 })),
            ]
              .sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0))
              .slice(0, limit);
          }
        }

        return { period, type, items: results };
      },
      { ttlMs: PUBLIC_CACHE_TTL_MS }
    );

    setPublicCacheHeaders(res);
    res.json(payload);
  } catch (err) {
    console.error('Top views error:', err);
    res.status(500).json({ error: 'Failed to load top views' });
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
      Donghua.find({ ...query, approvalStatus: { $nin: ['pending', 'rejected'] } })
        .sort({ featured: -1, createdAt: -1 })
        .lean(),
      DonghuaMovie.find({ ...query, approvalStatus: { $nin: ['pending', 'rejected'] } })
        .sort({ featured: -1, createdAt: -1 })
        .lean(),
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

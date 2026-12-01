const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireAuth, requireAdmin, sanitizeAccount } = require('../middleware/auth');
const { slugify } = require('../utils/storage');
const { isValidRumbleUrl, resolveRumbleEmbed } = require('../utils/rumble');
const { serializeSeries } = require('./publicRoutes');

const router = express.Router();

// All /api/admin/* endpoints require authentication AND Admin role
router.use(requireAuth, requireAdmin);

const IS_VERCEL = Boolean(process.env.VERCEL);
const BASE_UPLOAD_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'aniverse-uploads') : path.join(__dirname, '..', 'uploads');
const POSTERS_DIR = path.join(BASE_UPLOAD_DIR, 'posters');
const VIDEOS_DIR = path.join(BASE_UPLOAD_DIR, 'videos');
try {
  if (!fs.existsSync(POSTERS_DIR)) fs.mkdirSync(POSTERS_DIR, { recursive: true });
  if (!fs.existsSync(VIDEOS_DIR)) fs.mkdirSync(VIDEOS_DIR, { recursive: true });
} catch {
  // Ignore read-only filesystem errors in serverless environments
}

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']);
const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogg']);

const posterUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, POSTERS_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const base = path
        .basename(file.originalname || 'poster', ext)
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
      cb(null, `${Date.now()}-${base || 'poster'}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (String(file.mimetype || '').startsWith('image/') || ALLOWED_IMAGE_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (.jpg, .png, .webp, .gif, .svg) are allowed'));
    }
  },
});

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, VIDEOS_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.mp4';
      const base = path
        .basename(file.originalname || 'episode', ext)
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
      cb(null, `${Date.now()}-${base || 'episode'}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (String(file.mimetype || '').startsWith('video/') || ALLOWED_VIDEO_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only video files (.mp4, .webm, .mkv, .mov, .m4v, .ogg) are allowed'));
    }
  },
});

function createCustomSvgPoster(slug, title, category = 'Anime') {
  const safeTitle = String(title || 'AniVerse')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .toUpperCase();
  const c2 = category === 'Donghua' ? '#2563EB' : category === 'Movie' ? '#f59e0b' : '#7B2CFF';
  const c3 = category === 'Donghua' ? '#06b6d4' : '#a855f7';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560" width="400" height="560">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="55%" stop-color="#0B0F19"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0.48"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="55%">
      <stop offset="0%" stop-color="${c2}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#0B0F19" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="400" height="560" fill="url(#bg)"/>
  <rect width="400" height="560" fill="url(#glow)"/>
  <circle cx="200" cy="220" r="88" fill="${c2}" fill-opacity="0.16" stroke="${c3}" stroke-opacity="0.5" stroke-width="2.5"/>
  <circle cx="200" cy="220" r="56" fill="none" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2" stroke-dasharray="10 6"/>
  <polygon points="200,155 242,220 200,285 158,220" fill="${c2}" fill-opacity="0.75" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>
  <text x="200" y="365" text-anchor="middle" fill="${c3}" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="4">${category.toUpperCase()}</text>
  <text x="200" y="405" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="22" font-weight="800">${safeTitle.slice(0, 22)}</text>
</svg>`;

  if (IS_VERCEL) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  const filename = `${slugify(slug || title)}.svg`;
  fs.writeFileSync(path.join(POSTERS_DIR, filename), svg, 'utf8');
  return `/uploads/posters/${filename}`;
}

function parseListField(val, fallback) {
  if (val === undefined) return fallback;
  const arr = Array.isArray(val)
    ? val
    : String(val)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
  return arr.length ? arr : fallback;
}

function normalizeSources(body) {
  if (Array.isArray(body.sources) && body.sources.length > 0) {
    return body.sources
      .filter((s) => s && s.url && String(s.url).trim())
      .map((s) => ({
        quality: String(s.quality || 'HD').trim(),
        url: String(s.url).trim(),
      }));
  }
  if (body.videoUrl && String(body.videoUrl).trim()) {
    return [
      {
        quality: String(body.quality || '1080p').trim(),
        url: String(body.videoUrl).trim(),
      },
    ];
  }
  return [];
}

/**
 * Validates and normalizes videoProvider ('direct' | 'rumble'), videoUrl, embedUrl, and sources.
 */
async function processVideoFields(body) {
  const sources = normalizeSources(body);
  const rawUrl = String(body.videoUrl || sources[0]?.url || '').trim();
  const requestedProvider =
    body.videoProvider === 'rumble' || body.videoProvider === 'direct'
      ? body.videoProvider
      : isValidRumbleUrl(rawUrl)
        ? 'rumble'
        : 'direct';

  if (requestedProvider === 'rumble') {
    if (!isValidRumbleUrl(rawUrl)) {
      return {
        ok: false,
        error: 'Invalid Rumble video URL. Please enter a valid Rumble video URL.',
      };
    }

    const resolved = await resolveRumbleEmbed(rawUrl);
    return {
      ok: true,
      videoProvider: 'rumble',
      videoUrl: rawUrl,
      embedUrl: resolved.ok ? resolved.embedUrl : '',
      thumbnailHint: resolved.ok ? resolved.thumbnailUrl : '',
      sources: [{ quality: 'Rumble', url: rawUrl }],
    };
  }

  if (sources.length === 0) {
    return {
      ok: false,
      error: 'At least one authorized video URL is required',
    };
  }

  return {
    ok: true,
    videoProvider: 'direct',
    videoUrl: sources[0].url,
    embedUrl: '',
    thumbnailHint: '',
    sources,
  };
}

async function syncSeriesEpisodeCount(seriesId) {
  const { Series, Episode } = getAdminModels();
  const episodes = await Episode.find({ seriesId });
  const maxEpNum = episodes.reduce((m, ep) => Math.max(m, Number(ep.episodeNumber) || 0), 0);
  await Series.findByIdAndUpdate(seriesId, {
    episodeCount: Math.max(episodes.length, maxEpNum),
    updatedAt: new Date(),
  });
}

async function findSeries(id) {
  const { Series } = getAdminModels();
  let doc = await Series.findOne({ slug: id });
  if (!doc && mongoose.Types.ObjectId.isValid(id)) {
    doc = await Series.findById(id);
  }
  return doc;
}

/* ---------------- Media Upload & Lookup ---------------- */

router.post('/upload-poster', (req, res) => {
  if (IS_VERCEL) {
    return res.status(400).json({
      error:
        'Local file uploads do not persist on Vercel serverless. Please paste an image URL or use "Find Poster by Title".',
    });
  }
  posterUpload.single('image')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Image upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No image file was uploaded' });
    res.status(201).json({
      url: `/uploads/posters/${req.file.filename}`,
      filename: req.file.filename,
    });
  });
});

router.post('/upload-video', (req, res) => {
  if (IS_VERCEL) {
    return res.status(400).json({
      error:
        'Direct PC video upload is disabled on Vercel serverless. Please use Rumble or an authorized external video URL.',
    });
  }
  videoUpload.single('video')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Video upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No video file was uploaded' });
    res.status(201).json({
      url: `/uploads/videos/${req.file.filename}`,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
    });
  });
});

router.get('/lookup', async (req, res) => {
  const title = String(req.query.title || '').trim();
  const category = String(req.query.category || 'Anime').trim();
  if (!title) return res.status(400).json({ error: 'Title query is required' });

  try {
    const gqlQuery = `
      query ($search: String, $countryOfOrigin: CountryCode) {
        Media(search: $search, type: ANIME, countryOfOrigin: $countryOfOrigin, sort: SEARCH_MATCH) {
          title { romaji english native }
          description(asHtml: false)
          genres
          episodes
          averageScore
          status
          seasonYear
          startDate { year }
          coverImage { extraLarge large }
          bannerImage
        }
      }
    `;

    const variables = {
      search: title,
      ...(category.toLowerCase() === 'donghua' ? { countryOfOrigin: 'CN' } : {}),
    };

    const response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gqlQuery, variables }),
      signal: AbortSignal.timeout(8000),
    });

    if (response.ok) {
      const json = await response.json();
      let media = json?.data?.Media;
      if (!media && variables.countryOfOrigin) {
        const retryRes = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gqlQuery, variables: { search: title } }),
          signal: AbortSignal.timeout(8000),
        });
        if (retryRes.ok) {
          media = (await retryRes.json())?.data?.Media;
        }
      }

      if (media?.coverImage) {
        const poster = media.coverImage.extraLarge || media.coverImage.large || '';
        return res.json({
          found: true,
          source: 'anilist',
          poster,
          banner: media.bannerImage || poster,
          altTitle: media.title?.native || media.title?.romaji || '',
          synopsis: String(media.description || '')
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<[^>]+>/g, '')
            .trim(),
          genres: Array.isArray(media.genres) ? media.genres.slice(0, 4) : [],
          releaseYear: media.seasonYear || media.startDate?.year || undefined,
          totalEpisodes: media.episodes || undefined,
          rating: media.averageScore ? Number((media.averageScore / 10).toFixed(1)) : undefined,
          status: media.status === 'FINISHED' ? 'Completed' : 'Ongoing',
        });
      }
    }
  } catch {
    // Fallback below
  }

  const generatedUrl = createCustomSvgPoster(title, title, category);
  res.json({
    found: false,
    source: 'generated',
    poster: generatedUrl,
    banner: generatedUrl,
  });
});

/* ---------------- Series / Anime / Donghua / Movie CRUD ---------------- */

async function createSeriesHandler(req, res, forcedCategory) {
  try {
    const body = req.body || {};
    if (!body.title || !String(body.title).trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const { Series } = getAdminModels();
    const category = forcedCategory || body.category || 'Anime';

    let slug = body.id ? slugify(body.id) : slugify(body.title);
    if (await Series.exists({ slug })) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const rawPoster = String(body.poster || '').trim();
    const poster = rawPoster || createCustomSvgPoster(slug, body.title, category);
    const banner = String(body.banner || '').trim() || poster;

    let sources = [];
    let videoProvider = 'direct';
    let videoUrl = '';
    let embedUrl = '';

    if (category === 'Movie') {
      const processed = await processVideoFields(body);
      if (!processed.ok) {
        return res.status(400).json({ error: processed.error });
      }
      videoProvider = processed.videoProvider;
      videoUrl = processed.videoUrl;
      embedUrl = processed.embedUrl;
      sources = processed.sources;
    }

    const accessType =
      body.accessType === 'premium' || body.accessType === 'free' ? body.accessType : 'free';

    const created = await Series.create({
      slug,
      title: String(body.title).trim(),
      altTitle: String(body.altTitle || '').trim(),
      category,
      synopsis: String(body.synopsis || 'No synopsis available yet.').trim(),
      genres: parseListField(body.genres, ['Action']),
      releaseYear: Number(body.releaseYear) || new Date().getFullYear(),
      rating: Number(body.rating) || 8.5,
      totalEpisodes: category === 'Movie' ? 1 : Number(body.totalEpisodes) || 12,
      episodeCount: category === 'Movie' ? 1 : Number(body.episodeCount) || 0,
      status: body.status === 'Completed' ? 'Completed' : 'Ongoing',
      subDub: String(body.subDub || 'SUB').trim(),
      languages: parseListField(body.languages, ['Japanese']),
      poster,
      banner,
      duration: String(body.duration || (category === 'Movie' ? '1h 45m' : '24m')).trim(),
      featured: Boolean(body.featured),
      trending: Boolean(body.trending),
      popularDonghua: Boolean(body.popularDonghua) || category === 'Donghua',
      accessType,
      videoProvider,
      videoUrl,
      embedUrl,
      sources,
    });

    res.status(201).json({
      ...serializeSeries(created),
      videoProvider: created.videoProvider,
      videoUrl: created.videoUrl,
      sources: created.sources,
    });
  } catch (err) {
    console.error('Create series error:', err);
    res.status(500).json({ error: 'Failed to create title' });
  }
}

async function updateSeriesHandler(req, res, forcedCategory) {
  try {
    const existing = await findSeries(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Title not found' });

    const body = req.body || {};
    const category = forcedCategory || body.category || existing.category;
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    const rawPoster = body.poster !== undefined ? String(body.poster).trim() : existing.poster;
    const poster = rawPoster || createCustomSvgPoster(existing.slug, title, category);
    const banner =
      body.banner !== undefined ? String(body.banner).trim() || poster : existing.banner || poster;

    existing.title = title;
    existing.altTitle = body.altTitle !== undefined ? String(body.altTitle).trim() : existing.altTitle;
    existing.category = category;
    existing.synopsis = body.synopsis !== undefined ? String(body.synopsis).trim() : existing.synopsis;
    existing.genres = parseListField(body.genres, existing.genres);
    existing.languages = parseListField(body.languages, existing.languages);
    existing.releaseYear =
      body.releaseYear !== undefined ? Number(body.releaseYear) : existing.releaseYear;
    existing.rating = body.rating !== undefined ? Number(body.rating) : existing.rating;
    existing.totalEpisodes =
      body.totalEpisodes !== undefined ? Number(body.totalEpisodes) : existing.totalEpisodes;
    existing.episodeCount =
      body.episodeCount !== undefined ? Number(body.episodeCount) : existing.episodeCount;
    existing.status = body.status || existing.status;
    existing.subDub = body.subDub !== undefined ? String(body.subDub).trim() : existing.subDub;
    existing.poster = poster;
    existing.banner = banner;
    existing.duration = body.duration !== undefined ? String(body.duration).trim() : existing.duration;
    if (body.featured !== undefined) existing.featured = Boolean(body.featured);
    if (body.trending !== undefined) existing.trending = Boolean(body.trending);
    if (body.popularDonghua !== undefined) existing.popularDonghua = Boolean(body.popularDonghua);
    if (body.accessType === 'free' || body.accessType === 'premium') {
      existing.accessType = body.accessType;
    }
    if (
      body.videoProvider !== undefined ||
      body.sources !== undefined ||
      body.videoUrl !== undefined
    ) {
      if (category === 'Movie') {
        const processed = await processVideoFields(body);
        if (!processed.ok) {
          return res.status(400).json({ error: processed.error });
        }
        existing.videoProvider = processed.videoProvider;
        existing.videoUrl = processed.videoUrl;
        existing.embedUrl = processed.embedUrl;
        existing.sources = processed.sources;
      }
    }

    await existing.save();
    res.json({
      ...serializeSeries(existing),
      videoProvider: existing.videoProvider,
      videoUrl: existing.videoUrl,
      sources: existing.sources,
    });
  } catch (err) {
    console.error('Update series error:', err);
    res.status(500).json({ error: 'Failed to update title' });
  }
}

async function deleteSeriesHandler(req, res) {
  try {
    const existing = await findSeries(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Title not found' });

    const { Series, Episode } = getAdminModels();
    await Episode.deleteMany({ seriesId: existing._id });
    await Series.deleteOne({ _id: existing._id });

    res.json({ message: 'Title and its episodes deleted successfully', id: existing.slug });
  } catch (err) {
    console.error('Delete series error:', err);
    res.status(500).json({ error: 'Failed to delete title' });
  }
}

router.get('/series/:id', async (req, res) => {
  const existing = await findSeries(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Title not found' });
  res.json({
    ...serializeSeries(existing),
    videoProvider: existing.videoProvider || 'direct',
    videoUrl: existing.videoUrl || existing.sources?.[0]?.url || '',
    sources: existing.sources || [],
  });
});

// Anime routes
router.post('/anime', (req, res) => createSeriesHandler(req, res));
router.put('/anime/:id', (req, res) => updateSeriesHandler(req, res));
router.delete('/anime/:id', deleteSeriesHandler);

// Donghua routes
router.post('/donghua', (req, res) => createSeriesHandler(req, res, 'Donghua'));
router.put('/donghua/:id', (req, res) => updateSeriesHandler(req, res, 'Donghua'));
router.delete('/donghua/:id', deleteSeriesHandler);

// Movie routes
router.post('/movies', (req, res) => createSeriesHandler(req, res, 'Movie'));
router.put('/movies/:id', (req, res) => updateSeriesHandler(req, res, 'Movie'));
router.delete('/movies/:id', deleteSeriesHandler);

/* ---------------- Episode CRUD ---------------- */

router.get('/episodes/:animeId', async (req, res) => {
  try {
    const series = await findSeries(req.params.animeId);
    if (!series) return res.json([]);
    const { Episode } = getAdminModels();
    const list = await Episode.find({ seriesId: series._id }).sort({ episodeNumber: 1 });
    res.json(
      list.map((ep) => ({
        id: String(ep._id),
        animeId: ep.animeSlug,
        episodeNumber: ep.episodeNumber,
        title: ep.title,
        thumbnail: ep.thumbnail || '',
        duration: ep.duration || '24:00',
        accessType: ep.accessType || 'free',
        videoProvider: ep.videoProvider || 'direct',
        videoUrl: ep.videoUrl || ep.sources?.[0]?.url || '',
        embedUrl: ep.embedUrl || '',
        sources: ep.sources || [],
        updatedAt: ep.updatedAt,
      }))
    );
  } catch {
    res.status(500).json({ error: 'Failed to load episodes for editing' });
  }
});

router.post('/episodes', async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.animeId) return res.status(400).json({ error: 'animeId is required' });

    const series = await findSeries(body.animeId);
    if (!series) return res.status(404).json({ error: 'Parent Anime/Donghua not found' });

    const processed = await processVideoFields(body);
    if (!processed.ok) {
      return res.status(400).json({ error: processed.error });
    }

    const { Episode } = getAdminModels();
    const episodeNumber = Number(body.episodeNumber) || 1;
    const accessType =
      body.accessType === 'premium' || body.accessType === 'free' ? body.accessType : 'free';

    const created = await Episode.create({
      seriesId: series._id,
      animeSlug: series.slug,
      episodeNumber,
      title: String(body.title || `Episode ${episodeNumber}`).trim(),
      thumbnail: String(body.thumbnail || processed.thumbnailHint || '').trim(),
      duration: String(body.duration || '24:00').trim(),
      accessType,
      videoProvider: processed.videoProvider,
      videoUrl: processed.videoUrl,
      embedUrl: processed.embedUrl,
      sources: processed.sources,
    });

    await syncSeriesEpisodeCount(series._id);

    res.status(201).json({
      id: String(created._id),
      animeId: created.animeSlug,
      episodeNumber: created.episodeNumber,
      title: created.title,
      thumbnail: created.thumbnail,
      duration: created.duration,
      accessType: created.accessType,
      videoProvider: created.videoProvider,
      videoUrl: created.videoUrl,
      embedUrl: created.embedUrl,
      sources: created.sources,
      updatedAt: created.updatedAt,
    });
  } catch (err) {
    console.error('Create episode error:', err);
    res.status(500).json({ error: 'Failed to create episode' });
  }
});

router.put('/episodes/:id', async (req, res) => {
  try {
    const { Episode } = getAdminModels();
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const ep = await Episode.findById(id);
    if (!ep) return res.status(404).json({ error: 'Episode not found' });

    const body = req.body || {};
    if (body.episodeNumber !== undefined) ep.episodeNumber = Number(body.episodeNumber);
    if (body.title !== undefined) ep.title = String(body.title).trim();
    if (body.thumbnail !== undefined) ep.thumbnail = String(body.thumbnail).trim();
    if (body.duration !== undefined) ep.duration = String(body.duration).trim();
    if (body.accessType === 'free' || body.accessType === 'premium') {
      ep.accessType = body.accessType;
    }
    if (
      body.videoProvider !== undefined ||
      body.sources !== undefined ||
      body.videoUrl !== undefined
    ) {
      const processed = await processVideoFields(body);
      if (!processed.ok) {
        return res.status(400).json({ error: processed.error });
      }
      ep.videoProvider = processed.videoProvider;
      ep.videoUrl = processed.videoUrl;
      ep.embedUrl = processed.embedUrl;
      ep.sources = processed.sources;
      if (!ep.thumbnail && processed.thumbnailHint) {
        ep.thumbnail = processed.thumbnailHint;
      }
    }

    await ep.save();
    await syncSeriesEpisodeCount(ep.seriesId);

    res.json({
      id: String(ep._id),
      animeId: ep.animeSlug,
      episodeNumber: ep.episodeNumber,
      title: ep.title,
      thumbnail: ep.thumbnail,
      duration: ep.duration,
      accessType: ep.accessType,
      videoProvider: ep.videoProvider,
      videoUrl: ep.videoUrl,
      embedUrl: ep.embedUrl,
      sources: ep.sources,
      updatedAt: ep.updatedAt,
    });
  } catch (err) {
    console.error('Update episode error:', err);
    res.status(500).json({ error: 'Failed to update episode' });
  }
});

router.delete('/episodes/:id', async (req, res) => {
  try {
    const { Episode } = getAdminModels();
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const ep = await Episode.findById(id);
    if (!ep) return res.status(404).json({ error: 'Episode not found' });

    await Episode.deleteOne({ _id: ep._id });
    await syncSeriesEpisodeCount(ep.seriesId);

    res.json({ message: 'Episode deleted successfully', id });
  } catch {
    res.status(500).json({ error: 'Failed to delete episode' });
  }
});

/* ---------------- Admin Users & Subscription Management ---------------- */

router.get('/users', async (req, res) => {
  try {
    const { User } = getUserModels();
    const users = await User.find().sort({ createdAt: -1 });
    res.json(users.map(sanitizeAccount));
  } catch {
    res.status(500).json({ error: 'Failed to load users' });
  }
});

router.put('/users/:id/subscription', async (req, res) => {
  try {
    const { User, Subscription } = getUserModels();
    const userId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(404).json({ error: 'User not found' });
    }

    const enable = Boolean(req.body?.premiumStatus);
    const days = Math.max(1, Number(req.body?.days) || 30);

    let update = {
      premiumStatus: false,
      subscriptionStart: null,
      subscriptionEnd: null,
    };

    if (enable) {
      const startDate = new Date();
      const endDate = new Date(startDate.getTime() + days * 24 * 60 * 60 * 1000);
      update = {
        premiumStatus: true,
        subscriptionStart: startDate,
        subscriptionEnd: endDate,
      };
      await Subscription.create({
        userId,
        planName: 'Admin Granted Premium',
        status: 'active',
        startDate,
        endDate,
      });
    }

    const updated = await User.findByIdAndUpdate(userId, update, { new: true });
    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json({ user: sanitizeAccount(updated) });
  } catch (err) {
    console.error('Admin update subscription error:', err);
    res.status(500).json({ error: 'Failed to update user subscription' });
  }
});

router.delete('/users/:id', async (req, res) => {
  try {
    const { User, WatchHistory, Subscription } = getUserModels();
    const userId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(404).json({ error: 'User not found' });
    }

    const existing = await User.findById(userId);
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    await Promise.all([
      WatchHistory.deleteMany({ userId }),
      Subscription.deleteMany({ userId }),
      User.deleteOne({ _id: userId }),
    ]);

    res.json({ message: 'User deleted successfully', id: userId });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

module.exports = router;

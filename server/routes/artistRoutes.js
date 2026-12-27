const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireArtist } = require('../middleware/auth');
const { csrfOriginGuard } = require('../middleware/security');
const { invalidateCatalogCache } = require('../utils/cache');
const { detectProviderFromUrl, resolveYouTubeEmbed, resolveRumbleEmbed } = require('../utils/videoProviders');

const router = express.Router();

router.use(csrfOriginGuard);
router.use(requireArtist);

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function resolveVideoFields(body) {
  const videoUrl = String(body?.videoUrl || '').trim();
  const provider = body?.videoProvider || detectProviderFromUrl(videoUrl) || 'youtube';
  if (provider === 'youtube' && videoUrl) {
    const resolved = await resolveYouTubeEmbed(videoUrl, body?.embedUrl || '', true);
    if (resolved.ok) {
      return {
        videoProvider: 'youtube',
        videoId: resolved.videoId,
        videoUrl: resolved.videoUrl,
        embedUrl: resolved.embedUrl,
      };
    }
  }
  if (provider === 'rumble' && videoUrl) {
    const resolved = await resolveRumbleEmbed(videoUrl, body?.embedUrl || '');
    if (resolved.ok) {
      return {
        videoProvider: 'rumble',
        videoId: resolved.videoId || '',
        videoUrl: resolved.videoUrl || videoUrl,
        embedUrl: resolved.embedUrl || '',
      };
    }
  }
  return {
    videoProvider: provider,
    videoId: String(body?.videoId || '').trim(),
    videoUrl,
    embedUrl: String(body?.embedUrl || '').trim(),
  };
}

/**
 * GET /api/artist/dashboard
 * Returns only this artist's own content, episodes, analytics, and comments.
 */
router.get('/dashboard', async (req, res) => {
  try {
    const artistId = String(req.account.id);
    const { Donghua, DonghuaMovie, Episode } = getAdminModels();
    const { Comment } = getUserModels();

    const [donghuas, movies, episodes] = await Promise.all([
      Donghua.find({ artistId }).sort({ createdAt: -1 }).lean(),
      DonghuaMovie.find({ artistId }).sort({ createdAt: -1 }).lean(),
      Episode.find({ artistId }).sort({ createdAt: -1 }).lean(),
    ]);

    const contentSlugs = [
      ...donghuas.map((d) => d.slug),
      ...movies.map((m) => m.slug),
    ].filter(Boolean);

    const recentComments = contentSlugs.length
      ? await Comment.find({ targetId: { $in: contentSlugs } })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean()
      : [];

    const allContent = [...donghuas, ...movies];
    const totals = allContent.reduce(
      (acc, item) => {
        acc.totalViews += Number(item.viewsCount) || 0;
        acc.totalUniqueViewers += Number(item.uniqueViewersCount) || 0;
        acc.totalCompleted += Number(item.completedCount) || 0;
        acc.totalWatchTimeSeconds += Number(item.watchTimeSeconds) || 0;
        acc.totalLikes += Number(item.likesCount) || 0;
        acc.totalBookmarks += Number(item.bookmarksCount) || 0;
        if (item.approvalStatus === 'pending') acc.pendingCount += 1;
        else if (item.approvalStatus === 'rejected') acc.rejectedCount += 1;
        else acc.approvedCount += 1;
        return acc;
      },
      {
        totalContent: allContent.length,
        totalEpisodes: episodes.length,
        approvedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
        totalViews: 0,
        totalUniqueViewers: 0,
        totalCompleted: 0,
        totalWatchTimeSeconds: 0,
        totalLikes: 0,
        totalBookmarks: 0,
        totalComments: recentComments.length,
      }
    );

    res.json({
      artist: {
        id: artistId,
        displayName: req.account.displayName,
        artistName: req.account.artistProfile?.artistName || req.account.displayName,
        bio: req.account.artistProfile?.bio || '',
        portfolioUrl: req.account.artistProfile?.portfolioUrl || '',
        suspended: Boolean(req.account.artistSuspended),
      },
      totals,
      donghuas,
      movies,
      episodes,
      recentComments,
    });
  } catch (err) {
    console.error('Artist dashboard error:', err);
    res.status(500).json({ error: 'Failed to load artist dashboard' });
  }
});

/**
 * POST /api/artist/donghua
 */
router.post('/donghua', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const { Donghua } = getAdminModels();
    const baseSlug = slugify(req.body?.slug || title) || `donghua-${Date.now()}`;
    const exists = await Donghua.exists({ slug: baseSlug });
    const slug = exists ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    const genres = Array.isArray(req.body?.genres)
      ? req.body.genres.map((g) => String(g).trim()).filter(Boolean)
      : String(req.body?.genres || '')
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean);

    const created = await Donghua.create({
      slug,
      title,
      altTitle: String(req.body?.altTitle || '').trim(),
      description: String(req.body?.description || '').trim(),
      genres,
      releaseYear: Number(req.body?.releaseYear) || new Date().getFullYear(),
      status: ['Ongoing', 'Completed'].includes(req.body?.status) ? req.body.status : 'Ongoing',
      subDub: String(req.body?.subDub || 'Tamil').trim(),
      poster: String(req.body?.poster || '').trim(),
      cover: String(req.body?.cover || req.body?.poster || '').trim(),
      artistId: String(req.account.id),
      artistName: req.account.artistProfile?.artistName || req.account.displayName || 'Artist',
      approvalStatus: 'pending',
    });

    res.status(201).json(created);
  } catch (err) {
    console.error('Artist create donghua error:', err);
    res.status(500).json({ error: 'Failed to submit Donghua series' });
  }
});

/**
 * PUT /api/artist/donghua/:id
 */
router.put('/donghua/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    const { Donghua } = getAdminModels();
    const doc = await Donghua.findOne({ _id: req.params.id, artistId: String(req.account.id) });
    if (!doc) return res.status(404).json({ error: 'Donghua not found or not owned by you' });

    if (req.body?.title) doc.title = String(req.body.title).trim();
    if (req.body?.description !== undefined) doc.description = String(req.body.description).trim();
    if (req.body?.poster !== undefined) doc.poster = String(req.body.poster).trim();
    if (req.body?.cover !== undefined) doc.cover = String(req.body.cover).trim();
    if (req.body?.status && ['Ongoing', 'Completed'].includes(req.body.status)) {
      doc.status = req.body.status;
    }
    if (req.body?.genres !== undefined) {
      doc.genres = Array.isArray(req.body.genres)
        ? req.body.genres
        : String(req.body.genres)
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean);
    }
    await doc.save();
    await invalidateCatalogCache();
    res.json(doc);
  } catch {
    res.status(500).json({ error: 'Failed to update Donghua' });
  }
});

/**
 * DELETE /api/artist/donghua/:id
 */
router.delete('/donghua/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    const { Donghua, Episode } = getAdminModels();
    const { WatchHistory } = getUserModels();
    const deleted = await Donghua.findOneAndDelete({
      _id: req.params.id,
      artistId: String(req.account.id),
    });
    if (!deleted) return res.status(404).json({ error: 'Donghua not found or not owned by you' });
    await Promise.all([
      Episode.deleteMany({ donghuaId: deleted._id, artistId: String(req.account.id) }),
      WatchHistory.deleteMany({ contentId: { $in: [deleted.slug, String(deleted._id)] } }),
    ]);
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete Donghua' });
  }
});

/**
 * POST /api/artist/episodes
 */
router.post('/episodes', async (req, res) => {
  try {
    const { donghuaId, episodeNumber, title, duration, accessType, coinType, coinPrice, thumbnail } =
      req.body || {};
    if (!mongoose.Types.ObjectId.isValid(String(donghuaId || ''))) {
      return res.status(400).json({ error: 'Valid donghuaId is required' });
    }
    const { Donghua, Episode } = getAdminModels();
    const parent = await Donghua.findOne({ _id: donghuaId, artistId: String(req.account.id) });
    if (!parent) return res.status(404).json({ error: 'Parent Donghua not found or not owned by you' });

    const videoFields = await resolveVideoFields(req.body);
    const created = await Episode.create({
      donghuaId: parent._id,
      donghuaSlug: parent.slug,
      episodeNumber: Math.max(1, Number(episodeNumber) || 1),
      title: String(title || `Episode ${episodeNumber || 1}`).trim(),
      duration: String(duration || '20 min').trim(),
      thumbnail: String(thumbnail || parent.poster || '').trim(),
      accessType: accessType === 'premium' ? 'premium' : 'free',
      coinType: coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: accessType === 'premium' ? Math.max(1, Number(coinPrice) || 10) : 0,
      ...videoFields,
      artistId: String(req.account.id),
      approvalStatus: parent.approvalStatus === 'approved' ? 'approved' : 'pending',
    });

    const epCount = await Episode.countDocuments({ donghuaId: parent._id });
    parent.episodeCount = epCount;
    await parent.save();
    await invalidateCatalogCache();
    res.status(201).json(created);
  } catch (err) {
    console.error('Artist create episode error:', err);
    res.status(500).json({ error: 'Failed to create episode' });
  }
});

/**
 * DELETE /api/artist/episodes/:id
 */
router.delete('/episodes/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    const { Donghua, Episode } = getAdminModels();
    const { WatchHistory } = getUserModels();
    const deleted = await Episode.findOneAndDelete({
      _id: req.params.id,
      artistId: String(req.account.id),
    });
    if (!deleted) return res.status(404).json({ error: 'Episode not found or not owned by you' });
    const count = await Episode.countDocuments({ donghuaId: deleted.donghuaId });
    await Promise.all([
      Donghua.updateOne({ _id: deleted.donghuaId }, { $set: { episodeCount: count } }),
      WatchHistory.deleteMany({
        contentId: { $in: [deleted.donghuaSlug, String(deleted.donghuaId)] },
        episodeNumber: deleted.episodeNumber,
      }),
    ]);
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete episode' });
  }
});

/**
 * POST /api/artist/movies
 */
router.post('/movies', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Title is required' });
    const videoFields = await resolveVideoFields(req.body);
    if (!videoFields.videoUrl) {
      return res.status(400).json({ error: 'Video URL is required' });
    }

    const { DonghuaMovie } = getAdminModels();
    const baseSlug = slugify(req.body?.slug || title) || `movie-${Date.now()}`;
    const exists = await DonghuaMovie.exists({ slug: baseSlug });
    const slug = exists ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    const genres = Array.isArray(req.body?.genres)
      ? req.body.genres.map((g) => String(g).trim()).filter(Boolean)
      : String(req.body?.genres || '')
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean);

    const created = await DonghuaMovie.create({
      slug,
      title,
      description: String(req.body?.description || '').trim(),
      genres,
      releaseYear: Number(req.body?.releaseYear) || new Date().getFullYear(),
      duration: String(req.body?.duration || '95 min').trim(),
      subDub: String(req.body?.subDub || 'Tamil').trim(),
      poster: String(req.body?.poster || '').trim(),
      cover: String(req.body?.cover || req.body?.poster || '').trim(),
      accessType: req.body?.accessType === 'premium' ? 'premium' : 'free',
      coinType: req.body?.coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: req.body?.accessType === 'premium' ? Math.max(1, Number(req.body?.coinPrice) || 20) : 0,
      ...videoFields,
      artistId: String(req.account.id),
      artistName: req.account.artistProfile?.artistName || req.account.displayName || 'Artist',
      approvalStatus: 'pending',
    });

    res.status(201).json(created);
  } catch (err) {
    console.error('Artist create movie error:', err);
    res.status(500).json({ error: 'Failed to submit movie' });
  }
});

/**
 * DELETE /api/artist/movies/:id
 */
router.delete('/movies/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    const { DonghuaMovie } = getAdminModels();
    const deleted = await DonghuaMovie.findOneAndDelete({
      _id: req.params.id,
      artistId: String(req.account.id),
    });
    if (!deleted) return res.status(404).json({ error: 'Movie not found or not owned by you' });
    await invalidateCatalogCache();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete movie' });
  }
});

module.exports = router;

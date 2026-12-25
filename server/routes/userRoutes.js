const express = require('express');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { isAdminRole, requireAuth, sanitizeAccount } = require('../middleware/auth');
const { serializeDonghua, serializeMovie } = require('./publicRoutes');

const router = express.Router();

router.use(requireAuth);

/**
 * GET /api/user/profile
 */
router.get('/profile', (req, res) => {
  res.json({ user: req.account });
});

/**
 * PUT /api/user/profile
 */
router.put('/profile', async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      const { Admin } = getAdminModels();
      const updated = await Admin.findByIdAndUpdate(
        req.account.id,
        { displayName: String(req.body?.displayName || 'Administrator').trim() },
        { new: true }
      );
      return res.json({ user: sanitizeAccount(updated) });
    }

    const { User } = getUserModels();
    const allowedLanguages = ['Tamil', 'English', 'Chinese'];
    const updates = {};

    if (req.body?.displayName !== undefined) {
      updates.displayName = String(req.body.displayName).trim().slice(0, 32) || 'Donghua Fan';
    }
    if (req.body?.bio !== undefined) {
      updates.bio = String(req.body.bio).trim().slice(0, 140);
    }
    if (allowedLanguages.includes(req.body?.preferredLanguage)) {
      updates.preferredLanguage = req.body.preferredLanguage;
    }
    if (req.body?.avatarColor) {
      updates.avatarColor = String(req.body.avatarColor);
    }

    const updated = await User.findByIdAndUpdate(req.account.id, updates, { new: true });
    res.json({ user: sanitizeAccount(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

/**
 * GET /api/user/history
 * Returns only valid Continue Watching entries whose Donghua/Movie and Episode still exist.
 * Automatically purges orphaned/deleted entries from WatchHistory.
 */
router.get('/history', async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    const { WatchHistory } = getUserModels();
    const { Donghua, DonghuaMovie, Episode, MoviePart } = getAdminModels();

    const list = await WatchHistory.find({ userId: req.account.id })
      .sort({ watchedAt: -1 })
      .limit(20)
      .lean();

    if (!list.length) return res.json([]);

    const donghuaSlugs = list.filter((e) => e.contentType !== 'movie').map((e) => e.contentId);
    const movieSlugs = list.filter((e) => e.contentType === 'movie').map((e) => e.contentId);

    const [donghuas, movies] = await Promise.all([
      donghuaSlugs.length
        ? Donghua.find({ slug: { $in: donghuaSlugs }, approvalStatus: { $nin: ['pending', 'rejected'] } })
            .select('_id slug')
            .lean()
        : [],
      movieSlugs.length
        ? DonghuaMovie.find({ slug: { $in: movieSlugs }, approvalStatus: { $nin: ['pending', 'rejected'] } })
            .select('_id slug partCount videoUrl')
            .lean()
        : [],
    ]);

    const donghuaBySlug = new Map(donghuas.map((d) => [d.slug, d]));
    const movieBySlug = new Map(movies.map((m) => [m.slug, m]));
    const donghuaIds = donghuas.map((d) => d._id);
    const movieIds = movies.map((m) => m._id);

    const [episodes, movieParts] = await Promise.all([
      donghuaIds.length
        ? Episode.find({ donghuaId: { $in: donghuaIds } })
            .select('donghuaId episodeNumber')
            .lean()
        : [],
      movieIds.length
        ? MoviePart.find({ movieId: { $in: movieIds } })
            .select('movieId partNumber')
            .lean()
        : [],
    ]);

    const validEpSet = new Set(episodes.map((ep) => `${String(ep.donghuaId)}:${ep.episodeNumber}`));
    const validPartSet = new Set(movieParts.map((p) => `${String(p.movieId)}:${p.partNumber}`));
    const moviesWithParts = new Set(movieParts.map((p) => String(p.movieId)));

    const validList = [];
    const staleIds = [];

    for (const entry of list) {
      if (entry.contentType === 'movie') {
        const m = movieBySlug.get(entry.contentId);
        if (!m) {
          staleIds.push(entry._id);
        } else if (moviesWithParts.has(String(m._id))) {
          if (validPartSet.has(`${String(m._id)}:${entry.episodeNumber || 1}`)) {
            validList.push(entry);
          } else {
            staleIds.push(entry._id);
          }
        } else if (m.videoUrl) {
          validList.push(entry);
        } else {
          staleIds.push(entry._id);
        }
      } else {
        const parent = donghuaBySlug.get(entry.contentId);
        if (parent && validEpSet.has(`${String(parent._id)}:${entry.episodeNumber}`)) {
          validList.push(entry);
        } else {
          staleIds.push(entry._id);
        }
      }
    }

    if (staleIds.length > 0) {
      await WatchHistory.deleteMany({ _id: { $in: staleIds } }).catch(() => {});
    }

    res.json(validList.slice(0, 12));
  } catch {
    res.status(500).json({ error: 'Failed to load watch history' });
  }
});

/**
 * POST /api/user/history
 */
router.post('/history', async (req, res) => {
  try {
    const { WatchHistory } = getUserModels();
    const {
      contentId,
      contentTitle,
      contentPoster,
      contentType,
      episodeNumber,
      episodeTitle,
      currentTime = 0,
      duration = 0,
    } = req.body || {};

    if (!contentId || !contentTitle) {
      return res.status(400).json({ error: 'contentId and contentTitle are required' });
    }

    const progressPercent =
      duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;

    const entry = await WatchHistory.findOneAndUpdate(
      { userId: req.account.id, contentId },
      {
        contentTitle,
        contentPoster: contentPoster || '',
        contentType: contentType === 'movie' ? 'movie' : 'donghua',
        episodeNumber: Number(episodeNumber) || 1,
        episodeTitle: episodeTitle || `Episode ${episodeNumber || 1}`,
        currentTime: Math.floor(currentTime || 0),
        duration: Math.floor(duration || 0),
        progressPercent,
        watchedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    res.json(entry);
  } catch {
    res.status(500).json({ error: 'Failed to save watch progress' });
  }
});

/**
 * DELETE /api/user/history/:contentId
 */
router.delete('/history/:contentId', async (req, res) => {
  try {
    const { WatchHistory } = getUserModels();
    await WatchHistory.deleteOne({ userId: req.account.id, contentId: req.params.contentId });
    const list = await WatchHistory.find({ userId: req.account.id })
      .sort({ watchedAt: -1 })
      .limit(12)
      .lean();
    res.json(list);
  } catch {
    res.status(500).json({ error: 'Failed to remove watch history item' });
  }
});

/**
 * DELETE /api/user/history
 */
router.delete('/history', async (req, res) => {
  try {
    const { WatchHistory } = getUserModels();
    await WatchHistory.deleteMany({ userId: req.account.id });
    res.json([]);
  } catch {
    res.status(500).json({ error: 'Failed to clear watch history' });
  }
});

/**
 * GET /api/user/watchlist
 */
router.get('/watchlist', async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.json([]);
    }
    const { User } = getUserModels();
    const { Donghua, DonghuaMovie } = getAdminModels();
    const user = await User.findById(req.account.id).select('watchlist').lean();
    const slugs = user?.watchlist || [];
    if (!slugs.length) return res.json([]);

    const [donghuas, movies] = await Promise.all([
      Donghua.find({ slug: { $in: slugs } }).lean(),
      DonghuaMovie.find({ slug: { $in: slugs } }).lean(),
    ]);

    const combined = [
      ...donghuas.map(serializeDonghua),
      ...movies.map(serializeMovie),
    ];
    res.json(combined);
  } catch {
    res.status(500).json({ error: 'Failed to load watchlist' });
  }
});

/**
 * POST /api/user/watchlist/:contentId
 */
router.post('/watchlist/:contentId', async (req, res) => {
  try {
    if (isAdminRole(req.account.role)) {
      return res.json({ saved: false, watchlist: [] });
    }
    const { User } = getUserModels();
    const { Donghua, DonghuaMovie } = getAdminModels();
    const contentId = req.params.contentId;
    const user = await User.findById(req.account.id);
    const current = Array.isArray(user.watchlist) ? user.watchlist : [];
    const exists = current.includes(contentId);

    user.watchlist = exists ? current.filter((id) => id !== contentId) : [contentId, ...current];
    await user.save();

    const delta = exists ? -1 : 1;
    await Promise.all([
      Donghua.updateOne(
        { slug: contentId, bookmarksCount: exists ? { $gt: 0 } : { $gte: 0 } },
        { $inc: { bookmarksCount: delta } }
      ),
      DonghuaMovie.updateOne(
        { slug: contentId, bookmarksCount: exists ? { $gt: 0 } : { $gte: 0 } },
        { $inc: { bookmarksCount: delta } }
      ),
    ]);

    res.json({ saved: !exists, watchlist: user.watchlist });
  } catch {
    res.status(500).json({ error: 'Failed to update watchlist' });
  }
});

/**
 * GET /api/user/like/:targetType/:targetId
 */
router.get('/like/:targetType/:targetId', async (req, res) => {
  try {
    const { targetType, targetId } = req.params;
    if (!['donghua', 'movie', 'episode'].includes(targetType)) {
      return res.status(400).json({ error: 'Invalid targetType' });
    }
    const { ContentLike } = getUserModels();
    const { Donghua, DonghuaMovie, Episode } = getAdminModels();
    const liked = Boolean(
      await ContentLike.exists({ userId: req.account.id, targetType, targetId: String(targetId) })
    );
    let doc = null;
    if (targetType === 'donghua') {
      doc = await Donghua.findOne({ $or: [{ slug: targetId }, ...(targetId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: targetId }] : [])] })
        .select('likesCount')
        .lean();
    } else if (targetType === 'movie') {
      doc = await DonghuaMovie.findOne({ $or: [{ slug: targetId }, ...(targetId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: targetId }] : [])] })
        .select('likesCount')
        .lean();
    } else if (targetId.match(/^[0-9a-fA-F]{24}$/)) {
      doc = await Episode.findById(targetId).select('likesCount').lean();
    }
    res.json({ liked, likesCount: Math.max(0, Number(doc?.likesCount) || 0) });
  } catch {
    res.status(500).json({ error: 'Failed to load like status' });
  }
});

/**
 * POST /api/user/like/:targetType/:targetId
 */
router.post('/like/:targetType/:targetId', async (req, res) => {
  try {
    const { targetType, targetId } = req.params;
    if (!['donghua', 'movie', 'episode'].includes(targetType)) {
      return res.status(400).json({ error: 'Invalid targetType' });
    }
    const { ContentLike } = getUserModels();
    const { Donghua, DonghuaMovie, Episode } = getAdminModels();

    const existing = await ContentLike.findOne({
      userId: req.account.id,
      targetType,
      targetId: String(targetId),
    });

    const delta = existing ? -1 : 1;
    if (existing) {
      await ContentLike.deleteOne({ _id: existing._id });
    } else {
      await ContentLike.create({
        userId: req.account.id,
        targetType,
        targetId: String(targetId),
      });
    }

    let updatedDoc = null;
    const filter = targetId.match(/^[0-9a-fA-F]{24}$/)
      ? { $or: [{ _id: targetId }, { slug: targetId }] }
      : { slug: targetId };

    if (targetType === 'donghua') {
      updatedDoc = await Donghua.findOneAndUpdate(
        existing ? { ...filter, likesCount: { $gt: 0 } } : filter,
        { $inc: { likesCount: delta } },
        { new: true }
      )
        .select('likesCount')
        .lean();
    } else if (targetType === 'movie') {
      updatedDoc = await DonghuaMovie.findOneAndUpdate(
        existing ? { ...filter, likesCount: { $gt: 0 } } : filter,
        { $inc: { likesCount: delta } },
        { new: true }
      )
        .select('likesCount')
        .lean();
    } else if (targetId.match(/^[0-9a-fA-F]{24}$/)) {
      updatedDoc = await Episode.findOneAndUpdate(
        existing ? { _id: targetId, likesCount: { $gt: 0 } } : { _id: targetId },
        { $inc: { likesCount: delta } },
        { new: true }
      )
        .select('likesCount')
        .lean();
    }

    res.json({
      liked: !existing,
      likesCount: Math.max(0, Number(updatedDoc?.likesCount) || 0),
    });
  } catch (err) {
    console.error('Like toggle error:', err);
    res.status(500).json({ error: 'Failed to update like' });
  }
});

/**
 * GET /api/user/artist-application
 */
router.get('/artist-application', async (req, res) => {
  try {
    if (isAdminRole(req.account.role)) {
      return res.json({ application: null, role: req.account.role });
    }
    const { ArtistApplication } = getUserModels();
    const application = await ArtistApplication.findOne({ userId: req.account.id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({
      application,
      role: req.account.role,
      artistSuspended: Boolean(req.account.artistSuspended),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load artist application status' });
  }
});

/**
 * POST /api/user/artist-apply
 */
router.post('/artist-apply', async (req, res) => {
  try {
    if (isAdminRole(req.account.role) || req.account.role === 'artist') {
      return res.status(400).json({ error: 'Account already has creator or admin privileges.' });
    }
    const artistName = String(req.body?.artistName || '').trim().slice(0, 80);
    const bio = String(req.body?.bio || '').trim().slice(0, 500);
    const portfolioUrl = String(req.body?.portfolioUrl || '').trim().slice(0, 300);
    const sampleLinks = Array.isArray(req.body?.sampleLinks)
      ? req.body.sampleLinks.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5)
      : String(req.body?.sampleLinks || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 5);

    if (!artistName) {
      return res.status(400).json({ error: 'Artist / Studio name is required.' });
    }

    const { ArtistApplication } = getUserModels();
    const existingPending = await ArtistApplication.findOne({
      userId: req.account.id,
      status: 'pending',
    });
    if (existingPending) {
      return res.status(409).json({ error: 'You already have a pending artist application.' });
    }

    const created = await ArtistApplication.create({
      userId: req.account.id,
      mobileNumber: req.account.mobileNumber || '',
      artistName,
      bio,
      portfolioUrl,
      sampleLinks,
      status: 'pending',
    });

    res.status(201).json({ application: created });
  } catch (err) {
    console.error('Artist apply error:', err);
    res.status(500).json({ error: 'Failed to submit artist application' });
  }
});

module.exports = router;

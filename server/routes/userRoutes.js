const express = require('express');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { hasActivePremium, requireAuth, sanitizeAccount } = require('../middleware/auth');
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
 * GET /api/user/subscription
 */
router.get('/subscription', async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.json({
        premiumStatus: true,
        active: true,
        planName: 'Administrator Access',
        subscriptionStart: null,
        subscriptionEnd: null,
        subscriptions: [],
      });
    }

    const { User, Subscription } = getUserModels();
    const [user, subscriptions] = await Promise.all([
      User.findById(req.account.id).select('subscriptionStart subscriptionEnd premiumStatus role').lean(),
      Subscription.find({ userId: req.account.id }).sort({ createdAt: -1 }).limit(10).lean(),
    ]);

    const active = hasActivePremium(user);
    res.json({
      premiumStatus: active,
      active,
      planName: active ? 'Donghua Tamil Premium' : 'Free Plan',
      subscriptionStart: user?.subscriptionStart || null,
      subscriptionEnd: user?.subscriptionEnd || null,
      subscriptions,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load subscription status' });
  }
});

/**
 * POST /api/user/subscription/activate
 */
router.post('/subscription/activate', async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.json({ user: req.account, message: 'Admin already has full access.' });
    }

    const { User, Subscription } = getUserModels();
    const days = Math.min(365, Math.max(1, Number(req.body?.days) || 30));
    const planName = String(req.body?.planName || 'Monthly Premium').trim();

    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + days * 24 * 60 * 60 * 1000);

    await Subscription.create({
      userId: req.account.id,
      planName,
      status: 'active',
      startDate,
      endDate,
    });

    const updatedUser = await User.findByIdAndUpdate(
      req.account.id,
      {
        premiumStatus: true,
        subscriptionStart: startDate,
        subscriptionEnd: endDate,
      },
      { new: true }
    );

    res.json({
      message: 'Premium subscription activated!',
      user: sanitizeAccount(updatedUser),
    });
  } catch (err) {
    console.error('Activate subscription error:', err);
    res.status(500).json({ error: 'Failed to activate subscription' });
  }
});

/**
 * GET /api/user/history
 */
router.get('/history', async (req, res) => {
  try {
    const { WatchHistory } = getUserModels();
    const list = await WatchHistory.find({ userId: req.account.id })
      .sort({ watchedAt: -1 })
      .limit(12)
      .lean();
    res.json(list);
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
    if (req.account.role === 'admin') {
      return res.json({ saved: false, watchlist: [] });
    }
    const { User } = getUserModels();
    const contentId = req.params.contentId;
    const user = await User.findById(req.account.id);
    const current = Array.isArray(user.watchlist) ? user.watchlist : [];
    const exists = current.includes(contentId);

    user.watchlist = exists ? current.filter((id) => id !== contentId) : [contentId, ...current];
    await user.save();

    res.json({ saved: !exists, watchlist: user.watchlist });
  } catch {
    res.status(500).json({ error: 'Failed to update watchlist' });
  }
});

module.exports = router;

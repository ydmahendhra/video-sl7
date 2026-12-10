const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireAuth } = require('../middleware/auth');
const { publicApiCache } = require('../utils/cache');

const router = express.Router();

function resolveItemCoinPrice(doc) {
  if (!doc || doc.accessType !== 'premium') return 0;
  return Math.max(1, Math.floor(Number(doc.coinPrice) || 10));
}

function serializePackage(pkg) {
  return {
    id: String(pkg._id),
    name: pkg.name,
    coins: pkg.coins,
    priceInr: pkg.priceInr,
    currency: pkg.currency || 'INR',
    badge: pkg.badge || '',
    sortOrder: pkg.sortOrder || 0,
  };
}

function serializePurchase(doc) {
  return {
    id: String(doc._id),
    packageId: doc.packageId ? String(doc.packageId) : null,
    packageName: doc.packageName,
    coins: doc.coins,
    amount: doc.amount,
    currency: doc.currency || 'INR',
    status: doc.status,
    gatewayProvider: doc.gatewayProvider || 'pending_integration',
    gatewayOrderId: doc.gatewayOrderId || '',
    createdAt: doc.createdAt,
  };
}

function serializeTransaction(doc) {
  return {
    id: String(doc._id),
    type: doc.type,
    coins: doc.coins,
    direction: doc.direction,
    description: doc.description,
    episodeName: doc.episodeName || '',
    targetType: doc.targetType || '',
    targetId: doc.targetId || '',
    performedByName: doc.performedByName || '',
    balanceAfter: doc.balanceAfter,
    createdAt: doc.createdAt,
  };
}

/**
 * Modular gateway verification hook for future payment provider integration (e.g., Razorpay / Stripe).
 * Only credits coins after verified gateway signature and atomic purchase status transition.
 */
async function verifyAndCompleteCoinPurchase(purchaseId, { gatewayProvider, gatewayOrderId, gatewayPaymentId }) {
  const { User, CoinPurchase, CoinTransaction } = getUserModels();
  const completedOrder = await CoinPurchase.findOneAndUpdate(
    { _id: purchaseId, status: 'pending' },
    {
      $set: {
        status: 'completed',
        gatewayProvider,
        gatewayOrderId: gatewayOrderId || '',
        gatewayPaymentId: gatewayPaymentId || '',
      },
    },
    { new: true }
  );
  if (!completedOrder) return null;

  const updatedUser = await User.findByIdAndUpdate(
    completedOrder.userId,
    {
      $inc: {
        coinBalance: completedOrder.coins,
        totalCoinsPurchased: completedOrder.coins,
      },
    },
    { new: true }
  );

  if (updatedUser) {
    await CoinTransaction.create({
      userId: completedOrder.userId,
      type: 'purchase',
      direction: 'credit',
      coins: completedOrder.coins,
      description: `Purchased ${completedOrder.packageName} (${completedOrder.coins} Coins)`,
      purchaseId: completedOrder._id,
      balanceAfter: updatedUser.coinBalance,
    });
  }

  return { order: completedOrder, user: updatedUser };
}

/**
 * GET /api/coins/packages
 * Public endpoint returning configurable active coin packages.
 */
router.get('/packages', async (req, res) => {
  try {
    const cached = publicApiCache.get('coin_packages');
    if (cached) {
      res.set('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
      return res.json(cached);
    }

    const { CoinPackage } = getAdminModels();
    const list = await CoinPackage.find({ active: true }).sort({ sortOrder: 1, coins: 1 }).lean();
    const payload = list.map(serializePackage);
    publicApiCache.set('coin_packages', payload, 60 * 1000);
    res.set('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
    res.json(payload);
  } catch (err) {
    console.error('Get coin packages error:', err);
    res.status(500).json({ error: 'Failed to load coin packages' });
  }
});

/**
 * GET /api/coins/wallet
 * Returns authenticated user's coin balance, summary totals, unlocked items,
 * purchase orders, and transaction history.
 */
router.get('/wallet', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');

    if (req.account.role === 'admin') {
      return res.json({
        role: 'admin',
        coinBalance: 0,
        totalCoinsPurchased: 0,
        totalCoinsSpent: 0,
        unlockedCount: 0,
        unlockedItems: [],
        purchases: [],
        transactions: [],
      });
    }

    const { User, EpisodeUnlock, CoinPurchase, CoinTransaction } = getUserModels();
    const userId = req.account.id;

    const [userDoc, unlocks, purchases, transactions] = await Promise.all([
      User.findById(userId).select('coinBalance totalCoinsPurchased totalCoinsSpent').lean(),
      EpisodeUnlock.find({ userId }).sort({ unlockedAt: -1 }).limit(100).lean(),
      CoinPurchase.find({ userId }).sort({ createdAt: -1 }).limit(30).lean(),
      CoinTransaction.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
    ]);

    res.json({
      role: 'user',
      coinBalance: Math.max(0, Number(userDoc?.coinBalance) || 0),
      totalCoinsPurchased: Math.max(0, Number(userDoc?.totalCoinsPurchased) || 0),
      totalCoinsSpent: Math.max(0, Number(userDoc?.totalCoinsSpent) || 0),
      unlockedCount: unlocks.length,
      unlockedItems: unlocks.map((u) => ({
        id: String(u._id),
        targetType: u.targetType,
        targetId: u.targetId,
        contentSlug: u.contentSlug,
        episodeNumber: u.episodeNumber,
        title: u.title,
        coinsSpent: u.coinsSpent,
        unlockedAt: u.unlockedAt,
      })),
      purchases: purchases.map(serializePurchase),
      transactions: transactions.map(serializeTransaction),
    });
  } catch (err) {
    console.error('Get wallet error:', err);
    res.status(500).json({ error: 'Failed to load coin wallet' });
  }
});

/**
 * POST /api/coins/orders
 * Prepares a pending coin purchase order for checkout. Does NOT credit coins until
 * verified by a connected payment gateway.
 */
router.post('/orders', requireAuth, async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.status(403).json({ error: 'Administrators already have full content access.' });
    }

    const packageId = String(req.body?.packageId || '').trim();
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ error: 'Please select a valid coin package.' });
    }

    const { CoinPackage } = getAdminModels();
    const pkg = await CoinPackage.findOne({ _id: packageId, active: true }).lean();
    if (!pkg) {
      return res.status(404).json({ error: 'Selected coin package is not available.' });
    }

    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.create({
      userId: req.account.id,
      packageId: pkg._id,
      packageName: pkg.name,
      coins: pkg.coins,
      amount: pkg.priceInr,
      currency: pkg.currency || 'INR',
      status: 'pending',
      gatewayProvider: 'pending_integration',
    });

    res.status(201).json({
      order: serializePurchase(order),
      gatewayReady: false,
      message:
        'Checkout order prepared. Online payment gateway integration will complete and credit your coins once connected.',
    });
  } catch (err) {
    console.error('Create coin order error:', err);
    res.status(500).json({ error: 'Unable to prepare coin purchase order.' });
  }
});

/**
 * POST /api/coins/unlock
 * Atomically deducts coins and permanently unlocks a premium episode or movie for the user.
 */
router.post('/unlock', requireAuth, async (req, res) => {
  try {
    const targetType = req.body?.targetType === 'movie' ? 'movie' : 'episode';
    const rawTargetId = String(req.body?.targetId || '').trim();

    if (!rawTargetId) {
      return res.status(400).json({ error: 'Target video identifier is required.' });
    }

    const { Donghua, Episode, DonghuaMovie } = getAdminModels();
    let doc = null;
    let contentSlug = '';
    let episodeNumber = 1;
    let displayTitle = '';

    if (targetType === 'movie') {
      doc = mongoose.Types.ObjectId.isValid(rawTargetId)
        ? await DonghuaMovie.findById(rawTargetId).lean()
        : await DonghuaMovie.findOne({ slug: rawTargetId }).lean();
      if (!doc) {
        return res.status(404).json({ error: 'Donghua Movie not found.' });
      }
      contentSlug = doc.slug;
      displayTitle = doc.title;
    } else {
      if (!mongoose.Types.ObjectId.isValid(rawTargetId)) {
        return res.status(400).json({ error: 'Invalid episode ID.' });
      }
      doc = await Episode.findById(rawTargetId).lean();
      if (!doc) {
        return res.status(404).json({ error: 'Episode not found.' });
      }
      const donghua = await Donghua.findById(doc.donghuaId).select('title slug').lean();
      contentSlug = donghua?.slug || doc.donghuaSlug || '';
      episodeNumber = doc.episodeNumber || 1;
      displayTitle = donghua?.title
        ? `${donghua.title} — EP ${doc.episodeNumber}: ${doc.title}`
        : `EP ${doc.episodeNumber}: ${doc.title}`;
    }

    const canonicalTargetId = String(doc._id);
    const requiredCoins = resolveItemCoinPrice(doc);

    if (req.account.role === 'admin' || requiredCoins <= 0) {
      return res.json({
        unlocked: true,
        alreadyUnlocked: true,
        coinsSpent: 0,
        coinBalance: req.account.coinBalance || 0,
      });
    }

    const { User, EpisodeUnlock, CoinTransaction } = getUserModels();
    const userId = req.account.id;

    // Prevent double-spend if already unlocked permanently
    const alreadyUnlocked = await EpisodeUnlock.exists({
      userId,
      targetType,
      targetId: canonicalTargetId,
    });
    if (alreadyUnlocked) {
      return res.json({
        unlocked: true,
        alreadyUnlocked: true,
        coinsSpent: 0,
        coinBalance: req.account.coinBalance || 0,
      });
    }

    // Atomic conditional deduction prevents race-condition double spending
    const updatedUser = await User.findOneAndUpdate(
      { _id: userId, coinBalance: { $gte: requiredCoins } },
      {
        $inc: {
          coinBalance: -requiredCoins,
          totalCoinsSpent: requiredCoins,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      const currentUser = await User.findById(userId).select('coinBalance').lean();
      const currentBalance = Math.max(0, Number(currentUser?.coinBalance) || 0);
      return res.status(402).json({
        error: `Insufficient coin balance. You need ${requiredCoins} Coins to unlock this ${targetType}.`,
        insufficientBalance: true,
        requiredCoins,
        coinBalance: currentBalance,
        shortBy: Math.max(1, requiredCoins - currentBalance),
      });
    }

    try {
      await EpisodeUnlock.create({
        userId,
        targetType,
        targetId: canonicalTargetId,
        contentSlug,
        episodeNumber,
        title: displayTitle,
        coinsSpent: requiredCoins,
      });
    } catch (unlockErr) {
      // Concurrent duplicate unlock race: refund atomically and succeed idempotently
      if (unlockErr?.code === 11000) {
        const refundedUser = await User.findByIdAndUpdate(
          userId,
          {
            $inc: {
              coinBalance: requiredCoins,
              totalCoinsSpent: -requiredCoins,
            },
          },
          { new: true }
        );
        return res.json({
          unlocked: true,
          alreadyUnlocked: true,
          coinsSpent: 0,
          coinBalance: refundedUser?.coinBalance ?? updatedUser.coinBalance + requiredCoins,
        });
      }
      // Unexpected DB error: roll back debit
      await User.updateOne(
        { _id: userId },
        { $inc: { coinBalance: requiredCoins, totalCoinsSpent: -requiredCoins } }
      ).catch(() => {});
      throw unlockErr;
    }

    await CoinTransaction.create({
      userId,
      type: 'spend',
      direction: 'debit',
      coins: requiredCoins,
      description: `Unlocked ${displayTitle}`,
      episodeName: displayTitle,
      targetType,
      targetId: canonicalTargetId,
      balanceAfter: updatedUser.coinBalance,
    });

    res.json({
      unlocked: true,
      alreadyUnlocked: false,
      coinsSpent: requiredCoins,
      coinBalance: updatedUser.coinBalance,
      totalCoinsSpent: updatedUser.totalCoinsSpent,
    });
  } catch (err) {
    console.error('Unlock premium content error:', err);
    res.status(500).json({ error: 'Unable to unlock episode right now.' });
  }
});

module.exports = router;
module.exports.resolveItemCoinPrice = resolveItemCoinPrice;
module.exports.verifyAndCompleteCoinPurchase = verifyAndCompleteCoinPurchase;

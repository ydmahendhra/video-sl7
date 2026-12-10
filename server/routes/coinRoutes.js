const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireAuth } = require('../middleware/auth');
const { publicApiCache } = require('../utils/cache');
const {
  generateAirpayOrderIdentifiers,
  getAirpayEnvStatus,
  getCurrencyMeta,
  buildAirpayHostedCheckout,
  createAirpayV4Order,
  verifyAirpaySecureHash,
  checkAirpayTransactionStatus,
} = require('../utils/airpay');

const router = express.Router();

async function getEffectivePaymentConfig() {
  const { PaymentConfig } = getAdminModels();
  const doc = await PaymentConfig.findOne({ key: 'default' }).lean();
  const envStatus = getAirpayEnvStatus();
  const airpayMode = doc?.airpayMode === 'sandbox' ? 'sandbox' : 'production';
  const indiaEnabled = doc?.indiaEnabled !== undefined ? Boolean(doc.indiaEnabled) : true;
  const sriLankaEnabled = doc?.sriLankaEnabled !== undefined ? Boolean(doc.sriLankaEnabled) : true;
  const sriLankaCurrency = doc?.sriLankaCurrency === 'USD' ? 'USD' : 'LKR';
  const lkrExchangeRate = Math.max(0.1, Number(doc?.lkrExchangeRate) || 3.55);
  const usdExchangeRate = Math.max(1, Number(doc?.usdExchangeRate) || 84);
  const orderExpiryMinutes = Math.min(60, Math.max(3, Number(doc?.orderExpiryMinutes) || 15));

  return {
    gateway: 'airpay',
    airpayMode,
    indiaEnabled,
    sriLankaEnabled,
    sriLankaCurrency,
    lkrExchangeRate,
    usdExchangeRate,
    orderExpiryMinutes,
    airpayConfigured: envStatus.airpayConfigured,
    v4OAuthConfigured: envStatus.v4OAuthConfigured,
  };
}

function resolveItemCoinPrice(doc) {
  if (!doc || doc.accessType !== 'premium') return 0;
  return Math.max(1, Math.floor(Number(doc.coinPrice) || 10));
}

function resolvePackageLkrPrice(pkg, lkrExchangeRate = 3.55) {
  if (Number(pkg?.priceLkr) > 0) {
    return Number(Number(pkg.priceLkr).toFixed(2));
  }
  return Math.max(50, Number((Number(pkg?.priceInr || 0) * Math.max(0.1, lkrExchangeRate)).toFixed(2)));
}

function resolvePackageUsdPrice(pkg, usdExchangeRate = 84) {
  if (Number(pkg?.priceUsd) > 0) {
    return Number(Number(pkg.priceUsd).toFixed(2));
  }
  return Math.max(0.5, Number((Number(pkg?.priceInr || 0) / Math.max(1, usdExchangeRate)).toFixed(2)));
}

function serializePackage(pkg, config = {}) {
  return {
    id: String(pkg._id),
    name: pkg.name,
    coins: pkg.coins,
    priceInr: pkg.priceInr,
    priceLkr: resolvePackageLkrPrice(pkg, config.lkrExchangeRate),
    priceUsd: resolvePackageUsdPrice(pkg, config.usdExchangeRate),
    currency: pkg.currency || 'INR',
    badge: pkg.badge || '',
    sortOrder: pkg.sortOrder || 0,
  };
}

function serializePurchase(doc) {
  return {
    id: String(doc._id),
    orderId: doc.orderId || String(doc._id),
    transactionRef: doc.transactionRef || '',
    packageId: doc.packageId ? String(doc.packageId) : null,
    packageName: doc.packageName,
    coins: doc.coins,
    amount: doc.amount,
    currency: doc.currency || 'INR',
    currencyCode: doc.currencyCode || '356',
    paymentCountry: doc.paymentCountry || 'IN',
    paymentMethod: doc.paymentMethod || 'airpay_checkout',
    checkoutUrl: doc.checkoutUrl || '',
    status: doc.status,
    gatewayProvider: doc.gatewayProvider || 'airpay',
    gatewayOrderId: doc.gatewayOrderId || '',
    gatewayPaymentId: doc.gatewayPaymentId || '',
    failureReason: doc.failureReason || '',
    expiresAt: doc.expiresAt || null,
    completedAt: doc.completedAt || null,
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
 * Modular gateway verification hook for authorized UPI payment providers.
 * Only credits coins after verified gateway confirmation and atomic status transition.
 */
async function verifyAndCompleteCoinPurchase(
  purchaseId,
  { gatewayProvider, gatewayOrderId, gatewayPaymentId }
) {
  const { User, CoinPurchase, CoinTransaction } = getUserModels();
  const completedOrder = await CoinPurchase.findOneAndUpdate(
    { _id: purchaseId, status: { $in: ['pending', 'processing', 'expired'] } },
    {
      $set: {
        status: 'completed',
        gatewayProvider: gatewayProvider || 'verified_upi',
        ...(gatewayOrderId ? { gatewayOrderId } : {}),
        ...(gatewayPaymentId ? { gatewayPaymentId } : {}),
        completedAt: new Date(),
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
      description: `Purchased ${completedOrder.packageName} (${completedOrder.coins} Coins via Airpay)`,
      purchaseId: completedOrder._id,
      balanceAfter: updatedUser.coinBalance,
    });
  }

  return { order: completedOrder, user: updatedUser };
}

/**
 * GET /api/coins/payment-config
 * Public Airpay configuration (never exposes secret keys).
 */
router.get('/payment-config', async (req, res) => {
  try {
    const config = await getEffectivePaymentConfig();
    res.json({
      gateway: 'airpay',
      airpayConfigured: config.airpayConfigured,
      v4OAuthConfigured: config.v4OAuthConfigured,
      airpayMode: config.airpayMode,
      indiaEnabled: config.indiaEnabled,
      sriLankaEnabled: config.sriLankaEnabled,
      sriLankaCurrency: config.sriLankaCurrency,
      lkrExchangeRate: config.lkrExchangeRate,
      usdExchangeRate: config.usdExchangeRate,
      orderExpiryMinutes: config.orderExpiryMinutes,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load Airpay configuration' });
  }
});

/**
 * GET /api/coins/packages
 * Public endpoint returning configurable active coin packages.
 */
router.get('/packages', async (req, res) => {
  try {
    const config = await getEffectivePaymentConfig();
    const cacheKey = `coin_packages_airpay_${config.lkrExchangeRate}_${config.usdExchangeRate}`;
    const cached = publicApiCache.get(cacheKey);
    if (cached) {
      res.set('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
      return res.json(cached);
    }

    const { CoinPackage } = getAdminModels();
    const list = await CoinPackage.find({ active: true }).sort({ sortOrder: 1, coins: 1 }).lean();
    const payload = list.map((pkg) => serializePackage(pkg, config));
    publicApiCache.set(cacheKey, payload, 60 * 1000);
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
 * Creates an Airpay payment order for India (INR) or Sri Lanka (LKR/USD).
 * Never credits coins upfront; awaits verified Airpay callback, webhook, or status verification.
 */
router.post('/orders', requireAuth, async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.status(403).json({ error: 'Administrators already have full content access.' });
    }

    const packageId = String(req.body?.packageId || '').trim();
    const paymentCountry = req.body?.paymentCountry === 'LK' ? 'LK' : 'IN';
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ error: 'Please select a valid coin package.' });
    }

    const [{ CoinPackage }, config] = await Promise.all([
      Promise.resolve(getAdminModels()),
      getEffectivePaymentConfig(),
    ]);

    if (paymentCountry === 'IN' && !config.indiaEnabled) {
      return res.status(503).json({ error: 'India payments are currently paused by the Admin.' });
    }
    if (paymentCountry === 'LK' && !config.sriLankaEnabled) {
      return res.status(503).json({ error: 'Sri Lanka payments are currently paused by the Admin.' });
    }

    const pkg = await CoinPackage.findOne({ _id: packageId, active: true }).lean();
    if (!pkg) {
      return res.status(404).json({ error: 'Selected coin package is not available.' });
    }

    const currencyMeta = getCurrencyMeta(paymentCountry, config.sriLankaCurrency);
    const orderAmount =
      currencyMeta.currency === 'LKR'
        ? resolvePackageLkrPrice(pkg, config.lkrExchangeRate)
        : currencyMeta.currency === 'USD'
          ? resolvePackageUsdPrice(pkg, config.usdExchangeRate)
          : Number(pkg.priceInr);

    const { orderId, transactionRef } = generateAirpayOrderIdentifiers();
    const expiresAt = new Date(Date.now() + config.orderExpiryMinutes * 60 * 1000);

    const nameParts = String(req.account.displayName || 'Donghua User').trim().split(/\s+/);
    const buyerFirstName = nameParts[0] || 'Donghua';
    const buyerLastName = nameParts.slice(1).join(' ') || 'User';

    let checkoutUrl = '';
    let gatewayOrderId = '';
    if (config.airpayConfigured && config.v4OAuthConfigured) {
      const v4 = await createAirpayV4Order({
        orderId,
        amount: orderAmount,
        currency: currencyMeta.currency,
        currencyCode: currencyMeta.currencyCode,
        buyerEmail: req.account.email,
        buyerPhone: req.account.mobileNumber,
      });
      if (v4?.checkoutUrl) checkoutUrl = v4.checkoutUrl;
      if (v4?.gatewayOrderId) gatewayOrderId = v4.gatewayOrderId;
    }

    const checkoutForm = config.airpayConfigured
      ? buildAirpayHostedCheckout({
          orderId,
          amount: orderAmount,
          currency: currencyMeta.currency,
          currencyCode: currencyMeta.currencyCode,
          paymentCountry,
          buyerEmail: req.account.email,
          buyerPhone: req.account.mobileNumber,
          buyerFirstName,
          buyerLastName,
        })
      : null;

    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.create({
      userId: req.account.id,
      orderId,
      transactionRef,
      packageId: pkg._id,
      packageName: pkg.name,
      coins: pkg.coins,
      amount: orderAmount,
      currency: currencyMeta.currency,
      currencyCode: currencyMeta.currencyCode,
      paymentCountry,
      paymentMethod: 'airpay_checkout',
      checkoutUrl,
      status: 'pending',
      gatewayProvider: 'airpay',
      gatewayOrderId,
      expiresAt,
    });

    const serialized = serializePurchase(order);
    res.status(201).json({
      order: serialized,
      airpayConfigured: config.airpayConfigured,
      checkoutUrl,
      checkoutForm,
      message: config.airpayConfigured
        ? 'Airpay order created. Proceed to Airpay checkout to complete your payment.'
        : 'Airpay credentials are not configured in backend environment variables yet.',
    });
  } catch (err) {
    console.error('Create coin order error:', err);
    res.status(500).json({ error: 'Unable to prepare Airpay payment order.' });
  }
});

/**
 * GET /api/coins/orders/:orderId/status
 * Checks live Airpay payment status, expires stale orders, and reconciles verified payments.
 */
router.get('/orders/:orderId/status', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    const orderId = String(req.params.orderId || '').trim();
    const { User, CoinPurchase } = getUserModels();

    const order = await CoinPurchase.findOne({
      userId: req.account.id,
      $or: [{ orderId }, ...(mongoose.Types.ObjectId.isValid(orderId) ? [{ _id: orderId }] : [])],
    });

    if (!order) {
      return res.status(404).json({ error: 'Payment order not found.' });
    }

    const config = await getEffectivePaymentConfig();

    if (
      ['pending', 'processing'].includes(order.status) &&
      order.expiresAt &&
      Date.now() > new Date(order.expiresAt).getTime()
    ) {
      const finalCheck = await checkAirpayTransactionStatus(order);
      if (finalCheck.verified) {
        const result = await verifyAndCompleteCoinPurchase(order._id, {
          gatewayProvider: 'airpay',
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: finalCheck.gatewayPaymentId,
        });
        const freshUser =
          result?.user ||
          (await User.findById(req.account.id).select('coinBalance').lean());
        return res.json({
          order: serializePurchase(result?.order || order),
          coinBalance: Math.max(0, Number(freshUser?.coinBalance) || 0),
          airpayConfigured: config.airpayConfigured,
        });
      }

      order.status = 'expired';
      await order.save();
    } else if (['pending', 'processing'].includes(order.status) && config.airpayConfigured) {
      const check = await checkAirpayTransactionStatus(order);
      if (check.verified) {
        const result = await verifyAndCompleteCoinPurchase(order._id, {
          gatewayProvider: 'airpay',
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: check.gatewayPaymentId,
        });
        const freshUser =
          result?.user ||
          (await User.findById(req.account.id).select('coinBalance').lean());
        return res.json({
          order: serializePurchase(result?.order || order),
          coinBalance: Math.max(0, Number(freshUser?.coinBalance) || 0),
          airpayConfigured: config.airpayConfigured,
        });
      }
      if (check.status === 'failed') {
        order.status = 'failed';
        order.failureReason = check.failureReason || 'Payment failed.';
        await order.save();
      }
    }

    const userDoc = await User.findById(req.account.id).select('coinBalance').lean();
    res.json({
      order: serializePurchase(order),
      coinBalance: Math.max(0, Number(userDoc?.coinBalance) || 0),
      airpayConfigured: config.airpayConfigured,
    });
  } catch (err) {
    console.error('Check order status error:', err);
    res.status(500).json({ error: 'Unable to verify Airpay payment status right now.' });
  }
});

/**
 * POST /api/coins/orders/:orderId/cancel
 * Cancels a user's own pending payment order cleanly.
 */
router.post('/orders/:orderId/cancel', requireAuth, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const { CoinPurchase } = getUserModels();

    const updated = await CoinPurchase.findOneAndUpdate(
      {
        userId: req.account.id,
        status: 'pending',
        $or: [{ orderId }, ...(mongoose.Types.ObjectId.isValid(orderId) ? [{ _id: orderId }] : [])],
      },
      { $set: { status: 'cancelled' } },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ error: 'Pending payment order not found.' });
    }

    res.json({ order: serializePurchase(updated) });
  } catch {
    res.status(500).json({ error: 'Failed to cancel payment order.' });
  }
});

async function processAirpayNotification(body = {}) {
  if (!verifyAirpaySecureHash(body)) {
    return { ok: false, status: 401, error: 'Invalid Airpay signature.' };
  }

  const orderId = String(body.TRANSACTIONID || body.orderid || '').trim();
  const gatewayPaymentId = String(body.APTRANSACTIONID || body.ap_transactionid || '').trim();
  const paidAmount = Number(body.AMOUNT ?? body.amount);
  const txStatus = String(body.TRANSACTIONSTATUS ?? body.status ?? '').trim();
  const channel = String(body.CHMOD || body.chmod || 'airpay_checkout').trim();

  const { CoinPurchase } = getUserModels();
  const order = await CoinPurchase.findOne({
    $or: [
      ...(orderId ? [{ orderId }] : []),
      ...(gatewayPaymentId ? [{ gatewayOrderId: gatewayPaymentId }] : []),
    ],
  });

  if (!order) {
    return { ok: false, status: 404, error: 'Matching order not found.' };
  }

  if (['400', '401', '402', '403', '502'].includes(txStatus)) {
    await CoinPurchase.updateOne(
      { _id: order._id, status: { $in: ['pending', 'processing'] } },
      {
        $set: {
          status: 'failed',
          paymentMethod: channel || order.paymentMethod,
          failureReason: String(body.MESSAGE || 'Payment failed or cancelled at Airpay'),
        },
      }
    );
    return { ok: true, status: 200, state: 'failed', orderId: order.orderId };
  }

  if (txStatus !== '200') {
    return { ok: true, status: 200, state: 'ignored', orderId: order.orderId };
  }

  if (
    !Number.isFinite(paidAmount) ||
    Math.round(paidAmount * 100) !== Math.round(Number(order.amount) * 100)
  ) {
    return { ok: false, status: 400, error: 'Payment amount mismatch.' };
  }

  const result = await verifyAndCompleteCoinPurchase(order._id, {
    gatewayProvider: 'airpay',
    gatewayOrderId: gatewayPaymentId || order.gatewayOrderId,
    gatewayPaymentId,
  });

  if (result?.order && channel) {
    await CoinPurchase.updateOne({ _id: order._id }, { $set: { paymentMethod: channel } });
  }

  return {
    ok: true,
    status: 200,
    state: 'completed',
    completed: Boolean(result),
    orderId: order.orderId,
    coins: order.coins,
  };
}

/**
 * POST /api/coins/airpay/callback
 * Official Airpay browser return URL: verifies ap_SecureHash, credits coins atomically, and redirects to Wallet/Coins.
 */
router.post('/airpay/callback', async (req, res) => {
  const clientBase = (process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',')[0] : '').replace(/\/$/, '');
  try {
    const outcome = await processAirpayNotification(req.body || {});
    if (!outcome.ok) {
      return res.redirect(
        `${clientBase}/coins?payment=failed&reason=${encodeURIComponent(outcome.error || 'Verification failed')}`
      );
    }
    if (outcome.state === 'completed') {
      return res.redirect(
        `${clientBase}/wallet?payment=success&orderId=${encodeURIComponent(outcome.orderId)}`
      );
    }
    return res.redirect(
      `${clientBase}/coins?payment=${encodeURIComponent(outcome.state)}&orderId=${encodeURIComponent(outcome.orderId || '')}`
    );
  } catch (err) {
    console.error('Airpay callback error:', err);
    return res.redirect(`${clientBase}/coins?payment=failed&reason=Callback%20error`);
  }
});

/**
 * POST /api/coins/airpay/webhook
 * Official Airpay server-to-server IPN webhook: verifies ap_SecureHash and credits coins once.
 */
router.post('/airpay/webhook', async (req, res) => {
  try {
    const outcome = await processAirpayNotification(req.body || {});
    if (!outcome.ok) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    return res.json({
      received: true,
      status: outcome.state,
      completed: Boolean(outcome.completed),
      orderId: outcome.orderId,
    });
  } catch (err) {
    console.error('Airpay webhook error:', err);
    res.status(500).json({ error: 'Airpay webhook processing failed' });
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

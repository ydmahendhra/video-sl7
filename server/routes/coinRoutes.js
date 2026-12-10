const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireAuth } = require('../middleware/auth');
const { publicApiCache } = require('../utils/cache');
const {
  generateOrderIdentifiers,
  isValidUpiId,
  buildUpiIntentUrl,
  buildGpayIntentUrl,
  isAutoVerificationReady,
  verifyWebhookHmac,
  verifyAirpaySecureHash,
  createAirpayUpiQrOrder,
  createInternationalCheckoutSession,
  checkProviderPaymentStatus,
} = require('../utils/upiPayment');

const router = express.Router();

async function getEffectivePaymentConfig() {
  const { PaymentConfig } = getAdminModels();
  const doc = await PaymentConfig.findOne({ key: 'default' }).lean();
  const merchantUpiId = String(doc?.merchantUpiId || process.env.UPI_MERCHANT_ID || '').trim();
  const merchantName = String(
    doc?.merchantName || process.env.UPI_MERCHANT_NAME || 'DONGHUA TAMIL'
  ).trim();
  const verificationProvider =
    doc?.verificationProvider || process.env.PAYMENT_VERIFICATION_PROVIDER || 'none';
  const qrExpiryMinutes = Math.min(60, Math.max(3, Number(doc?.qrExpiryMinutes) || 15));
  const upiEnabled = doc?.upiEnabled !== undefined ? Boolean(doc.upiEnabled) : true;
  const internationalEnabled =
    doc?.internationalEnabled !== undefined ? Boolean(doc.internationalEnabled) : true;
  const usdExchangeRate = Math.max(1, Number(doc?.usdExchangeRate) || 84);
  return {
    merchantUpiId,
    merchantName,
    verificationProvider,
    qrExpiryMinutes,
    upiEnabled,
    internationalEnabled,
    usdExchangeRate,
    merchantConfigured: isValidUpiId(merchantUpiId),
    autoVerificationConfigured: isAutoVerificationReady(verificationProvider),
  };
}

function resolveItemCoinPrice(doc) {
  if (!doc || doc.accessType !== 'premium') return 0;
  return Math.max(1, Math.floor(Number(doc.coinPrice) || 10));
}

function resolvePackageUsdPrice(pkg, usdExchangeRate = 84) {
  if (Number(pkg?.priceUsd) > 0) {
    return Number(Number(pkg.priceUsd).toFixed(2));
  }
  return Math.max(0.5, Number((Number(pkg?.priceInr || 0) / Math.max(1, usdExchangeRate)).toFixed(2)));
}

function serializePackage(pkg, usdExchangeRate = 84) {
  return {
    id: String(pkg._id),
    name: pkg.name,
    coins: pkg.coins,
    priceInr: pkg.priceInr,
    priceUsd: resolvePackageUsdPrice(pkg, usdExchangeRate),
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
    paymentRegion: doc.paymentRegion || 'indian',
    paymentMethod: doc.paymentMethod || 'upi_qr',
    checkoutUrl: doc.checkoutUrl || '',
    upiString: doc.upiString || '',
    merchantUpiId: doc.merchantUpiId || '',
    merchantName: doc.merchantName || 'DONGHUA TAMIL',
    status: doc.status,
    gatewayProvider: doc.gatewayProvider || 'none',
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
      description: `Purchased ${completedOrder.packageName} (${completedOrder.coins} Coins via UPI)`,
      purchaseId: completedOrder._id,
      balanceAfter: updatedUser.coinBalance,
    });
  }

  return { order: completedOrder, user: updatedUser };
}

/**
 * GET /api/coins/payment-config
 * Public safe UPI checkout configuration (never exposes secret keys).
 */
router.get('/payment-config', async (req, res) => {
  try {
    const config = await getEffectivePaymentConfig();
    res.json({
      upiEnabled: config.upiEnabled,
      internationalEnabled: config.internationalEnabled,
      usdExchangeRate: config.usdExchangeRate,
      merchantConfigured: config.merchantConfigured,
      merchantName: config.merchantName,
      verificationProvider: config.verificationProvider,
      autoVerificationConfigured: config.autoVerificationConfigured,
      qrExpiryMinutes: config.qrExpiryMinutes,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load payment configuration' });
  }
});

/**
 * GET /api/coins/packages
 * Public endpoint returning configurable active coin packages.
 */
router.get('/packages', async (req, res) => {
  try {
    const config = await getEffectivePaymentConfig();
    const cacheKey = `coin_packages_${config.usdExchangeRate}`;
    const cached = publicApiCache.get(cacheKey);
    if (cached) {
      res.set('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
      return res.json(cached);
    }

    const { CoinPackage } = getAdminModels();
    const list = await CoinPackage.find({ active: true }).sort({ sortOrder: 1, coins: 1 }).lean();
    const payload = list.map((pkg) => serializePackage(pkg, config.usdExchangeRate));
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
 * Creates a dynamic UPI QR order for a selected coin package.
 * Never credits coins upfront; awaits verified provider/webhook confirmation.
 */
router.post('/orders', requireAuth, async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.status(403).json({ error: 'Administrators already have full content access.' });
    }

    const packageId = String(req.body?.packageId || '').trim();
    const paymentRegion = req.body?.paymentRegion === 'international' ? 'international' : 'indian';
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ error: 'Please select a valid coin package.' });
    }

    const [{ CoinPackage }, config] = await Promise.all([
      Promise.resolve(getAdminModels()),
      getEffectivePaymentConfig(),
    ]);

    if (paymentRegion === 'indian' && !config.upiEnabled) {
      return res.status(503).json({ error: 'Indian UPI payments are currently paused by the Admin.' });
    }
    if (paymentRegion === 'international' && !config.internationalEnabled) {
      return res.status(503).json({ error: 'International payments are currently paused by the Admin.' });
    }

    const pkg = await CoinPackage.findOne({ _id: packageId, active: true }).lean();
    if (!pkg) {
      return res.status(404).json({ error: 'Selected coin package is not available.' });
    }

    const { orderId, transactionRef } = generateOrderIdentifiers();
    const expiresAt = new Date(Date.now() + config.qrExpiryMinutes * 60 * 1000);
    const isInternational = paymentRegion === 'international';
    const orderCurrency = isInternational ? 'USD' : pkg.currency || 'INR';
    const orderAmount = isInternational
      ? resolvePackageUsdPrice(pkg, config.usdExchangeRate)
      : Number(pkg.priceInr);
    const paymentMethod = isInternational ? 'card_international' : 'upi_qr';

    let upiString = '';
    let checkoutUrl = '';
    let gatewayOrderId = '';

    if (isInternational) {
      const origin = req.headers.origin || process.env.CLIENT_ORIGIN || '';
      const returnUrl = origin ? `${origin.replace(/\/$/, '')}/wallet` : '';
      const session = await createInternationalCheckoutSession({
        provider: config.verificationProvider,
        orderId,
        amount: orderAmount,
        currency: orderCurrency,
        description: `${pkg.name} — ${pkg.coins} Coins`,
        buyerEmail: req.account.email,
        buyerPhone: req.account.mobileNumber,
        returnUrl,
      });
      checkoutUrl = session.checkoutUrl || '';
      gatewayOrderId = session.gatewayOrderId || '';
    } else {
      upiString = config.merchantConfigured
        ? buildUpiIntentUrl({
            upiId: config.merchantUpiId,
            merchantName: config.merchantName,
            transactionRef,
            amount: orderAmount,
            note: `${pkg.coins} Coins - ${orderId}`,
          })
        : '';

      if (config.verificationProvider === 'airpay' && config.autoVerificationConfigured) {
        const airpayQr = await createAirpayUpiQrOrder({
          orderId,
          amount: orderAmount,
          buyerEmail: req.account.email,
          buyerPhone: req.account.mobileNumber,
        });
        if (airpayQr?.upiString) {
          upiString = airpayQr.upiString;
        }
        if (airpayQr?.gatewayOrderId) {
          gatewayOrderId = airpayQr.gatewayOrderId;
        }
      } else if (
        config.verificationProvider === 'razorpay' &&
        config.autoVerificationConfigured &&
        process.env.RAZORPAY_KEY_ID &&
        process.env.RAZORPAY_KEY_SECRET
      ) {
        try {
          const auth = Buffer.from(
            `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
          ).toString('base64');
          const rpRes = await fetch('https://api.razorpay.com/v1/orders', {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: Math.round(orderAmount * 100),
              currency: 'INR',
              receipt: orderId,
              notes: { transactionRef, packageId: String(pkg._id), userId: String(req.account.id) },
            }),
            signal: AbortSignal.timeout(7000),
          });
          if (rpRes.ok) {
            const rpData = await rpRes.json();
            gatewayOrderId = rpData.id || '';
          }
        } catch {
          // Keep local order creation clean; reconciliation handles retries
        }
      }
    }

    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.create({
      userId: req.account.id,
      orderId,
      transactionRef,
      packageId: pkg._id,
      packageName: pkg.name,
      coins: pkg.coins,
      amount: orderAmount,
      currency: orderCurrency,
      paymentRegion,
      paymentMethod,
      checkoutUrl,
      upiString,
      merchantUpiId: isInternational ? '' : config.merchantUpiId,
      merchantName: config.merchantName,
      status: 'pending',
      gatewayProvider: config.verificationProvider,
      gatewayOrderId,
      expiresAt,
    });

    const serialized = serializePurchase(order);
    res.status(201).json({
      order: serialized,
      paymentRegion,
      paymentMethod,
      checkoutUrl,
      upiIntentUrl: upiString,
      gpayIntentUrl: buildGpayIntentUrl(upiString),
      merchantConfigured: config.merchantConfigured,
      autoVerificationConfigured: config.autoVerificationConfigured,
      gatewayReady: config.autoVerificationConfigured,
      message: isInternational
        ? config.autoVerificationConfigured
          ? 'Complete your international card/wallet payment using the secure checkout link.'
          : 'International order created. Connect Airpay, Razorpay, or Cashfree keys in backend env vars to activate live global card checkout.'
        : config.autoVerificationConfigured
          ? 'Scan the QR code with Google Pay or any UPI app to complete payment.'
          : config.merchantConfigured
            ? 'Dynamic QR generated. Connect an authorized UPI merchant webhook/API provider in backend env vars for automatic instant verification.'
            : 'Merchant UPI ID is not configured yet. Ask Admin to set the verified Merchant UPI ID in Admin Panel → Payments.',
    });
  } catch (err) {
    console.error('Create coin order error:', err);
    res.status(500).json({ error: 'Unable to prepare coin purchase order.' });
  }
});

/**
 * GET /api/coins/orders/:orderId/status
 * Checks live payment status, expires stale QRs, and reconciles verified gateway payments.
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
      // Check gateway one final time before marking expired in case user paid just before timeout
      const finalCheck = await checkProviderPaymentStatus(order, config);
      if (finalCheck.verified) {
        const result = await verifyAndCompleteCoinPurchase(order._id, {
          gatewayProvider: config.verificationProvider,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: finalCheck.gatewayPaymentId,
        });
        const freshUser =
          result?.user ||
          (await User.findById(req.account.id).select('coinBalance').lean());
        return res.json({
          order: serializePurchase(result?.order || order),
          coinBalance: Math.max(0, Number(freshUser?.coinBalance) || 0),
          autoVerificationConfigured: config.autoVerificationConfigured,
        });
      }

      order.status = 'expired';
      await order.save();
    } else if (['pending', 'processing'].includes(order.status) && config.autoVerificationConfigured) {
      const check = await checkProviderPaymentStatus(order, config);
      if (check.verified) {
        const result = await verifyAndCompleteCoinPurchase(order._id, {
          gatewayProvider: config.verificationProvider,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: check.gatewayPaymentId,
        });
        const freshUser =
          result?.user ||
          (await User.findById(req.account.id).select('coinBalance').lean());
        return res.json({
          order: serializePurchase(result?.order || order),
          coinBalance: Math.max(0, Number(freshUser?.coinBalance) || 0),
          autoVerificationConfigured: config.autoVerificationConfigured,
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
      autoVerificationConfigured: config.autoVerificationConfigured,
    });
  } catch (err) {
    console.error('Check order status error:', err);
    res.status(500).json({ error: 'Unable to verify payment status right now.' });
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

/**
 * POST /api/coins/webhook/:provider
 * Server-to-server payment notification endpoint with HMAC-SHA256 verification.
 * Validates signature, order reference, and exact amount before atomic coin credit.
 */
router.post('/webhook/:provider', async (req, res) => {
  try {
    const provider = String(req.params.provider || '').trim();
    const body = req.body || {};

    if (provider === 'airpay') {
      if (!verifyAirpaySecureHash(body)) {
        return res.status(401).json({ error: 'Invalid Airpay webhook signature.' });
      }
      const orderId = String(body.TRANSACTIONID || body.orderid || '').trim();
      const gatewayPaymentId = String(body.APTRANSACTIONID || body.ap_transactionid || '').trim();
      const paidAmountInr = Number(body.AMOUNT ?? body.amount);
      const txStatus = String(body.TRANSACTIONSTATUS ?? body.status ?? '').trim();

      const { CoinPurchase } = getUserModels();
      const order = await CoinPurchase.findOne({
        $or: [
          ...(orderId ? [{ orderId }] : []),
          ...(gatewayPaymentId ? [{ gatewayOrderId: gatewayPaymentId }] : []),
        ],
      });
      if (!order) {
        return res.status(404).json({ error: 'Matching order not found.' });
      }

      if (['400', '401', '402', '403', '502'].includes(txStatus)) {
        await CoinPurchase.updateOne(
          { _id: order._id, status: { $in: ['pending', 'processing'] } },
          {
            $set: {
              status: 'failed',
              failureReason: String(body.MESSAGE || 'Payment failed or cancelled at Airpay'),
            },
          }
        );
        return res.json({ received: true, status: 'failed' });
      }

      if (txStatus !== '200') {
        return res.json({ received: true, ignored: true });
      }

      if (
        !Number.isFinite(paidAmountInr) ||
        Math.round(paidAmountInr * 100) !== Math.round(Number(order.amount) * 100)
      ) {
        return res.status(400).json({ error: 'Payment amount mismatch.' });
      }

      const result = await verifyAndCompleteCoinPurchase(order._id, {
        gatewayProvider: 'airpay',
        gatewayOrderId: gatewayPaymentId || order.gatewayOrderId,
        gatewayPaymentId,
      });

      return res.json({
        received: true,
        completed: Boolean(result),
        orderId: order.orderId,
      });
    }

    const secret =
      process.env.PAYMENT_WEBHOOK_SECRET ||
      (provider === 'razorpay' ? process.env.RAZORPAY_WEBHOOK_SECRET : '') ||
      (provider === 'cashfree' ? process.env.CASHFREE_CLIENT_SECRET : '');

    const signature =
      req.headers['x-razorpay-signature'] ||
      req.headers['x-webhook-signature'] ||
      req.headers['x-signature'] ||
      '';

    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    if (!secret || !verifyWebhookHmac(rawBody, signature, secret)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const orderId = String(
      body.orderId ||
        body.payload?.order?.entity?.receipt ||
        body.data?.order?.order_id ||
        ''
    ).trim();
    const transactionRef = String(body.transactionRef || '').trim();
    const gatewayOrderId = String(
      body.gatewayOrderId || body.payload?.payment?.entity?.order_id || ''
    ).trim();
    const gatewayPaymentId = String(
      body.gatewayPaymentId ||
        body.payload?.payment?.entity?.id ||
        body.data?.payment?.cf_payment_id ||
        ''
    ).trim();
    const paidAmountInr = Number(
      body.amountInr ??
        (body.payload?.payment?.entity?.amount
          ? Number(body.payload.payment.entity.amount) / 100
          : body.data?.payment?.payment_amount)
    );
    const eventStatus = String(
      body.status ||
        body.payload?.payment?.entity?.status ||
        body.data?.payment?.payment_status ||
        ''
    ).toLowerCase();

    const { CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findOne({
      $or: [
        ...(orderId ? [{ orderId }] : []),
        ...(transactionRef ? [{ transactionRef }] : []),
        ...(gatewayOrderId ? [{ gatewayOrderId }] : []),
      ],
    });

    if (!order) {
      return res.status(404).json({ error: 'Matching order not found.' });
    }

    if (eventStatus === 'failed') {
      await CoinPurchase.updateOne(
        { _id: order._id, status: { $in: ['pending', 'processing'] } },
        { $set: { status: 'failed', failureReason: String(body.reason || 'Payment failed') } }
      );
      return res.json({ received: true, status: 'failed' });
    }

    if (!['captured', 'paid', 'success', 'completed'].includes(eventStatus)) {
      return res.json({ received: true, ignored: true });
    }

    if (
      !Number.isFinite(paidAmountInr) ||
      Math.round(paidAmountInr * 100) !== Math.round(Number(order.amount) * 100)
    ) {
      return res.status(400).json({ error: 'Payment amount mismatch.' });
    }

    const result = await verifyAndCompleteCoinPurchase(order._id, {
      gatewayProvider: provider,
      gatewayOrderId: gatewayOrderId || order.gatewayOrderId,
      gatewayPaymentId,
    });

    res.json({
      received: true,
      completed: Boolean(result),
      orderId: order.orderId,
    });
  } catch (err) {
    console.error('Payment webhook error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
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

const paymentLinks = require('../utils/paymentLinks');
const { resolvePackageBenefits } = require('../utils/packageBenefits');
const liveGoldTest = require('../utils/liveGoldCheckout');
const { csrfOriginGuard } = require('../middleware/security');
const { validAdUrl, resolveProviderKey, resolveLaunchMode, hasLaunchTarget, launchVersion, sessionMatchesProvider, destinationKeysEqual, isKnownDestinationKey, matchesApprovedProviderReturn, ensureRewardDestination, defaultRewardCooldownMinutes, resolveRewardCooldownMinutes } = require('../utils/rewardAds');
const { connectDatabases } = require('../config/db');
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { requireAuth, requirePermission, resolveAccountFromReq } = require('../middleware/auth');
const { publicApiCache } = require('../utils/cache');
const {
  getRazorpayEnvStatus,
  providerConfigured,
  createRazorpayOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  checkRazorpayOrderStatus,
} = require('../utils/razorpay');
const {
  roundCoins,
  hashValue,
  signAdSessionToken,
  verifyAdSessionToken,
  signVerifiedClaimToken,
  verifyVerifiedClaimToken,
  resolveItemCoinRequirement,
  extractUserCoinBalances,
  creditUserCoins,
  debitUserCoins,
  activateAdFreeSubscription,
} = require('../utils/coinService');

const router = express.Router();
// Production wallets must never be credited from a test-mode Razorpay key.
function productionPaymentAllowed() {
  const production = process.env.VERCEL_ENV ? process.env.VERCEL_ENV === 'production' : process.env.NODE_ENV === 'production';
  return !production || (process.env.RAZORPAY_KEY_ID?.trim().startsWith('rzp_live_') &&
    Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()));
}

router.use('/orders', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

async function getEffectivePaymentConfig({ fresh = false } = {}) {
  const cached = !fresh && publicApiCache.get('effective_payment_config');
  if (cached) return cached;

  const { PaymentConfig, RewardProvider } = getAdminModels();
  let [doc, dbProviders] = await Promise.all([
    PaymentConfig.findOne({ key: 'default' }).lean(),
    RewardProvider.find({}).sort({ displayOrder: 1, createdAt: 1, _id: 1 }).lean(),
  ]);
  doc = await ensureRewardDestination(PaymentConfig, doc);
  const rzpEnv = getRazorpayEnvStatus();
  const envOverride =
    process.env.CASHFREE_ENV === 'sandbox'
      ? 'sandbox'
      : process.env.CASHFREE_ENV === 'production'
        ? 'production'
        : null;
  const cashfreeMode = envOverride || (doc?.cashfreeMode === 'sandbox' ? 'sandbox' : 'production');
  const indiaEnabled = doc?.indiaEnabled !== undefined ? Boolean(doc.indiaEnabled) : true;
  const sriLankaEnabled = doc?.sriLankaEnabled !== undefined ? Boolean(doc.sriLankaEnabled) : true;
  const sriLankaCurrency = doc?.sriLankaCurrency === 'LKR' ? 'LKR' : 'USD';
  const lkrExchangeRate = Math.max(0.1, Number(doc?.lkrExchangeRate) || 3.55);
  const usdExchangeRate = Math.max(1, Number(doc?.usdExchangeRate) || 84);
  const orderExpiryMinutes = Math.min(60, Math.max(3, Number(doc?.orderExpiryMinutes) || 15));

  const adsEnabled = doc?.adsEnabled !== undefined ? Boolean(doc.adsEnabled) : true;
  const watchAdShortUrl = String(doc?.watchAdShortUrl || '').trim();
  const watchAdShortUrl1 = String(doc?.watchAdShortUrl1 ?? doc?.watchAdShortUrl ?? '').trim();
  const watchAdShortUrl2 = String(doc?.watchAdShortUrl2 || '').trim();
  const watchAdShortUrl3 = String(doc?.watchAdShortUrl3 || '').trim();
  const watchAdEnabled1 = doc?.watchAdEnabled1 !== undefined ? Boolean(doc.watchAdEnabled1) : true;
  const watchAdEnabled2 = doc?.watchAdEnabled2 !== undefined ? Boolean(doc.watchAdEnabled2) : true;
  const watchAdEnabled3 = doc?.watchAdEnabled3 !== undefined ? Boolean(doc.watchAdEnabled3) : true;
  const watchAdApiKey1 = String(doc?.watchAdApiKey1 || process.env.AD_SLOT_1_API_KEY || '').trim();
  const watchAdApiKey2 = String(doc?.watchAdApiKey2 || process.env.AD_SLOT_2_API_KEY || '').trim();
  const watchAdApiEndpoint1 = String(doc?.watchAdApiEndpoint1 || '').trim();
  const watchAdApiEndpoint2 = String(doc?.watchAdApiEndpoint2 || '').trim();
  const slot1HasTarget = Boolean(watchAdShortUrl1 || (watchAdApiKey1 && watchAdApiEndpoint1));
  const slot2HasTarget = Boolean(watchAdShortUrl2 || (watchAdApiKey2 && watchAdApiEndpoint2));
  const activeAdProviders = [
    watchAdEnabled1 && slot1HasTarget
      ? { providerIndex: 1, shortUrl: watchAdShortUrl1 || watchAdApiEndpoint1 }
      : null,
    watchAdEnabled2 && slot2HasTarget
      ? { providerIndex: 2, shortUrl: watchAdShortUrl2 || watchAdApiEndpoint2 }
      : null,
    watchAdEnabled3 && watchAdShortUrl3 ? { providerIndex: 3, shortUrl: watchAdShortUrl3 } : null,
  ].filter(Boolean);
  const watchAdDestinationKey = String(doc.watchAdDestinationKey).trim();
  const watchAdPreviousDestinationKeys = Array.isArray(doc.watchAdPreviousDestinationKeys)
    ? doc.watchAdPreviousDestinationKeys : [];
  const silverRewardPerAd = Math.min(1000, Math.max(0.01, roundCoins(doc?.silverRewardPerAd ?? 5) || 5));
  const adMinWatchSeconds = Math.min(180, Math.max(5, Math.floor(Number(doc?.adMinWatchSeconds) || 15)));
  const adCooldownSeconds = Math.min(3600, Math.max(0, Math.floor(Number(doc?.adCooldownSeconds ?? 0))));
  const adCycleCooldownHours = Math.min(72, Math.max(0, Number(doc?.adCycleCooldownHours ?? 12)));
  const defaultCooldownMinutes = Math.round(adCycleCooldownHours * 60);
  const adCooldownMinutes1 = Math.min(
    10080,
    Math.max(0, Math.floor(Number(doc?.adCooldownMinutes1 ?? defaultCooldownMinutes)))
  );
  const adCooldownMinutes2 = Math.min(
    10080,
    Math.max(0, Math.floor(Number(doc?.adCooldownMinutes2 ?? defaultCooldownMinutes)))
  );
  const adCooldownMinutes3 = Math.min(
    10080,
    Math.max(0, Math.floor(Number(doc?.adCooldownMinutes3 ?? defaultCooldownMinutes)))
  );
  const adReward1 = Math.min(1000, Math.max(0, roundCoins(doc?.adReward1 ?? 0))) || silverRewardPerAd;
  const adReward2 = Math.min(1000, Math.max(0, roundCoins(doc?.adReward2 ?? 0))) || silverRewardPerAd;
  const adReward3 = Math.min(1000, Math.max(0, roundCoins(doc?.adReward3 ?? 0))) || silverRewardPerAd;
  const adDailyLimit = Math.min(500, Math.max(1, Math.floor(Number(doc?.adDailyLimit) || 6)));

  let adProviders = [];
  if (Array.isArray(dbProviders) && dbProviders.length > 0) {
    adProviders = dbProviders.map((prov, idx) => {
      const slotApiKey = resolveProviderKey(prov, idx + 1);
      const launchMode = resolveLaunchMode(prov, idx + 1, slotApiKey);
      return {
        id: String(prov._id),
        name: prov.name,
        slug: prov.slug,
        providerIndex: idx + 1,
        shortUrl: String(prov.shortUrl || '').trim(),
        enabled: Boolean(prov.active),
        launchMode,
        active: Boolean(prov.active),
        rewardCoins: Math.min(1000, Math.max(0.01, roundCoins(prov.silverReward) || 5)),
        cooldownMinutes: resolveRewardCooldownMinutes(prov, idx + 1),
        dailyClaimLimit: Math.min(100, Math.max(1, Math.floor(Number(prov.dailyClaimLimit ?? 1)))),
        verificationMethod: prov.verificationMethod || 'redirect_return',
        verificationDurationSec: Math.min(180, Math.max(5, Math.floor(Number(prov.verificationDurationSec ?? 15)))),
        apiKey: slotApiKey,
        apiEndpoint: String(prov.apiEndpoint || '').trim(),
        legacyReturnKey: String(prov.legacyReturnKey || '').trim(),
      };
    });
  } else {
    adProviders = [1, 2, 3, 4, 5, 6, 7, 8].map((idx) => {
      const shortUrl =
        idx === 1
          ? watchAdShortUrl1
          : String(doc?.[`watchAdShortUrl${idx}`] || '').trim();
      const enabled =
        doc?.[`watchAdEnabled${idx}`] !== undefined ? Boolean(doc[`watchAdEnabled${idx}`]) : true;
      const apiKey = String(
        doc?.[`watchAdApiKey${idx}`] || process.env[`AD_SLOT_${idx}_API_KEY`] || ''
      ).trim();
      const apiEndpoint = String(doc?.[`watchAdApiEndpoint${idx}`] || '').trim();
      const cooldownMinutes = defaultRewardCooldownMinutes(idx);
      const rewardCoins =
        Math.min(1000, Math.max(0, roundCoins(doc?.[`adReward${idx}`] ?? 0))) || silverRewardPerAd;

      return {
        providerIndex: idx,
        name: `Ad Link ${idx}`,
        shortUrl,
        enabled,
        launchMode: resolveLaunchMode({}, idx, apiKey),
        rewardCoins,
        cooldownMinutes,
        dailyClaimLimit: adDailyLimit,
        apiKey,
        apiEndpoint,
      };
    });
  }

  const effectiveActiveProviders = adProviders
    .filter((p) => p.enabled && hasLaunchTarget(p))
    .map((p) => ({
      id: p.id || '',
      name: p.name || `Ad Link ${p.providerIndex}`,
      providerIndex: p.providerIndex,
      shortUrl: p.shortUrl || p.apiEndpoint,
      rewardCoins: p.rewardCoins,
      cooldownMinutes: p.cooldownMinutes,
      dailyClaimLimit: p.dailyClaimLimit,
    }));

  const bannersDisabled = false;
  const socialBarEnabled = true;
  const popunderEnabled = doc?.popunderEnabled !== undefined ? Boolean(doc.popunderEnabled) : true;
  const popunderIntervalHours = Math.min(168, Math.max(1, Number(doc?.popunderIntervalHours) || 24));
  const nativeBannerBelowPlayer =
    doc?.nativeBannerBelowPlayer !== undefined ? Boolean(doc.nativeBannerBelowPlayer) : true;

  const resolved = {
    gateway: 'razorpay',
    cashfreeMode,
    indiaEnabled,
    sriLankaEnabled,
    sriLankaCurrency,
    lkrExchangeRate,
    usdExchangeRate,
    orderExpiryMinutes,
    cashfreeConfigured: rzpEnv.razorpayConfigured,
    razorpayConfigured: rzpEnv.razorpayConfigured,
    adsEnabled,
    watchAdShortUrl: effectiveActiveProviders[0]?.shortUrl || watchAdShortUrl,
    activeAdProviders: effectiveActiveProviders,
    adProviders,
    bannersDisabled,
    socialBarEnabled,
    popunderEnabled,
    popunderIntervalHours,
    nativeBannerBelowPlayer,
    watchAdDestinationKey,
    watchAdPreviousDestinationKeys,
    silverRewardPerAd,
    adReward1,
    adReward2,
    adReward3,
    adMinWatchSeconds,
    adCooldownSeconds,
    adCycleCooldownHours,
    adCooldownMinutes1,
    adCooldownMinutes2,
    adCooldownMinutes3,
    adDailyLimit,
  };
  publicApiCache.set('effective_payment_config', resolved, 15 * 1000);
  return resolved;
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
  const { goldCoins: totalGoldCoins, baseGoldCoins, bonusGoldCoins,
    silverCoins: totalSilverCoins, baseSilverCoins, bonusSilverCoins, adFree, adFreeDays } = resolvePackageBenefits(pkg);

  return {
    id: String(pkg._id),
    planKey: pkg.planKey || '',
    name: pkg.name,
    description: pkg.description || '',
    baseCoins: baseGoldCoins,
    bonusCoins: bonusGoldCoins,
    coins: totalGoldCoins,
    baseGoldCoins,
    bonusGoldCoins,
    goldCoins: totalGoldCoins,
    baseSilverCoins,
    bonusSilverCoins,
    silverCoins: totalSilverCoins,
    adFree,
    adFreeDays,
    priceInr: pkg.priceInr,
    priceLkr: resolvePackageLkrPrice(pkg, config.lkrExchangeRate),
    priceUsd: resolvePackageUsdPrice(pkg, config.usdExchangeRate),
    currency: pkg.currency || 'INR',
    badge: pkg.badge || '',
    active: pkg.active !== false,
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
    goldCoins: doc.goldCoins ?? doc.coins ?? 0,
    silverCoins: roundCoins(doc.silverCoins ?? 0),
    bonusGold: doc.bonusGold ?? 0,
    bonusSilver: roundCoins(doc.bonusSilver ?? 0),
    adFree: Boolean(doc.adFree),
    adFreeDays: doc.adFreeDays ?? 0,
    amount: doc.amount,
    currency: doc.currency || 'INR',
    currencyCode: doc.currencyCode || '356',
    paymentCountry: doc.paymentCountry || 'IN',
    paymentMethod: doc.paymentMethod || 'cashfree_checkout',
    paymentSessionId: doc.paymentSessionId || '',
    checkoutUrl: doc.checkoutUrl || '',
    status: doc.status,
    gatewayProvider: doc.gatewayProvider || 'cashfree',
    gatewayOrderId: doc.gatewayOrderId || '',
    gatewayPaymentId: doc.gatewayPaymentId || '',
    refunds: doc.refunds || [],
    failureReason: doc.failureReason || '',
    expiresAt: doc.expiresAt || null,
    completedAt: doc.completedAt || null,
    createdAt: doc.createdAt,
  };
}

function serializeTransaction(doc) {
  return {
    id: String(doc._id),
    coinType: doc.coinType === 'silver' ? 'silver' : 'gold',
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
 * Modular gateway verification hook for authorized payment providers.
 * Only credits Gold Coins after verified gateway confirmation and atomic status transition.
 */
async function verifyAndCompleteCoinPurchase(
  purchaseId,
  { gatewayProvider, gatewayOrderId, gatewayPaymentId, paymentMethod }
) {
  const { CoinPurchase } = getUserModels();
  if (!productionPaymentAllowed()) throw new Error('Live Razorpay credentials required for production credit');
  if (!gatewayOrderId || !gatewayPaymentId || gatewayProvider !== 'razorpay') return null;
  return CoinPurchase.db.transaction(async session => {
    // A failed attempt or a closed window can precede a successful capture.
    const completedOrder = await CoinPurchase.findOneAndUpdate(
      {
        _id: purchaseId, gatewayProvider, gatewayOrderId,
        status: { $in: ['pending', 'processing', 'expired', 'failed', 'cancelled'] },
        'refunds.paymentId': { $ne: gatewayPaymentId },
      },
      { $set: { status: 'completed', gatewayPaymentId, ...(paymentMethod ? { paymentMethod } : {}), completedAt: new Date(), failureReason: '' } },
      { new: true, session }
    );
    if (!completedOrder) return null;

    const goldToCredit = Math.max(0, Number(completedOrder.goldCoins ?? completedOrder.coins) || 0);
    const silverToCredit = roundCoins(Math.max(0, Number(completedOrder.silverCoins) || 0));
    let latestUser = null;

    if (goldToCredit > 0) {
      const goldRes = await creditUserCoins({
        session,
        userId: completedOrder.userId,
        coinType: 'gold',
        coins: goldToCredit,
        type: 'purchase',
        description: `Purchased ${completedOrder.packageName} (${goldToCredit} Gold Coins)`,
        purchaseId: completedOrder._id,
      });
      if (!goldRes?.user) throw new Error('Purchase benefit could not be applied');
      latestUser = goldRes.user;
    }

    if (silverToCredit > 0) {
      const silverRes = await creditUserCoins({
        session,
        userId: completedOrder.userId,
        coinType: 'silver',
        coins: silverToCredit,
        type: 'purchase',
        description: `Purchased ${completedOrder.packageName} (${silverToCredit} Silver Coins)`,
        purchaseId: completedOrder._id,
      });
      if (!silverRes?.user) throw new Error('Purchase benefit could not be applied');
      latestUser = silverRes.user;
    }

    if (completedOrder.adFree && Number(completedOrder.adFreeDays) > 0) {
      const subRes = await activateAdFreeSubscription({
        session,
        userId: completedOrder.userId,
        planId: completedOrder.packageId ? String(completedOrder.packageId) : '',
        planName: completedOrder.packageName,
        amount: completedOrder.amount,
        goldCoins: goldToCredit,
        silverCoins: silverToCredit,
        bonusGold: Number(completedOrder.bonusGold) || 0,
        bonusSilver: roundCoins(completedOrder.bonusSilver || 0),
        adFreeDays: Number(completedOrder.adFreeDays) || 30,
        purchaseId: completedOrder._id,
      });
      if (!subRes?.user) throw new Error('Purchase benefit could not be applied');
      latestUser = subRes.user;
    }

    return { order: completedOrder, user: latestUser };
  });
}

/**
 * GET /api/coins/payment-config
 * Public payment configuration (never exposes secret keys).
 */
router.get('/payment-config', async (req, res) => {
  try {
    const config = await getEffectivePaymentConfig();
    res.json({
      gateway: 'razorpay',
      razorpayConfigured: config.razorpayConfigured,
      cashfreeConfigured: config.cashfreeConfigured,
      cashfreeMode: config.cashfreeMode,
      indiaEnabled: config.indiaEnabled,
      sriLankaEnabled: config.sriLankaEnabled,
      sriLankaCurrency: config.sriLankaCurrency,
      lkrExchangeRate: config.lkrExchangeRate,
      usdExchangeRate: config.usdExchangeRate,
      orderExpiryMinutes: config.orderExpiryMinutes,
      bannersDisabled: config.bannersDisabled,
      socialBarEnabled: config.socialBarEnabled,
      popunderEnabled: config.popunderEnabled,
      popunderIntervalHours: config.popunderIntervalHours,
      nativeBannerBelowPlayer: config.nativeBannerBelowPlayer,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load Cashfree configuration' });
  }
});

/**
 * GET /api/coins/packages
 * Public endpoint returning configurable active coin packages.
 */
router.get('/packages', async (req, res) => {
  try {
    const config = await getEffectivePaymentConfig();
    const cacheKey = `coin_packages_cf_${config.lkrExchangeRate}_${config.usdExchangeRate}`;
    const cached = publicApiCache.get(cacheKey);
    if (cached) {
      res.set('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
      return res.json(cached);
    }

    const { CoinPackage } = getAdminModels();
    const list = await CoinPackage.find({ active: true }).sort({ sortOrder: 1, coins: 1 }).lean();
    const seenPrices = new Set();
    const deduped = [];
    for (const pkg of list) {
      const key = Number(pkg.priceInr);
      if (seenPrices.has(key)) continue;
      seenPrices.add(key);
      deduped.push(serializePackage(pkg, config));
    }
    const payload = deduped;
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
        silverBalance: 0,
        totalSilverEarned: 0,
        totalSilverSpent: 0,
        goldBalance: 0,
        totalGoldPurchased: 0,
        totalGoldSpent: 0,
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
      User.findById(userId)
        .select(
          'silverBalance totalSilverEarned totalSilverSpent goldBalance totalGoldPurchased totalGoldSpent coinBalance totalCoinsPurchased totalCoinsSpent adFreeSubscription'
        )
        .lean(),
      EpisodeUnlock.find({ userId }).sort({ unlockedAt: -1 }).limit(100).lean(),
      CoinPurchase.find({ userId }).sort({ createdAt: -1 }).limit(30).lean(),
      CoinTransaction.find({ userId }).sort({ createdAt: -1 }).limit(80).lean(),
    ]);

    const { silverBalance, goldBalance } = extractUserCoinBalances(userDoc);
    const totalGoldPurchased = Math.max(
      0,
      Number(userDoc?.totalGoldPurchased ?? userDoc?.totalCoinsPurchased) || 0
    );
    const totalGoldSpent = Math.max(
      0,
      Number(userDoc?.totalGoldSpent ?? userDoc?.totalCoinsSpent) || 0
    );
    const sub = userDoc?.adFreeSubscription || {};
    const subExpiresAt = sub.expiresAt ? new Date(sub.expiresAt) : null;
    const hasAdFreeAccess = Boolean(
      sub.status === 'active' && subExpiresAt && subExpiresAt.getTime() > Date.now()
    );
    const adFreeRemainingDays = hasAdFreeAccess
      ? Math.max(1, Math.ceil((subExpiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
      : 0;

    res.json({
      role: 'user',
      silverBalance,
      totalSilverEarned: roundCoins(Math.max(0, Number(userDoc?.totalSilverEarned) || 0)),
      totalSilverSpent: roundCoins(Math.max(0, Number(userDoc?.totalSilverSpent) || 0)),
      goldBalance,
      totalGoldPurchased,
      totalGoldSpent,
      coinBalance: goldBalance,
      totalCoinsPurchased: totalGoldPurchased,
      totalCoinsSpent: totalGoldSpent,
      hasAdFreeAccess,
      adFreeSubscription: {
        status: hasAdFreeAccess ? 'active' : sub.status === 'active' ? 'expired' : sub.status || 'none',
        planId: sub.planId || '',
        planName: sub.planName || '',
        activatedAt: sub.activatedAt || null,
        expiresAt: sub.expiresAt || null,
        remainingDays: adFreeRemainingDays,
      },
      unlockedCount: unlocks.length,
      unlockedItems: unlocks.map((u) => ({
        id: String(u._id),
        targetType: u.targetType,
        targetId: u.targetId,
        contentSlug: u.contentSlug,
        episodeNumber: u.episodeNumber,
        title: u.title,
        coinType: u.coinType === 'silver' ? 'silver' : 'gold',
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

function formatCooldownLabel(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

const COMPLETION_METHODS = ['destination_return', 'destination_return_auth'];
function hasVerifiedAdCompletion(session) {
  return session?.status === 'verified' && Boolean(session.verifiedAt) &&
    COMPLETION_METHODS.includes(session.verificationMethod) &&
    (!session.steps?.length || session.steps.some(step =>
      step.status === 'verified' && COMPLETION_METHODS.includes(step.verificationMethod)));
}
function serializeAdSessionForClient(session, userId) {
  if (!session) return null;
  const isVerified = hasVerifiedAdCompletion(session);
  const claimToken = isVerified
    ? signVerifiedClaimToken(session.sessionId, userId, new Date(session.verifiedAt).getTime())
    : '';
  return {
    sessionId: session.sessionId,
    providerIndex: session.providerIndex || 1,
    token: claimToken,
    watchAdUrl: isVerified ? '' : session.steps?.[0]?.shortUrl || '',
    activeStepUrl: isVerified ? '' : session.steps?.[0]?.shortUrl || '',
    rewardCoins: session.rewardCoins,
    status: session.status === 'verified' && !isVerified ? (session.verificationMethod === 'postback' ? 'started' : 'retry') : session.status,
    verified: isVerified,
    expiresAt: session.expiresAt,
  };
}

async function getUserAdScheduleState(userId, config) {
  const { AdRewardSession, AdLinkCooldown, CoinTransaction } = getUserModels();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const now = new Date();
  const nowMs = now.getTime();

  const [todayClaims, cooldownDocs, activeSessions] = await Promise.all([
    CoinTransaction.countDocuments({
      userId,
      coinType: 'silver',
      type: 'ad_reward',
      createdAt: { $gte: startOfDay },
    }),
    AdLinkCooldown.find({ userId }).lean(),
    AdRewardSession.find({
      userId,
      status: { $in: ['started', 'verified'] },
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const cooldownMap = new Map(cooldownDocs.map((c) => [Number(c.providerIndex), c]));
  const sessionMap = new Map();
  for (const s of activeSessions) {
    const pIdx = Number(s.providerIndex) || 1;
    if (!sessionMap.has(pIdx)) {
      sessionMap.set(pIdx, s);
    }
  }

  const remainingToday = Math.max(0, config.adDailyLimit - todayClaims);
  const links = (config.adProviders || []).map((provider) => {
    const cd = cooldownMap.get(provider.providerIndex);
    const cooldownUntilMs = cd?.cooldownUntil ? new Date(cd.cooldownUntil).getTime() : 0;
    const cooldownRemainingSec =
      cooldownUntilMs > nowMs ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0;
    const candidate = sessionMap.get(provider.providerIndex);
    const activeSessionDoc = candidate && sessionMatchesProvider(candidate, provider) ? candidate : null;

    return {
      providerIndex: provider.providerIndex,
      enabled: provider.enabled,
      configured: Boolean(provider.enabled && hasLaunchTarget(provider)),
      rewardCoins: provider.rewardCoins,
      cooldownMinutes: provider.cooldownMinutes,
      cooldownRemainingSec,
      cooldownUntil: cooldownRemainingSec > 0 ? new Date(cooldownUntilMs).toISOString() : null,
      lastClaimedAt: cd?.lastClaimedAt || null,
      available:
        config.adsEnabled &&
        provider.enabled &&
        hasLaunchTarget(provider) &&
        cooldownRemainingSec === 0 &&
        remainingToday > 0,
      activeSession: serializeAdSessionForClient(activeSessionDoc, userId),
    };
  });

  const configuredLinks = links.filter((l) => l.configured);
  const anyAvailable = configuredLinks.some((l) => l.cooldownRemainingSec === 0);
  const minCooldownSec =
    !anyAvailable && configuredLinks.length > 0
      ? Math.min(...configuredLinks.map((l) => l.cooldownRemainingSec))
      : 0;

  const sessionsByProvider = {};
  for (const link of links) {
    sessionsByProvider[link.providerIndex] = link.activeSession || null;
  }

  return {
    todayClaims,
    remainingToday,
    cooldownRemainingSec: minCooldownSec,
    links,
    sessionsByProvider,
  };
}

/**
 * GET /api/coins/ads/config
 * Returns Smart Link ad reward settings + independent per-link cooldowns & active sessions.
 */
router.get('/ads/config', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    const config = await getEffectivePaymentConfig({ fresh: true });

    if (req.account.role === 'admin') {
      return res.json({
        adsEnabled: config.adsEnabled,
        watchAdConfigured: config.activeAdProviders.length > 0,
        watchAdUrl: config.activeAdProviders[0]?.shortUrl || '',
        totalAdSteps: config.activeAdProviders.length,
        silverRewardPerAd: config.silverRewardPerAd,
        adCooldownSeconds: config.adCooldownSeconds,
        adCycleCooldownHours: config.adCycleCooldownHours,
        adDailyLimit: config.adDailyLimit,
        todayClaims: 0,
        remainingToday: config.adDailyLimit,
        cooldownRemainingSec: 0,
        serverTime: new Date().toISOString(),
        links: (config.adProviders || []).map((p) => ({
          providerIndex: p.providerIndex,
          enabled: p.enabled,
          configured: Boolean(p.enabled && hasLaunchTarget(p)),
          rewardCoins: p.rewardCoins,
          cooldownMinutes: p.cooldownMinutes,
          cooldownRemainingSec: 0,
          cooldownUntil: null,
          available: Boolean(p.enabled && hasLaunchTarget(p)),
          activeSession: null,
        })),
      });
    }

    const { todayClaims, remainingToday, cooldownRemainingSec, links } = await getUserAdScheduleState(
      req.account.id,
      config
    );

    res.json({
      adsEnabled: config.adsEnabled,
      watchAdConfigured: config.activeAdProviders.length > 0,
      watchAdUrl: config.activeAdProviders[0]?.shortUrl || '',
      totalAdSteps: config.activeAdProviders.length,
      silverRewardPerAd: config.silverRewardPerAd,
      adCooldownSeconds: config.adCooldownSeconds,
      adCycleCooldownHours: config.adCycleCooldownHours,
      adDailyLimit: config.adDailyLimit,
      todayClaims,
      remainingToday,
      cooldownRemainingSec,
      serverTime: new Date().toISOString(),
      links,
    });
  } catch (err) {
    console.error('Get ad config error:', err);
    res.status(500).json({ error: 'Unable to load Silver Coin ad settings.' });
  }
});

/**
 * Calls the configured URL shortener API (Slots 1 & 2) to generate a fresh per-session
 * rewarded short link, with retry and graceful fallback to the static shortUrl.
 */
async function generateDynamicShortAdUrl({ shortUrl, apiKey, apiEndpoint, destinationUrl }) {
  if (!apiKey || !destinationUrl) return shortUrl;
  let endpoint = String(apiEndpoint || '').trim();
  if (!endpoint && shortUrl) {
    try {
      endpoint = `${new URL(shortUrl).origin}/api`;
    } catch {
      return shortUrl;
    }
  }
  if (!endpoint) return shortUrl;

  const separator = endpoint.includes('?') ? '&' : '?';
  const requestUrl = `${endpoint}${separator}api=${encodeURIComponent(apiKey)}&url=${encodeURIComponent(destinationUrl)}`;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(requestUrl, { signal: controller.signal });
      clearTimeout(timer);
      const data = await resp.json().catch(() => null);
      const candidate = String(
        data?.shortenedUrl || data?.shorturl || data?.short_url || data?.url || ''
      ).trim();
      if (resp.ok && validAdUrl(candidate)) {
        return candidate;
      }
    } catch (err) {
      clearTimeout(timer);
      if (attempt === 2) {
        console.warn('Dynamic ad shortener API fallback:', err?.message || err);
      }
    }
  }
  return shortUrl;
}

/**
 * POST /api/coins/ads/start
 * Creates a single-use HMAC-signed ad reward session for an independent Smart Link (1, 2, or 3).
 */
router.post('/ads/start', requireAuth, async (req, res) => {
  try {
    if (req.account.role === 'admin') {
      return res.status(403).json({ error: 'Administrators do not need Silver Coin ad rewards.' });
    }

    // A paid Ad-Free subscription suppresses unsolicited ads, not
    // voluntary Silver Coin reward sessions. All normal limits and verification apply.
    const config = await getEffectivePaymentConfig({ fresh: true });
    if (!config.adsEnabled) {
      return res.status(503).json({ error: 'Silver Coin ad rewards are currently paused by the Admin.' });
    }
    if (!config.activeAdProviders.length) {
      return res.status(503).json({
        error: 'Watch Ad Links are not configured or enabled in Admin Panel yet.',
      });
    }

    const { AdRewardSession } = getUserModels();
    const { todayClaims, links } = await getUserAdScheduleState(req.account.id, config);

    if (todayClaims >= config.adDailyLimit) {
      return res.status(429).json({
        error: `Daily limit of ${config.adDailyLimit} ad rewards reached. Come back tomorrow!`,
      });
    }

    const requestedIndex = req.body?.providerIndex ? Number(req.body.providerIndex) : null;
    const maxAllowedIndex = Math.max(6, config.adProviders.length);
    if (
      requestedIndex !== null &&
      (!Number.isInteger(requestedIndex) || requestedIndex < 1 || requestedIndex > maxAllowedIndex)
    ) {
      return res.status(400).json({ error: 'Invalid Smart Link provider selected.' });
    }

    const targetLink = requestedIndex
      ? links.find((l) => l.providerIndex === requestedIndex)
      : links.find((l) => l.configured && l.cooldownRemainingSec === 0) || links.find((l) => l.configured);

    if (!targetLink || !targetLink.configured) {
      return res.status(404).json({
        error: `Ad Link ${requestedIndex || ''} is not configured or enabled.`,
      });
    }

    if (targetLink.cooldownRemainingSec > 0) {
      return res.status(429).json({
        error: `Ad Link ${targetLink.providerIndex} unlocks in ${formatCooldownLabel(targetLink.cooldownRemainingSec)}.`,
        cooldownRemainingSec: targetLink.cooldownRemainingSec,
        providerIndex: targetLink.providerIndex,
      });
    }

    const providerCfg = config.adProviders.find((p) => p.providerIndex === targetLink.providerIndex);
    let now = new Date();
    const isHttps = Boolean(
      req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL
    );

    // If there is already a verified session for this exact link, return it so user can claim
    const existingVerified = await AdRewardSession.findOne({
      userId: req.account.id,
      providerIndex: targetLink.providerIndex,
      status: 'verified',
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });

    if (hasVerifiedAdCompletion(existingVerified)) {
      const claimToken = signVerifiedClaimToken(
        existingVerified.sessionId,
        req.account.id,
        new Date(existingVerified.verifiedAt).getTime()
      );
      return res.status(200).json({
        sessionId: existingVerified.sessionId,
        providerIndex: targetLink.providerIndex,
        token: claimToken,
        watchAdUrl: '',
        activeStepUrl: '',
        rewardCoins: existingVerified.rewardCoins,
        status: 'verified',
        verified: true,
        expiresAt: existingVerified.expiresAt,
      });
    }

    const origin =
      process.env.CLIENT_ORIGIN?.split(',')[0]?.trim() ||
      `${isHttps ? 'https' : req.protocol}://${req.get('host')}`;
    const sessionId = `AD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const destinationUrl = `${origin.replace(/\/+$/, '')}/watch-ad-complete/${encodeURIComponent(
      config.watchAdDestinationKey
    )}?sid=${encodeURIComponent(sessionId)}`;

    let launchUrl = providerCfg.shortUrl;
    if (providerCfg.launchMode === 'api' && providerCfg.apiKey) {
      launchUrl = await generateDynamicShortAdUrl({
        shortUrl: providerCfg.shortUrl,
        apiKey: providerCfg.apiKey,
        apiEndpoint: providerCfg.apiEndpoint,
        destinationUrl,
      });
    }

    if (!validAdUrl(launchUrl)) {
      return res.status(503).json({ error: 'Unable to generate a valid ad link. Please try again.' });
    }

    // Start the minimum duration after any external link-generation latency.
    now = new Date();
    if (existingVerified) {
      // Older postback code could mark the session verified without verifying
      // its active step. It cannot be credited; let the user watch again.
      await AdRewardSession.updateOne({ _id: existingVerified._id, status: 'verified' },
        { $set: { status: 'expired', rejectionReason: 'Incomplete legacy verification; new ad requested' } });
    }
    // Expire any older un-claimed 'started' sessions for THIS specific providerIndex only
    await AdRewardSession.updateMany(
      {
        userId: req.account.id,
        providerIndex: targetLink.providerIndex,
        status: 'started',
      },
      { $set: { status: 'expired' } }
    );

    const token = signAdSessionToken(sessionId, req.account.id);
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

    const created = await AdRewardSession.create({
      userId: req.account.id,
      sessionId,
      providerIndex: targetLink.providerIndex,
      providerId: providerCfg.id || '',
      launchVersion: launchVersion(providerCfg),
      tokenHash: hashValue(token),
      callbackTokenHash: '',
      verificationMethod: 'destination_return',
      rewardCoins: providerCfg.rewardCoins,
      minWatchSeconds: Math.max(config.adMinWatchSeconds, Number(providerCfg.verificationDurationSec) || 0),
      totalSteps: 1,
      currentStep: 1,
      steps: [
        {
          stepNumber: 1,
          providerIndex: targetLink.providerIndex,
          shortUrl: launchUrl,
          status: 'active',
          startedAt: now,
          verifiedAt: null,
          claimedAt: null,
          verificationMethod: '',
          rejectionReason: '',
        },
      ],
      status: 'started',
      startedAt: now,
      expiresAt,
      ipHash: hashValue(req.ip || ''),
      userAgentHash: hashValue(req.headers['user-agent'] || ''),
    });

    res.cookie('donghua_ad_session', `${sessionId}.${token}`, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      maxAge: 30 * 60 * 1000,
      path: '/',
    });

    res.status(201).json({
      sessionId,
      providerIndex: targetLink.providerIndex,
      token,
      watchAdUrl: launchUrl,
      activeStepUrl: launchUrl,
      rewardCoins: created.rewardCoins,
      status: 'started',
      verified: false,
      expiresAt,
    });
  } catch (err) {
    console.error('Start ad session error:', err);
    res.status(500).json({ error: 'Unable to start ad reward session.' });
  }
});

/**
 * GET /api/coins/ads/verify-return
 * Destination URL pasted into external URL shorteners.
 * Verifies destination key + signed HttpOnly session cookie + server-side duration before marking verified.
 */
async function verifyAdReturn(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const providedKey = String(req.query?.key || '').trim();
  const isJsonMode = req.query?.mode === 'json' || req.method === 'POST';
  const autoClaim = req.method === 'POST' && req.body?.autoClaim === true;
  const rawCookie = String(req.cookies?.donghua_ad_session || '').trim();
  const dotIdx = rawCookie.indexOf('.');
  const cookieSessionId = dotIdx > 0 ? rawCookie.slice(0, dotIdx) : '';
  const cookieToken = dotIdx > 0 ? rawCookie.slice(dotIdx + 1) : '';
  const explicitId = String(req.body?.sessionId || req.query?.sid || '').trim();
  const tabToken = String(req.body?.token || '').trim();
  let sessionId = explicitId || cookieSessionId;
  // One tab's return must never consume another tab's session cookie.
  const token = tabToken || (sessionId === cookieSessionId ? cookieToken : '');
  const clearMatchingCookie = () => {
    if (cookieSessionId && cookieSessionId === sessionId) {
      res.clearCookie('donghua_ad_session', { path: '/' });
    }
  };

  const respondStatus = (status, extra = {}) => {
    if (isJsonMode) return res.json({ status, sessionId, returnProtocol: 7, ...extra });
    const stepParam = extra.step ? `&step=${encodeURIComponent(extra.step)}` : '';
    const providerParam = extra.providerIndex ? `&providerIndex=${encodeURIComponent(extra.providerIndex)}` : '';
    return res.redirect(`/user?coin=silver&adStatus=${encodeURIComponent(status)}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''}${stepParam}${providerParam}`);
  };

  try {
    const config = await getEffectivePaymentConfig({ fresh: true });
    const knownDestination = isKnownDestinationKey(providedKey, config);
    const isApprovedLegacyKey = config.adProviders.some(provider =>
      provider.enabled && provider.launchMode === 'direct' && destinationKeysEqual(providedKey, provider.legacyReturnKey));
    if (!knownDestination && !isApprovedLegacyKey) {
      // Diagnostic only, for the admin history. Never learn/approve a key or
      // mark an ad verified from a rejected request.
      if (autoClaim && sessionId && /^[0-9a-f]{32}$/i.test(providedKey)) {
        const owner = await resolveAccountFromReq(req);
        if (owner && ['user','artist'].includes(owner.role)) {
          const { AdRewardSession } = getUserModels();
          await AdRewardSession.updateOne(
            { sessionId, userId: owner.id, status: 'started', expiresAt: { $gt: new Date() } },
            { $set: { rejectionReason: `Unrecognized destination (not verified): ${providedKey.toLowerCase()}` } }
          ).catch(() => {});
        }
      }
      return respondStatus('invalid_destination');
    }
    const { AdRewardSession } = getUserModels();
    // Automatic credit is a wallet write, so additionally require the current
    // authenticated account even if the original signed return token exists.
    const autoAccount = autoClaim ? await resolveAccountFromReq(req) : null;
    if (autoClaim && (!autoAccount || !['user', 'artist'].includes(autoAccount.role))) {
      return respondStatus('no_session');
    }
    let session = null;
    let verifiedViaToken = false;

    if (sessionId && token) {
      session = await AdRewardSession.findOne({ sessionId });
      if (!session || !verifyAdSessionToken(token, sessionId, String(session.userId)) || session.tokenHash !== hashValue(token)) {
        return respondStatus('invalid_session');
      }
      verifiedViaToken = true;
    } else {
      const account = autoAccount || await resolveAccountFromReq(req);
      if (!account || !['user', 'artist'].includes(account.role)) return respondStatus('no_session');
      if (sessionId) {
        session = await AdRewardSession.findOne({ sessionId, userId: account.id });
      } else {
        // Legacy static URLs may have no tab token after an external redirect.
        // Only a single unambiguous, unexpired started session can be recovered.
        const pending = await AdRewardSession.find({
          userId: account.id, status: 'started', expiresAt: { $gt: new Date() },
        }).sort({ createdAt: -1 }).limit(2);
        if (pending.length !== 1) return respondStatus(pending.length > 1 ? 'ambiguous_session' : 'no_session');
        session = pending[0];
      }
      if (!session) return respondStatus('no_session');
      sessionId = session.sessionId;
    }

    if (autoClaim && String(session.userId) !== String(autoAccount.id)) return respondStatus('no_session');
    // An admin-approved old direct URL belongs to one provider only, never
    // an arbitrary callback key or an unrelated user's active session.
    if (!knownDestination) {
      const owner = autoAccount || await resolveAccountFromReq(req);
      if (!owner || !['user','artist'].includes(owner.role) || String(owner.id) !== String(session.userId)) {
        return respondStatus('no_session');
      }
      const provider = config.adProviders.find(p => String(p.id) === String(session.providerId));
      if (!matchesApprovedProviderReturn(providedKey, session, provider)) return respondStatus('invalid_destination');
    }
    const details = { providerIndex: Number(session.providerIndex) || 1 };
    const alreadyClaimed = () => {
      clearMatchingCookie();
      return respondStatus('claimed', { ...details, ...(autoClaim ? {
        claimed: true, alreadyClaimed: true, coinsEarned: session.rewardCoins,
      } : {}) });
    };
    const finishVerified = async (verifiedSession) => {
      if (!hasVerifiedAdCompletion(verifiedSession)) return respondStatus('completion_required', details);
      if (!autoClaim) {
        clearMatchingCookie();
        return respondStatus('verified', { ...details, step: verifiedSession.steps?.find(step => step.status === 'verified')?.stepNumber || 1 });
      }
      try {
        const result = await creditVerifiedAdSession(verifiedSession, autoAccount.id, config);
        if (result.code === 200) {
          clearMatchingCookie();
          return respondStatus('claimed', { ...details, ...result.body });
        }
        if (result.code === 409 || result.code === 429) {
          const latest = await AdRewardSession.findOne({ sessionId, userId: autoAccount.id });
          if (latest?.status === 'claimed') return alreadyClaimed();
        }
        // A valid ad must remain claimable if the wallet write is blocked.
        // Never report a successful credit until the transaction commits.
        return respondStatus('verified', { ...details, claimPending: true, claimError: result.body.error });
      } catch (error) {
        console.error('Automatic Silver reward credit failed:', error.message);
        return respondStatus('error', { ...details, claimPending: true });
      }
    };
    if (session.status === 'claimed') return alreadyClaimed();
    if (Date.now() >= new Date(session.expiresAt).getTime()) {
      await AdRewardSession.updateOne(
        { _id: session._id, status: { $in: ['started', 'verified'] } },
        { $set: { status: 'expired', rejectionReason: 'Session expired before return' } }
      );
      clearMatchingCookie();
      return respondStatus('expired', details);
    }
    if (session.status === 'verified') {
      // A signed provider postback may arrive before the browser returns.
      // Require the recognized destination return as well before wallet credit.
      if (session.verificationMethod === 'postback') {
        const idx = session.steps?.findIndex(step => step.status === 'verified' && step.verificationMethod === 'postback') ?? -1;
        if (session.steps?.length && idx < 0) return respondStatus('completion_required', details);
        const method = verifiedViaToken ? 'destination_return' : 'destination_return_auth';
        const returned = await AdRewardSession.findOneAndUpdate(
          { _id: session._id, status: 'verified', verificationMethod: 'postback', expiresAt: { $gt: new Date() } },
          { $set: { verificationMethod: method, ...(idx >= 0 ? { [`steps.${idx}.verificationMethod`]: method } : {}) } }, { new: true });
        if (returned) return await finishVerified(returned);
        const latest = await AdRewardSession.findOne({ sessionId });
        if (latest?.status === 'claimed') return alreadyClaimed();
        return latest ? await finishVerified(latest) : respondStatus('expired', details);
      }
      return await finishVerified(session);
    }
    if (session.status !== 'started') return respondStatus('expired', details);

    const steps = Array.isArray(session.steps) ? session.steps : [];
    const activeIdx = steps.findIndex((step) => step.status === 'active');
    const activeStep = activeIdx >= 0 ? steps[activeIdx] : null;
    if (steps.length && !activeStep) return respondStatus('no_session', details);
    const elapsedMs = Date.now() - new Date(activeStep?.startedAt || session.startedAt).getTime();
    const requiredMs = Math.max(5, Number(session.minWatchSeconds) || 15) * 1000;
    if (!Number.isFinite(elapsedMs) || elapsedMs < requiredMs) {
      const reason = 'Returned before minimum watch time';
      await AdRewardSession.updateOne({ _id: session._id, status: 'started' }, { $set: {
        status: 'rejected', rejectionReason: reason,
        ...(activeIdx >= 0 ? { [`steps.${activeIdx}.status`]: 'rejected', [`steps.${activeIdx}.rejectionReason`]: reason } : {}),
      } });
      clearMatchingCookie();
      return respondStatus('too_fast', details);
    }

    const method = verifiedViaToken ? 'destination_return' : 'destination_return_auth';
    const now = new Date();
    const updated = await AdRewardSession.findOneAndUpdate(
      { _id: session._id, status: 'started', expiresAt: { $gt: now } },
      { $set: {
        status: 'verified', verifiedAt: now, verificationMethod: method, rejectionReason: '',
        ...(activeIdx >= 0 ? {
          [`steps.${activeIdx}.status`]: 'verified',
          [`steps.${activeIdx}.verifiedAt`]: now,
          [`steps.${activeIdx}.verificationMethod`]: method,
        } : {}),
      } }, { new: true }
    );
    if (!updated) {
      const latest = await AdRewardSession.findOne({ sessionId });
      if (latest?.status === 'claimed') return alreadyClaimed();
      if (latest?.status === 'verified') return await finishVerified(latest);
      clearMatchingCookie();
      return respondStatus('expired', details);
    }
    return await finishVerified(updated);
  } catch (err) {
    console.error('Watch Ad verify-return error:', err);
    return respondStatus('error');
  }
}
router.get('/ads/verify-return', verifyAdReturn);
router.post('/ads/verify-return', csrfOriginGuard, verifyAdReturn);
// Old browser builds can still call this route; never let time alone grant coins.
router.post('/ads/complete-visit', csrfOriginGuard, (_req, res) => {
  res.set('Cache-Control', 'private, no-store');
  return res.status(403).json({ status: 'completion_required', error: 'Complete the advertisement and return through its completion link.' });
});

/**
 * GET /api/coins/ads/postback
 * Optional S2S postback endpoint when an external shortener supports postbacks.
 */
router.get('/ads/postback', async (req, res) => {
  try {
    // The destination key is public in short links; it is not a postback secret.
    const expectedSecret = String(process.env.SMART_LINK_POSTBACK_SECRET || '').trim();
    const providedSecret = String(req.query?.secret || req.query?.key || req.headers['x-postback-secret'] || '').trim();
    if (!expectedSecret) return res.status(503).json({ error: 'Postback verification is not configured.' });
    if (providedSecret !== expectedSecret) return res.status(403).json({ error: 'Invalid postback secret.' });
    const sessionId = String(req.query?.subid || req.query?.sessionId || '').trim();
    if (!sessionId) return res.status(400).json({ error: 'Missing sessionId.' });
    const { AdRewardSession } = getUserModels();
    const session = await AdRewardSession.findOne({ sessionId });
    if (!session) return res.status(404).json({ error: 'Ad session not found.' });
    if (session.status === 'verified' || session.status === 'claimed') return res.json({ ok: true });
    const now = new Date();
    const steps = Array.isArray(session.steps) ? session.steps : [];
    const idx = steps.findIndex(step => step.status === 'active');
    const elapsed = now.getTime() - new Date(steps[idx]?.startedAt || session.startedAt).getTime();
    if (session.status !== 'started' || new Date(session.expiresAt) <= now || (steps.length && idx < 0) ||
        !Number.isFinite(elapsed) || elapsed < Math.max(5, Number(session.minWatchSeconds) || 15) * 1000) {
      return res.status(400).json({ error: 'Ad session is not eligible for verification.' });
    }
    const updated = await AdRewardSession.updateOne(
      { sessionId, status: 'started', expiresAt: { $gt: now } },
      { $set: { status: 'verified', verifiedAt: now, verificationMethod: 'postback',
        ...(idx >= 0 ? { [`steps.${idx}.status`]: 'verified', [`steps.${idx}.verifiedAt`]: now, [`steps.${idx}.verificationMethod`]: 'postback' } : {}),
      } }
    );
    if (!updated.modifiedCount) return res.status(409).json({ error: 'Ad session state changed; retry verification.' });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Postback error.' });
  }
});

/**
 * POST /api/coins/ads/cancel
 * Allows user to cancel an unverified started ad session (for a specific link or all links).
 */
router.post('/ads/cancel', requireAuth, async (req, res) => {
  try {
    const { AdRewardSession } = getUserModels();
    const providerIndex = req.body?.providerIndex ? Number(req.body.providerIndex) : null;
    const filter = { userId: req.account.id, status: 'started' };
    if (providerIndex && Number.isInteger(providerIndex) && providerIndex >= 1 && providerIndex <= 20) {
      filter.providerIndex = providerIndex;
    }
    await AdRewardSession.updateMany(
      filter,
      { $set: { status: 'expired', rejectionReason: 'Cancelled by user' } }
    );
    if (!providerIndex) res.clearCookie('donghua_ad_session', { path: '/' });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Unable to cancel ad session.' });
  }
});

/**
 * GET /api/coins/ads/active
 * Retrieves the authenticated user's active (started or verified) ad sessions from MongoDB
 * keyed by providerIndex (1, 2, 3) plus the latest session for backward compatibility.
 */
router.get('/ads/active', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    if (req.account.role === 'admin') {
      return res.json({ session: null, sessionsByProvider: {} });
    }

    const { AdRewardSession } = getUserModels();
    const now = new Date();

    // Auto-expire any stale sessions
    await AdRewardSession.updateMany(
      {
        userId: req.account.id,
        status: { $in: ['started', 'verified'] },
        expiresAt: { $lte: now },
      },
      { $set: { status: 'expired', rejectionReason: 'Session expired' } }
    );

    const config = await getEffectivePaymentConfig({ fresh: true });
    const activeSessions = await AdRewardSession.find({
      userId: req.account.id,
      status: { $in: ['verified', 'started'] },
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean();

    const sessionsByProvider = { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
    const currentSessions = activeSessions.filter((s) => sessionMatchesProvider(s, config.adProviders.find((p) => p.providerIndex === Number(s.providerIndex))));
    for (const s of currentSessions) {
      const pIdx = Number(s.providerIndex) || 1;
      if (!sessionsByProvider[pIdx]) {
        sessionsByProvider[pIdx] = serializeAdSessionForClient(s, req.account.id);
      }
    }

    const latest = currentSessions[0]
      ? serializeAdSessionForClient(currentSessions[0], req.account.id)
      : null;

    return res.json({
      session: latest,
      sessionsByProvider,
    });
  } catch (err) {
    console.error('Get active ad session error:', err);
    res.status(500).json({ error: 'Unable to check active ad session.' });
  }
});

/**
 * GET /api/coins/ads/status/:sessionId
 * Allows authenticated user to check whether their Smart Link session is server-verified.
 */
router.get('/ads/status/:sessionId', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    const sessionId = String(req.params.sessionId || '').trim();
    const { AdRewardSession } = getUserModels();
    const session = await AdRewardSession.findOne({ sessionId, userId: req.account.id }).lean();
    if (!session) {
      return res.status(404).json({ error: 'Ad session not found.' });
    }
    if (session.status === 'started' && Date.now() > new Date(session.expiresAt).getTime()) {
      await AdRewardSession.updateOne(
        { _id: session._id, status: 'started' },
        { $set: { status: 'expired', rejectionReason: 'Session expired' } }
      );
      return res.json({ sessionId, status: 'expired', verified: false, rewardCoins: session.rewardCoins });
    }
    res.json({
      sessionId,
      status: session.status === 'verified' && !hasVerifiedAdCompletion(session) ? (session.verificationMethod === 'postback' ? 'started' : 'retry') : session.status,
      verified: hasVerifiedAdCompletion(session),
      verificationMethod: session.verificationMethod,
      rewardCoins: session.rewardCoins,
      rejectionReason: session.rejectionReason || '',
    });
  } catch {
    res.status(500).json({ error: 'Unable to check ad session status.' });
  }
});

// Shared atomic wallet credit for a verified return and manual claim recovery.
async function creditVerifiedAdSession(session, userId, config) {
  const { AdRewardSession, AdLinkCooldown } = getUserModels();
  const steps = Array.isArray(session.steps) ? session.steps : [];
  const verifiedIdx = steps.findIndex(step => step.status === 'verified' && COMPLETION_METHODS.includes(step.verificationMethod));
  if (String(session.userId) !== String(userId) || !hasVerifiedAdCompletion(session)) {
    return { code: 403, body: { error: 'Advertisement completion has not been verified yet.' } };
  }
  const providerIndex = Number(session.providerIndex) || Number(steps[verifiedIdx]?.providerIndex) || 1;
  const now = new Date();
  const updateSet = {
    status: 'claimed',
    claimedAt: now,
    ...(verifiedIdx >= 0
      ? {
          [`steps.${verifiedIdx}.status`]: 'claimed',
          [`steps.${verifiedIdx}.claimedAt`]: now,
        }
      : {}),
  };

  const providerCfg = config.adProviders?.find((p) => p.providerIndex === providerIndex);
  const cooldownMinutes = Math.max(0, Number(providerCfg?.cooldownMinutes ?? defaultRewardCooldownMinutes(providerIndex)));
  const cooldownUntil = new Date(now.getTime() + cooldownMinutes * 60 * 1000);
  const cooldownRemainingSec = cooldownMinutes * 60;
  const { CoinTransaction } = getUserModels();
  // The reward state, actual wallet credit, transaction log and cooldown
  // must commit together. A DB failure must leave the reward claimable.
  const result = await AdRewardSession.db.transaction(async (dbSession) => {
    const existingCooldown = await AdLinkCooldown.findOne({
      userId, providerIndex,
    }).session(dbSession).lean();
    if (existingCooldown?.cooldownUntil && new Date(existingCooldown.cooldownUntil).getTime() > Date.now()) {
      const remaining = Math.ceil((new Date(existingCooldown.cooldownUntil).getTime() - Date.now()) / 1000);
      return { code: 429, error: `Ad Link ${providerIndex} is in cooldown. Unlocks in ${formatCooldownLabel(remaining)}.`, cooldownRemainingSec: remaining, providerIndex };
    }
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todayClaims = await CoinTransaction.countDocuments({
      userId, coinType: 'silver', type: 'ad_reward', createdAt: { $gte: startOfDay },
    }).session(dbSession);
    if (todayClaims >= config.adDailyLimit) return { code: 429, error: 'Daily ad reward limit reached. Come back tomorrow!' };
    const claimed = await AdRewardSession.findOneAndUpdate(
      { _id: session._id, status: 'verified', verificationMethod: { $in: COMPLETION_METHODS }, verifiedAt: session.verifiedAt, expiresAt: { $gt: new Date() } },
      { $set: updateSet }, { new: true, session: dbSession }
    );
    if (!claimed) return { code: 409, error: 'This ad reward was already claimed or expired.' };
    const credited = await creditUserCoins({
      session: dbSession, userId, coinType: 'silver',
      coins: claimed.rewardCoins, type: 'ad_reward',
      description: `Earned ${claimed.rewardCoins} Silver Coins via Ad Link ${providerIndex}`,
    });
    if (!credited?.user || !credited?.transaction) throw new Error('Silver reward wallet credit failed');
    await AdLinkCooldown.findOneAndUpdate(
      { userId, providerIndex },
      { $set: { lastClaimedAt: now, cooldownUntil, lastSessionId: claimed.sessionId } },
      { upsert: true, new: true, session: dbSession }
    );
    return { claimed, credited };
  });
  if (result.code) {
    const { code, ...body } = result;
    return { code, body };
  }
  const { claimed, credited } = result;

  return { code: 200, body: {
    claimed: true,
    providerIndex,
    cycleCompleted: true,
    cooldownMinutes,
    cooldownRemainingSec,
    cooldownUntil: cooldownRemainingSec > 0 ? cooldownUntil.toISOString() : null,
    coinsEarned: claimed.rewardCoins,
    silverBalance: credited?.user?.silverBalance ?? 0,
    totalSilverEarned: credited?.user?.totalSilverEarned ?? 0,
    transaction: credited?.transaction ? serializeTransaction(credited.transaction) : null,
  } };
}

/**
 * POST /api/coins/ads/claim
 * Checks a signed claim token, verified completion and credits Silver Coins once.
 */
router.post('/ads/claim', requireAuth, async (req, res) => {
  try {
    const sessionId = String(req.body?.sessionId || '').trim();
    const token = String(req.body?.token || '').trim();

    if (!sessionId || !token) {
      return res.status(400).json({ error: 'Invalid or missing ad reward token.' });
    }

    const { AdRewardSession } = getUserModels();
    const session = await AdRewardSession.findOne({ sessionId, userId: req.account.id });
    if (!session) {
      return res.status(404).json({ error: 'Ad reward session not found.' });
    }
    if (session.status === 'claimed') {
      await AdRewardSession.updateOne({ _id: session._id }, { $inc: { duplicateAttempts: 1 } });
      return res.status(409).json({ error: 'This ad reward has already been claimed.' });
    }
    if (Date.now() > new Date(session.expiresAt).getTime()) {
      await AdRewardSession.updateOne(
        { _id: session._id, status: { $in: ['started', 'verified'] } },
        { $set: { status: 'expired', rejectionReason: 'Session expired' } }
      );
      return res.status(400).json({ error: 'Ad session expired. Please start a new ad.' });
    }
    if (!hasVerifiedAdCompletion(session)) {
      await AdRewardSession.updateOne(
        { _id: session._id, status: 'started' },
        { $set: { rejectionReason: 'Attempted claim without verified ad completion' } }
      );
      return res.status(403).json({
        error: 'Advertisement completion has not been verified yet. Complete the Watch Ad process first.',
      });
    }

    const verifiedAtMs = new Date(session.verifiedAt).getTime();
    const isVerifiedClaimToken = verifyVerifiedClaimToken(token, sessionId, req.account.id, verifiedAtMs);
    const isOriginalToken =
      verifyAdSessionToken(token, sessionId, req.account.id) &&
      session.tokenHash === hashValue(token);

    if (!isVerifiedClaimToken && !isOriginalToken) {
      return res.status(403).json({ error: 'Ad verification failed. Refresh your verified session and try again.' });
    }

    const config = await getEffectivePaymentConfig({ fresh: true });
    const result = await creditVerifiedAdSession(session, req.account.id, config);
    return res.status(result.code).json(result.body);
  } catch (err) {
    console.error('Claim ad reward error:', err);
    res.status(500).json({ error: 'Unable to verify ad reward right now.' });
  }
});

/**
 * POST /api/coins/orders
 * Creates a Razorpay order for India (INR) or Sri Lanka (USD/LKR).
 * Never credits coins upfront; awaits verified Razorpay signature, Orders API, or Webhook confirmation.
 */
async function createOrder(req, res) {
  try {
    if (!productionPaymentAllowed()) return res.status(503).json({ error: 'Verified live checkout is not configured. Please do not pay using old links.' });
    if (!providerConfigured()) return res.status(500).json({ error: 'payment provider misconfigured' });
    if (req.account.role === 'admin') {
      return res.status(403).json({ error: 'Administrators already have full content access.' });
    }

    const packageId = String(req.body?.packageId || '').trim();
    const paymentCountry = 'IN';
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ error: 'Please select a valid coin package.' });
    }

    const [{ CoinPackage }, config] = await Promise.all([
      Promise.resolve(getAdminModels()),
      getEffectivePaymentConfig(),
    ]);

    if (!config.indiaEnabled) {
      return res.status(503).json({ error: 'Payments are currently paused by the Admin.' });
    }

    const pkg = await CoinPackage.findOne({ _id: packageId, active: true }).lean();
    if (!pkg) {
      return res.status(404).json({ error: 'Selected coin package is not available.' });
    }

    const currencyMeta = { currency: 'INR', currencyCode: '356' };
    const orderAmount = Number(pkg.priceInr);
    const benefits = resolvePackageBenefits(pkg);

    const ts = Date.now().toString(36).toUpperCase();
    const randA = crypto.randomBytes(4).toString('hex').toUpperCase();
    const randB = crypto.randomBytes(4).toString('hex').toUpperCase();
    const orderId = `DTRZ-${ts}-${randA}`;
    const transactionRef = `RZREF-${ts}-${randB}`;
    const useLink = paymentLinks.enabled();
    if (process.env.RAZORPAY_PAYMENT_LINKS && !useLink) {
      return res.status(503).json({ error: 'Payment Links require test mode.' });
    }
    const minutes = useLink ? Math.max(16, config.orderExpiryMinutes) : config.orderExpiryMinutes;
    const expiresAt = new Date(Date.now() + minutes * 60000);


    const { CoinPurchase } = getUserModels();
    // Do not take payment on a standalone MongoDB without transaction support.
    if (CoinPurchase.db?.getClient().topology?.description?.type === 'Single') {
      const hello = await CoinPurchase.db.db.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== 'isdbgrid') {
        return res.status(503).json({ error: 'Wallet purchases temporarily unavailable.' });
      }
    }
    const rzp = useLink
      ? await paymentLinks.create(CoinPurchase.db, { orderId, amount: orderAmount, expiresAt })
      : await createRazorpayOrder({
          receipt: orderId,
          amount: orderAmount,
          currency: currencyMeta.currency,
          notes: {
            order_id: orderId,
            orderId,
            coins: String(benefits.goldCoins),
          },
        });
    if (!rzp.ok) {
      return res.status(rzp.httpStatus || 502).json({ error: rzp.error || 'Razorpay order creation failed.' });
    }
    const { rzpOrderId: gatewayOrderId, amountSubunits } = rzp;

    const order = await CoinPurchase.create({
      userId: req.account.id,
      orderId,
      transactionRef,
      packageId: pkg._id,
      packageName: pkg.name,
      coins: benefits.goldCoins,
      goldCoins: benefits.goldCoins,
      silverCoins: benefits.silverCoins,
      bonusGold: benefits.bonusGoldCoins,
      bonusSilver: benefits.bonusSilverCoins,
      adFree: benefits.adFree,
      adFreeDays: benefits.adFreeDays,
      amount: orderAmount,
      currency: currencyMeta.currency,
      currencyCode: currencyMeta.currencyCode,
      paymentCountry,
      paymentMethod: useLink ? 'razorpay_link_test' : 'razorpay_checkout',
      paymentSessionId: gatewayOrderId,
      status: 'pending',
      gatewayProvider: 'razorpay',
      gatewayOrderId,
      expiresAt,
    });

    const serialized = serializePurchase(order);
    if (useLink) {
      return res.status(201).json({
        order: serialized, paymentLinkUrl: rzp.checkoutUrl, testMode: true, razorpayConfigured: true,
      });
    }
    res.status(201).json({
      order: serialized,
      order_id: gatewayOrderId,
      amount: amountSubunits,
      key_id: process.env.RAZORPAY_KEY_ID.trim(),
      razorpayConfigured: true,
      razorpayKeyId: process.env.RAZORPAY_KEY_ID.trim(),
      razorpayOrderId: gatewayOrderId,
      amountPaise: amountSubunits,
      currency: currencyMeta.currency,
      customer: {
        name: req.account.displayName || 'Donghua Member',
        email: req.account.email || '',
        contact: /^\+?\d{8,15}$/.test(req.account.mobileNumber || '') ? req.account.mobileNumber : '',
      },
      message: 'Payment order created. Click Pay Now to complete your purchase.',
    });
  } catch (err) {
    console.error('Create coin order error:', err);
    res.status(500).json({ error: 'Unable to prepare payment order.' });
  }
}
router.post('/orders', requireAuth, createOrder);
// Only an explicitly designated authenticated tester can reserve this fixed link.
router.get('/live-gold-test', requireAuth, liveGoldTest.status);
router.post('/live-gold-test/start', requireAuth, csrfOriginGuard, liveGoldTest.start);
router.post('/live-gold-test/recover', requireAuth, csrfOriginGuard, liveGoldTest.recoverPagePayment);
router.get('/live-gold-test/inspect/:paymentId', requireAuth, requirePermission('payments'), liveGoldTest.inspectPagePayment);
router.post('/live-gold-test/reconcile/:orderId', requireAuth, requirePermission('payments'), csrfOriginGuard, liveGoldTest.reconcilePagePayment);

/**
 * POST /api/coins/orders/:orderId/verify
 * Verifies Razorpay Checkout signature server-side and atomically credits coins once.
 */
async function verifyPayment(req, res) {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const razorpayOrderId = String(req.body?.razorpay_order_id || '').trim();
    const razorpayPaymentId = String(req.body?.razorpay_payment_id || '').trim();
    const razorpaySignature = String(req.body?.razorpay_signature || '').trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ error: 'Missing Razorpay payment verification details.' });
    }

    if (!providerConfigured()) return res.status(500).json({ error: 'payment provider misconfigured' });
    const { User, CoinPurchase } = getUserModels();
    const order = await CoinPurchase.findOne({
      userId: req.account.id,
      ...(orderId
        ? { $or: [{ orderId }, ...(mongoose.Types.ObjectId.isValid(orderId) ? [{ _id: orderId }] : [])] }
        : { gatewayProvider: 'razorpay', gatewayOrderId: razorpayOrderId }),
    });
    if (!order) {
      return res.status(404).json({ error: 'Payment order not found.' });
    }

    if (order.gatewayProvider === liveGoldTest.PROVIDER) {
      return res.status(409).json({ error: 'Live test confirmation is handled by its verified webhook.' });
    }

    if (!order.gatewayOrderId || order.gatewayOrderId !== razorpayOrderId) {
      return res.status(400).json({ error: 'Payment order mismatch.' });
    }

    if (
      !verifyRazorpayPaymentSignature({
        razorpayOrderId: order.gatewayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      })
    ) {
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    if (order.status === 'completed') {
      if (order.gatewayPaymentId && order.gatewayPaymentId !== razorpayPaymentId) {
        return res.status(400).json({ error: 'Payment ID mismatch.' });
      }
      const userDoc = await User.findById(req.account.id)
        .select('goldBalance silverBalance coinBalance adFreeSubscription')
        .lean();
      const { goldBalance, silverBalance } = extractUserCoinBalances(userDoc);
      const sub = userDoc?.adFreeSubscription || {};
      const hasAdFreeAccess = Boolean(
        sub.status === 'active' && sub.expiresAt && new Date(sub.expiresAt).getTime() > Date.now()
      );
      return res.json({
        verified: true,
        order: serializePurchase(order),
        coinBalance: goldBalance,
        goldBalance,
        silverBalance,
        hasAdFreeAccess,
        adFreeSubscription: sub,
      });
    }

    const check = await checkRazorpayOrderStatus(order, razorpayPaymentId);
    if (check.httpStatus) return res.status(check.httpStatus).json({ error: check.error });
    if (!check.verified) {
      const processing = await CoinPurchase.findOneAndUpdate(
        { _id: order._id, status: 'pending' },
        { $set: { status: 'processing' } },
        { new: true }
      );
      return res.status(202).json({ verified: false, order: serializePurchase(processing || order) });
    }

    const result = await verifyAndCompleteCoinPurchase(order._id, {
      gatewayProvider: 'razorpay',
      gatewayOrderId: razorpayOrderId,
      gatewayPaymentId: razorpayPaymentId,
    });

    if (!result) {
      const current = await CoinPurchase.findById(order._id);
      const user = await User.findById(req.account.id).select('goldBalance coinBalance').lean();
      return res.json({
        verified: current.status === 'completed', order: serializePurchase(current),
        coinBalance: extractUserCoinBalances(user).goldBalance,
      });
    }
    const freshUser =
      result?.user ||
      (await User.findById(req.account.id)
        .select('goldBalance silverBalance coinBalance adFreeSubscription')
        .lean());
    const { goldBalance, silverBalance } = extractUserCoinBalances(freshUser);
    const sub = freshUser?.adFreeSubscription || {};
    const hasAdFreeAccess = Boolean(
      sub.status === 'active' && sub.expiresAt && new Date(sub.expiresAt).getTime() > Date.now()
    );

    res.json({
      verified: true,
      order: serializePurchase(result?.order || order),
      coinBalance: goldBalance,
      goldBalance,
      silverBalance,
      hasAdFreeAccess,
      adFreeSubscription: sub,
    });
  } catch (err) {
    console.error('Verify Razorpay payment error:', err);
    res.status(500).json({ error: 'Unable to verify payment right now.' });
  }
}
router.post('/orders/:orderId/verify', requireAuth, verifyPayment);

/**
 * GET /api/coins/orders/:orderId/status
 * Checks live Razorpay order status, expires stale orders, and reconciles verified payments.
 */
async function orderStatus(req, res) {
  try {
    res.set('Cache-Control', 'private, no-store');
    const gatewayId = req.params.order_id;
    const orderId = String(gatewayId || req.params.orderId || '').trim();
    const { User, CoinPurchase } = getUserModels();

    let order = await CoinPurchase.findOne({
      userId: req.account.id,
      $or: [
        { orderId },
        ...(gatewayId ? [{ gatewayProvider: 'razorpay', gatewayOrderId: orderId }] : []),
        ...(mongoose.Types.ObjectId.isValid(orderId) ? [{ _id: orderId }] : []),
      ],
    });

    if (!order) {
      return res.status(404).json({ error: 'Payment order not found.' });
    }

    if (order.gatewayProvider === liveGoldTest.PROVIDER) {
      if (order.status !== 'completed') {
        // A hosted checkout return can trigger provider reconciliation from the
        // status endpoint too, rather than only reading a stale DB status.
        let recoveryStatus = 200;
        const recoveryResponse = { set() {}, status(code) { recoveryStatus = code; return this; }, json() { return this; } };
        await liveGoldTest.recoverPagePayment({ account: req.account, body: {
          orderId: order.orderId, returnPaymentId: String(req.query?.payment_id || ''),
        } }, recoveryResponse);
        if (recoveryStatus >= 500) res.set('Retry-After', '10');
        order = await CoinPurchase.findById(order._id) || order;
      }
      const userDoc = await User.findById(req.account.id).select('goldBalance silverBalance coinBalance adFreeSubscription').lean();
      const { goldBalance, silverBalance } = extractUserCoinBalances(userDoc);
      return res.json({ order: serializePurchase(order), coinBalance: goldBalance, goldBalance, silverBalance,
        adFreeSubscription: userDoc?.adFreeSubscription || {} });
    }

    // Status verification needs only gateway credentials; do not load or
    // initialize unrelated payment/reward settings on every return poll.
    const razorpayConfigured = getRazorpayEnvStatus().razorpayConfigured;
    let payments;
    const isLink = order.gatewayOrderId?.startsWith('plink_');
    const active = ['pending', 'processing'].includes(order.status);
    const recoverable = ['pending', 'processing', 'expired', 'failed', 'cancelled'].includes(order.status);
    if (recoverable) {
      const check = isLink
        ? await paymentLinks.check(CoinPurchase.db, order)
        : await checkRazorpayOrderStatus(order, undefined, { retries: 0, timeoutMs: 4500 });
      if (check.httpStatus) return res.status(check.httpStatus).json({ error: check.error });
      payments = check.payments || [];
      if (check.verified) {
        await verifyAndCompleteCoinPurchase(order._id, {
          gatewayProvider: 'razorpay',
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: check.gatewayPaymentId,
        });
      } else if (active && check.status === 'failed') {
        await CoinPurchase.updateOne({ _id: order._id, status: { $in: ['pending', 'processing'] } },
          { $set: { status: 'failed', failureReason: check.failureReason || 'Payment failed.' } });
      } else if (active && (isLink ? ['expired', 'cancelled'].includes(check.status)
        : order.expiresAt && Date.now() > order.expiresAt.getTime())) {
        await CoinPurchase.updateOne(
          { _id: order._id, status: { $in: ['pending', 'processing'] } },
          { $set: { status: 'expired' } }
        );
      }
      // Do not overwrite a webhook result with a stale in-memory order.
      order = await CoinPurchase.findById(order._id);
    }

    const userDoc = await User.findById(req.account.id).select('goldBalance coinBalance').lean();
    res.json({
      ...(gatewayId ? { payments } : {}),
      order: serializePurchase(order),
      coinBalance: extractUserCoinBalances(userDoc).goldBalance,
      razorpayConfigured,
    });
  } catch (err) {
    console.error('Check order status error:', err);
    res.status(500).json({ error: 'Unable to verify payment status right now.' });
  }
}
router.get('/orders/:orderId/status', requireAuth, orderStatus);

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
        paymentMethod: { $nin: ['razorpay_link_test', liveGoldTest.PROVIDER] },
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
 * POST /api/coins/razorpay/webhook
 * Official Razorpay Webhook:
 * Verifies x-razorpay-signature, checks order & exact amount, and credits coins once.
 */
async function razorpayWebhook(req, res) {
  res.locals.stage = 'signature';
  try {
    const signature = req.headers['x-razorpay-signature'] || '';
    // Some merchants register the main webhook URL rather than the legacy
    // live-test URL. Dispatch only after the distinct live signature matches.
    if (liveGoldTest.isLiveWebhook(req.rawBody, signature)) {
      return liveGoldTest.webhook({ headers: req.headers, body: req.rawBody }, res);
    }
    if (!getRazorpayEnvStatus().webhookSecretSet) {
      res.locals.stage = 'missing-webhook-secret';
      return res.status(503).json({ error: 'Webhook secret missing.' });
    }
    const rawBody = req.rawBody;

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
    }

    const body = req.body || {};
    const event = String(body.event || '').toLowerCase();
    const paymentEntity = body.payload?.payment?.entity || {};
    const orderEntity = body.payload?.order?.entity || {};

    const isLink = event === 'payment_link.paid';
    const link = body.payload?.payment_link?.entity;
    const gatewayOrderId = isLink ? link?.id : String(paymentEntity.order_id || orderEntity.id || '').trim();
    if (isLink && (!paymentLinks.enabled() || !/^plink_[a-zA-Z0-9]+$/.test(link?.id) ||
        link.status !== 'paid' || !paymentEntity.id)) {
      return res.json({ received: true, ignored: true });
    }
    const gatewayPaymentId = String(paymentEntity.id || '').trim();
    if (!['payment.failed', 'payment.captured', 'order.paid', 'refund.processed', 'payment_link.paid'].includes(event) ||
        (event !== 'refund.processed' && !gatewayOrderId)) {
      return res.json({ received: true, ignored: true });
    }
    res.locals.stage = 'database';
    await connectDatabases();
    const { CoinPurchase } = getUserModels();
    if (event === 'refund.processed') {
      const refund = body.payload?.refund?.entity;
      if (!refund?.id || !refund.payment_id || refund.status !== 'processed' ||
          !Number.isSafeInteger(refund.amount) || refund.amount <= 0 ||
          (gatewayPaymentId && gatewayPaymentId !== refund.payment_id)) {
        return res.status(400).json({ error: 'Invalid refund details.' });
      }
      const purchase = await CoinPurchase.findOne(gatewayOrderId && !paymentLinks.enabled()
        ? { gatewayOrderId, gatewayProvider: 'razorpay' }
        : { gatewayPaymentId: refund.payment_id, gatewayProvider: 'razorpay' });
      if (!purchase) return res.status(404).json({ error: 'Matching payment not found.' });
      if (refund.currency !== purchase.currency || refund.amount > Math.round(purchase.amount * 100)) {
        return res.status(400).json({ error: 'Refund amount or currency mismatch.' });
      }
      // Record each partial refund once. Do not claw back spent coins or unrelated plans.
      await CoinPurchase.updateOne(
        { _id: purchase._id, 'refunds.refundId': { $ne: refund.id } },
        { $push: { refunds: {
          refundId: refund.id, paymentId: refund.payment_id,
          amountPaise: refund.amount, processedAt: new Date(),
        } } }
      );
      return res.json({ received: true });
    }

    res.locals.stage = 'order-lookup';
    const order = await CoinPurchase.findOne({ gatewayOrderId, gatewayProvider: 'razorpay' });
    if (!order) {
      return res.status(404).json({ error: 'Matching order not found.' });
    }

    if (isLink && (order.orderId !== link.reference_id || order.paymentMethod !== 'razorpay_link_test')) {
      return res.status(409).json({ error: 'Payment link reference mismatch.' });
    }
    if (event === 'payment.failed') {
      await CoinPurchase.updateOne(
        { _id: order._id, status: { $in: ['pending', 'processing'] } },
        { $set: { status: 'failed', failureReason: paymentEntity.error_description || 'Payment failed.' } }
      );
      return res.json({ received: true });
    }
    if (order.status === 'completed') return res.json({ received: true });
    // Razorpay retries failed deliveries. Avoid stacking SDK retries inside its 5s window.
    res.locals.stage = 'capture-check';
    const check = isLink
      ? await paymentLinks.check(CoinPurchase.db, order, gatewayPaymentId)
      : await checkRazorpayOrderStatus(order, gatewayPaymentId, { retries: 0, timeoutMs: 2000 });
    if (check.httpStatus) return res.status(check.httpStatus).json({ error: check.error });
    if (!check.verified) {
      if (gatewayPaymentId && order.refunds?.some(r => r.paymentId === gatewayPaymentId)) {
        return res.json({ received: true, ignored: true });
      }
      return res.status(503).json({ error: 'Capture not confirmed yet.' });
    }
    res.locals.stage = 'wallet-transaction';
    const result = await verifyAndCompleteCoinPurchase(order._id, {
      gatewayProvider: 'razorpay',
      gatewayOrderId,
      gatewayPaymentId: check.gatewayPaymentId,
      paymentMethod: check.paymentMethod,
    });

    res.json({
      received: true,
      completed: Boolean(result),
      orderId: order.orderId,
    });
  } catch (err) {
    console.error('Razorpay webhook error:', err.name);
    res.status(500).json({ error: 'Razorpay webhook processing failed' });
  }
}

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

    const { Donghua, Episode, DonghuaMovie, MoviePart } = getAdminModels();
    let doc = null;
    let contentSlug = '';
    let episodeNumber = 1;
    let displayTitle = '';

    if (targetType === 'movie') {
      if (mongoose.Types.ObjectId.isValid(rawTargetId)) {
        const partDoc = await MoviePart.findById(rawTargetId).lean();
        if (partDoc) {
          const parentMovie = await DonghuaMovie.findById(partDoc.movieId).select('title slug').lean();
          doc = partDoc;
          contentSlug = parentMovie?.slug || partDoc.movieSlug || '';
          episodeNumber = partDoc.partNumber || 1;
          displayTitle = parentMovie?.title
            ? `${parentMovie.title} — Part ${String(episodeNumber).padStart(2, '0')}`
            : partDoc.title || `Part ${String(episodeNumber).padStart(2, '0')}`;
        }
      }
      if (!doc) {
        doc = mongoose.Types.ObjectId.isValid(rawTargetId)
          ? await DonghuaMovie.findById(rawTargetId).lean()
          : await DonghuaMovie.findOne({ slug: rawTargetId }).lean();
        if (!doc) {
          return res.status(404).json({ error: 'Donghua Movie not found.' });
        }
        contentSlug = doc.slug;
        displayTitle = doc.title;
      }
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
    const { coinType, coinPrice: requiredCoins } = resolveItemCoinRequirement(doc);
    const isSilver = coinType === 'silver';
    const coinLabel = isSilver ? 'Silver Coins' : 'Gold Coins';

    if (req.account.role === 'admin' || requiredCoins <= 0) {
      return res.json({
        unlocked: true,
        alreadyUnlocked: true,
        coinType,
        coinsSpent: 0,
        silverBalance: req.account.silverBalance || 0,
        goldBalance: req.account.goldBalance || 0,
        coinBalance: req.account.goldBalance || 0,
      });
    }

    const { User, EpisodeUnlock } = getUserModels();
    const userId = req.account.id;

    // Debit, immutable ledger entry and permanent unlock share one database
    // transaction. A retry/duplicate cannot consume either wallet twice.
    let outcome;
    try {
      outcome = await EpisodeUnlock.db.transaction(async session => {
        const existing = await EpisodeUnlock.exists({ userId, targetType, targetId: canonicalTargetId }).session(session);
        if (existing) {
          const user = await User.findById(userId).session(session).lean();
          return { alreadyUnlocked: true, user };
        }
        const debit = await debitUserCoins({
          session, userId, coinType, coins: requiredCoins, type: 'spend',
          description: `Unlocked ${displayTitle} (${requiredCoins} ${coinLabel})`,
          episodeName: displayTitle, targetType, targetId: canonicalTargetId,
        });
        if (!debit.ok) return { debit };
        await EpisodeUnlock.create([{
          userId, targetType, targetId: canonicalTargetId, contentSlug, episodeNumber,
          title: displayTitle, coinType, coinsSpent: requiredCoins,
        }], { session });
        return { debit };
      });
    } catch (err) {
      // A concurrent unique-key winner committed; this transaction rolled back.
      if (err?.code !== 11000 || !await EpisodeUnlock.exists({ userId, targetType, targetId: canonicalTargetId })) throw err;
      outcome = { alreadyUnlocked: true, user: await User.findById(userId).lean() };
    }
    if (outcome.alreadyUnlocked) {
      const balances = extractUserCoinBalances(outcome.user);
      return res.json({ unlocked: true, alreadyUnlocked: true, coinType, coinsSpent: 0,
        ...balances, coinBalance: balances.goldBalance });
    }
    const debit = outcome.debit;
    if (!debit.ok) {
      const relevantBal = isSilver ? debit.silverBalance ?? 0 : debit.goldBalance ?? 0;
      return res.status(402).json({
        error: `Insufficient ${coinLabel}.`, insufficientBalance: true, coinType,
        requiredCoins, silverBalance: debit.silverBalance ?? 0, goldBalance: debit.goldBalance ?? 0,
        coinBalance: relevantBal, shortBy: Math.max(1, requiredCoins - relevantBal),
      });
    }

    const updatedBalances = extractUserCoinBalances(debit.user);
    res.json({
      unlocked: true,
      alreadyUnlocked: false,
      coinType,
      coinsSpent: requiredCoins,
      silverBalance: updatedBalances.silverBalance,
      goldBalance: updatedBalances.goldBalance,
      coinBalance: updatedBalances.goldBalance,
      totalSilverSpent: debit.user.totalSilverSpent || 0,
      totalGoldSpent: debit.user.totalGoldSpent || 0,
    });
  } catch (err) {
    console.error('Unlock premium content error:', err);
    res.status(500).json({ error: 'Unable to unlock episode right now.' });
  }
});

module.exports = router;
module.exports.resolveItemCoinPrice = resolveItemCoinPrice;
module.exports.verifyAndCompleteCoinPurchase = verifyAndCompleteCoinPurchase;
module.exports.createOrder = [requireAuth, createOrder];
module.exports.verifyPayment = [requireAuth, verifyPayment];
module.exports.orderStatus = [requireAuth, orderStatus];
module.exports.razorpayWebhook = razorpayWebhook;



const mongoose = require('mongoose');
const { getUserDb } = require('../config/db');

const userSchema = new mongoose.Schema(
  {
    mobileNumber: { type: String, required: true, unique: true, trim: true },
    countryCode: { type: String, default: '+91', trim: true },
    username: { type: String, default: '', trim: true, lowercase: true, index: true },
    email: { type: String, default: '', trim: true, lowercase: true, index: true },
    googleSub: { type: String, default: undefined, trim: true },
    authProviders: { type: [String], default: ['password'] },
    passwordHash: { type: String, required: true },
    resetOtpHash: { type: String, default: '' },
    resetOtpExpiresAt: { type: Date, default: null },
    resetOtpAttempts: { type: Number, default: 0 },
    resetTokenHash: { type: String, default: '' },
    resetTokenExpiresAt: { type: Date, default: null },
    displayName: { type: String, default: 'Donghua Fan', trim: true },
    bio: { type: String, default: 'Watching Donghua & Donghua Movies in Tamil.', trim: true },
    gender: { type: String, default: '', trim: true },
    dob: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    blocked: { type: Boolean, default: false },
    preferredLanguage: {
      type: String,
      enum: ['Tamil', 'English', 'Chinese'],
      default: 'Tamil',
    },
    avatarColor: { type: String, default: 'from-[#1D4ED8] to-[#38BDF8]' },
    avatarUrl: { type: String, default: '', trim: true },
    role: { type: String, default: 'user', enum: ['user', 'artist'] },
    artistProfile: {
      artistName: { type: String, default: '', trim: true },
      bio: { type: String, default: '', trim: true },
      portfolioUrl: { type: String, default: '', trim: true },
      approvedAt: { type: Date, default: null },
    },
    artistSuspended: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    silverBalance: { type: Number, default: 0, min: 0 },
    totalSilverEarned: { type: Number, default: 0, min: 0 },
    totalSilverSpent: { type: Number, default: 0, min: 0 },
    goldBalance: { type: Number, default: 0, min: 0 },
    totalGoldPurchased: { type: Number, default: 0, min: 0 },
    totalGoldSpent: { type: Number, default: 0, min: 0 },
    coinBalance: { type: Number, default: 0, min: 0 },
    totalCoinsPurchased: { type: Number, default: 0, min: 0 },
    totalCoinsSpent: { type: Number, default: 0, min: 0 },
    adFreeSubscription: {
      status: { type: String, enum: ['none', 'active', 'expired'], default: 'none' },
      planId: { type: String, default: '' },
      planName: { type: String, default: '' },
      activatedAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null },
    },
    watchlist: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'users' }
);

userSchema.index({ googleSub: 1 }, { unique: true, sparse: true });

const watchHistorySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    contentId: { type: String, required: true, trim: true },
    contentTitle: { type: String, required: true, trim: true },
    contentPoster: { type: String, default: '' },
    contentType: { type: String, enum: ['donghua', 'movie'], default: 'donghua' },
    episodeNumber: { type: Number, default: 1 },
    episodeTitle: { type: String, default: 'Episode 1' },
    currentTime: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    progressPercent: { type: Number, default: 0 },
    watchedAt: { type: Date, default: Date.now },
  },
  { collection: 'watchHistory' }
);

watchHistorySchema.index({ userId: 1, contentId: 1 }, { unique: true });
watchHistorySchema.index({ userId: 1, watchedAt: -1 });

const episodeUnlockSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: ['episode', 'movie'], default: 'episode', required: true },
    targetId: { type: String, required: true, trim: true },
    contentSlug: { type: String, default: '', trim: true },
    episodeNumber: { type: Number, default: 1 },
    title: { type: String, required: true, trim: true },
    coinType: { type: String, enum: ['silver', 'gold'], default: 'gold' },
    coinsSpent: { type: Number, required: true, min: 0 },
    unlockedAt: { type: Date, default: Date.now },
  },
  { collection: 'episodeUnlocks' }
);

episodeUnlockSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });
episodeUnlockSchema.index({ userId: 1, unlockedAt: -1 });

const coinPurchaseSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderId: { type: String, required: true, unique: true, trim: true, index: true },
    transactionRef: { type: String, required: true, unique: true, trim: true, index: true },
    packageId: { type: mongoose.Schema.Types.ObjectId, default: null },
    packageName: { type: String, required: true, trim: true },
    coins: { type: Number, default: 0, min: 0 },
    goldCoins: { type: Number, default: 0, min: 0 },
    silverCoins: { type: Number, default: 0, min: 0 },
    bonusGold: { type: Number, default: 0, min: 0 },
    bonusSilver: { type: Number, default: 0, min: 0 },
    adFree: { type: Boolean, default: false },
    adFreeDays: { type: Number, default: 0, min: 0 },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, enum: ['INR', 'LKR', 'USD'], default: 'INR', trim: true },
    currencyCode: { type: String, default: '356', trim: true },
    paymentCountry: { type: String, enum: ['IN', 'LK'], default: 'IN' },
    paymentMethod: { type: String, default: 'cashfree_checkout', trim: true },
    paymentSessionId: { type: String, default: '', trim: true },
    checkoutUrl: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed', 'cancelled', 'expired'],
      default: 'pending',
    },
    gatewayProvider: { type: String, default: 'cashfree', trim: true },
    gatewayOrderId: { type: String, default: '', trim: true, index: true },
    refunds: [{
      _id: false,
      refundId: String,
      paymentId: String,
      amountPaise: Number,
      processedAt: Date,
    }],
    gatewayPaymentId: { type: String, default: '', trim: true },
    failureReason: { type: String, default: '', trim: true },
    expiresAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'coinPurchases' }
);

coinPurchaseSchema.index({ userId: 1, createdAt: -1 });
coinPurchaseSchema.index({ status: 1, createdAt: -1 });
coinPurchaseSchema.index(
  { gatewayPaymentId: 1 },
  { unique: true, partialFilterExpression: { gatewayPaymentId: { $type: 'string', $gt: '' } } }
);

const coinTransactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    coinType: { type: String, enum: ['silver', 'gold'], default: 'gold', index: true },
    type: {
      type: String,
      enum: ['purchase', 'ad_reward', 'spend', 'admin_grant', 'refund'],
      required: true,
    },
    coins: { type: Number, required: true, min: 0.01 },
    direction: { type: String, enum: ['credit', 'debit'], required: true },
    description: { type: String, required: true, trim: true },
    episodeName: { type: String, default: '', trim: true },
    targetType: { type: String, default: '', trim: true },
    targetId: { type: String, default: '', trim: true },
    purchaseId: { type: mongoose.Schema.Types.ObjectId, default: null },
    performedByName: { type: String, default: '', trim: true },
    balanceAfter: { type: Number, required: true, min: 0 },
  },
  { timestamps: true, collection: 'coinTransactions' }
);

coinTransactionSchema.index({ userId: 1, createdAt: -1 });
coinTransactionSchema.index({ coinType: 1, createdAt: -1 });
coinTransactionSchema.index({ type: 1, createdAt: -1 });

const adRewardSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    providerId: { type: String, default: '', trim: true, index: true },
    launchVersion: { type: String, default: '' },
    providerIndex: { type: Number, default: 1, min: 1, index: true },
    sessionId: { type: String, required: true, unique: true, trim: true, index: true },
    tokenHash: { type: String, required: true, trim: true },
    rewardCoins: { type: Number, required: true, min: 0.01 },
    minWatchSeconds: { type: Number, required: true, min: 1 },
    totalSteps: { type: Number, default: 1, min: 1, max: 3 },
    currentStep: { type: Number, default: 1, min: 1, max: 3 },
    steps: {
      type: [
        {
          stepNumber: { type: Number, required: true },
          providerIndex: { type: Number, required: true },
          shortUrl: { type: String, default: '', trim: true },
          status: {
            type: String,
            enum: ['locked', 'ready', 'active', 'verified', 'claimed', 'rejected'],
            default: 'locked',
          },
          startedAt: { type: Date, default: null },
          verifiedAt: { type: Date, default: null },
          claimedAt: { type: Date, default: null },
          verificationMethod: { type: String, default: '', trim: true },
          rejectionReason: { type: String, default: '', trim: true },
        },
      ],
      default: [],
    },
    status: {
      type: String,
      enum: ['started', 'verified', 'claimed', 'expired', 'rejected'],
      default: 'started',
    },
    verificationMethod: { type: String, default: 'pending', trim: true },
    callbackTokenHash: { type: String, default: '', trim: true },
    duplicateAttempts: { type: Number, default: 0, min: 0 },
    rejectionReason: { type: String, default: '', trim: true },
    startedAt: { type: Date, default: Date.now },
    verifiedAt: { type: Date, default: null },
    claimedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    ipHash: { type: String, default: '', trim: true },
    userAgentHash: { type: String, default: '', trim: true },
  },
  { timestamps: true, collection: 'adRewardSessions' }
);

adRewardSessionSchema.index({ userId: 1, startedAt: -1 });
adRewardSessionSchema.index({ userId: 1, providerIndex: 1, status: 1 });
adRewardSessionSchema.index({ status: 1, createdAt: -1 });
adRewardSessionSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 72 * 3600,
    partialFilterExpression: { status: { $in: ['started', 'expired', 'rejected'] } },
  }
);

const adLinkCooldownSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    providerKey: { type: String, default: '', trim: true },
    providerIndex: { type: Number, required: true, min: 1 },
    lastClaimedAt: { type: Date, required: true },
    cooldownUntil: { type: Date, required: true },
    lastSessionId: { type: String, default: '', trim: true },
  },
  { timestamps: true, collection: 'adLinkCooldowns' }
);

adLinkCooldownSchema.index({ userId: 1, providerIndex: 1 }, { unique: true });
adLinkCooldownSchema.index({ userId: 1, providerKey: 1 });
adLinkCooldownSchema.index({ cooldownUntil: 1 }, { expireAfterSeconds: 0 });

const loginAttemptSchema = new mongoose.Schema(
  {
    mobileNumber: { type: String, required: true, unique: true, trim: true, index: true },
    failedCount: { type: Number, default: 0, min: 0 },
    lastFailedAt: { type: Date, default: null },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true, collection: 'loginAttempts' }
);

loginAttemptSchema.index({ lastFailedAt: 1 }, { expireAfterSeconds: 14 * 24 * 3600 });

const commentSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: ['episode', 'movie'],
      required: true,
      index: true,
    },
    targetId: { type: String, required: true, trim: true, index: true },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Comment',
      default: null,
      index: true,
    },
    userId: { type: String, required: true, index: true },
    authorName: { type: String, required: true, trim: true },
    authorRole: { type: String, enum: ['user', 'admin'], default: 'user' },
    authorLanguage: { type: String, default: 'Tamil' },
    authorPremium: { type: Boolean, default: false },
    authorAvatarColor: { type: String, default: 'from-[#1D4ED8] to-[#38BDF8]' },
    content: { type: String, required: true, maxlength: 1000 },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'comments' }
);

commentSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

const artistApplicationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mobileNumber: { type: String, default: '', trim: true },
    artistName: { type: String, required: true, trim: true, maxlength: 80 },
    bio: { type: String, default: '', trim: true, maxlength: 500 },
    portfolioUrl: { type: String, default: '', trim: true, maxlength: 300 },
    sampleLinks: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    reviewedBy: { type: String, default: '', trim: true },
    reviewNote: { type: String, default: '', trim: true, maxlength: 300 },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'artistApplications' }
);

artistApplicationSchema.index({ userId: 1, status: 1 });

const watchAnalyticsSessionSchema = new mongoose.Schema(
  {
    deviceType: { type: String, default: 'Unknown' },
    playbackSessionId: { type: String, required: true, unique: true, trim: true, index: true },
    viewerKey: { type: String, required: true, trim: true, index: true },
    userId: { type: String, default: '', trim: true, index: true },
    contentType: { type: String, enum: ['donghua', 'movie'], required: true, index: true },
    contentId: { type: String, required: true, trim: true, index: true },
    contentSlug: { type: String, default: '', trim: true, index: true },
    episodeId: { type: String, default: '', trim: true, index: true },
    episodeNumber: { type: Number, default: 1 },
    watchSeconds: { type: Number, default: 0, min: 0 },
    durationSeconds: { type: Number, default: 0, min: 0 },
    maxProgressPercent: { type: Number, default: 0, min: 0, max: 100 },
    completed: { type: Boolean, default: false, index: true },
    completedAt: { type: Date, default: null },
    replayCount: { type: Number, default: 0, min: 0 },
    startedAt: { type: Date, default: Date.now, index: true },
    lastPingAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'watchAnalyticsSessions' }
);

watchAnalyticsSessionSchema.index({ contentType: 1, contentId: 1, startedAt: -1 });
watchAnalyticsSessionSchema.index({ episodeId: 1, startedAt: -1 });
watchAnalyticsSessionSchema.index({ contentId: 1, viewerKey: 1 });
watchAnalyticsSessionSchema.index({ startedAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

const contentLikeSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, trim: true, index: true },
    targetType: { type: String, enum: ['donghua', 'movie', 'episode'], required: true },
    targetId: { type: String, required: true, trim: true, index: true },
  },
  { timestamps: true, collection: 'contentLikes' }
);

contentLikeSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });

const subscriptionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    planId: { type: String, required: true, trim: true },
    planName: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    goldCoins: { type: Number, default: 0, min: 0 },
    silverCoins: { type: Number, default: 0, min: 0 },
    bonusGold: { type: Number, default: 0, min: 0 },
    bonusSilver: { type: Number, default: 0, min: 0 },
    adFree: { type: Boolean, default: true },
    adFreeDays: { type: Number, default: 30, min: 1 },
    activatedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    paymentStatus: { type: String, default: 'verified', trim: true },
    purchaseId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  },
  { timestamps: true, collection: 'subscriptions' }
);

subscriptionSchema.index({ userId: 1, expiresAt: -1 });

function getUserModels() {
  const db = getUserDb();
  return {
    get User() { return db.models.User || db.model('User', userSchema); },
    get WatchHistory() { return db.models.WatchHistory || db.model('WatchHistory', watchHistorySchema); },
    get EpisodeUnlock() { return db.models.EpisodeUnlock || db.model('EpisodeUnlock', episodeUnlockSchema); },
    get CoinPurchase() { return db.models.CoinPurchase || db.model('CoinPurchase', coinPurchaseSchema); },
    get CoinTransaction() { return db.models.CoinTransaction || db.model('CoinTransaction', coinTransactionSchema); },
    get AdRewardSession() { return db.models.AdRewardSession || db.model('AdRewardSession', adRewardSessionSchema); },
    get AdLinkCooldown() { return db.models.AdLinkCooldown || db.model('AdLinkCooldown', adLinkCooldownSchema); },
    get LoginAttempt() { return db.models.LoginAttempt || db.model('LoginAttempt', loginAttemptSchema); },
    get Comment() { return db.models.Comment || db.model('Comment', commentSchema); },
    get ArtistApplication() { return db.models.ArtistApplication || db.model('ArtistApplication', artistApplicationSchema); },
    get WatchAnalyticsSession() { return db.models.WatchAnalyticsSession || db.model('WatchAnalyticsSession', watchAnalyticsSessionSchema); },
    get ContentLike() { return db.models.ContentLike || db.model('ContentLike', contentLikeSchema); },
    get Subscription() { return db.models.Subscription || db.model('Subscription', subscriptionSchema); },
  };
}

module.exports = { getUserModels };

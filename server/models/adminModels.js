const mongoose = require('mongoose');
const { getAdminDb } = require('../config/db');

const sourceSchema = new mongoose.Schema(
  {
    quality: { type: String, default: '1080p', trim: true },
    url: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const adminSchema = new mongoose.Schema(
  {
    mobileNumber: { type: String, required: true, unique: true, trim: true },
    passwordHash: { type: String, required: true },
    // Unique immutable link to the original User; absent for standalone staff.
    linkedUserId: { type: mongoose.Schema.Types.ObjectId, unique: true, sparse: true, immutable: true },
    linkedGoogleSub: { type: String, immutable: true },
    displayName: { type: String, default: 'Administrator', trim: true },
    role: {
      type: String,
      default: 'admin',
      enum: ['super_admin', 'admin', 'sub_admin', 'content_manager', 'moderator', 'support_staff'],
    },
    permissions: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    createdBy: { type: String, default: '', trim: true },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'admins' }
);

const adminAuditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true, index: true },
    status: { type: String, enum: ['success', 'failed', 'blocked'], default: 'success', index: true },
    actorId: { type: String, default: '', trim: true },
    actorMobile: { type: String, default: '', trim: true },
    actorName: { type: String, default: '', trim: true },
    targetType: { type: String, default: '', trim: true },
    targetId: { type: String, default: '', trim: true },
    details: { type: String, default: '', trim: true, maxlength: 1000 },
    ip: { type: String, default: '', trim: true },
    userAgent: { type: String, default: '', trim: true },
  },
  { timestamps: true, collection: 'adminAuditLogs' }
);

adminAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });
adminAuditLogSchema.index({ action: 1, createdAt: -1 });

const donghuaSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, index: true },
    title: { type: String, required: true, trim: true },
    altTitle: { type: String, default: '', trim: true },
    description: { type: String, default: 'No description available yet.', trim: true },
    poster: { type: String, default: '', trim: true },
    cover: { type: String, default: '', trim: true },
    banner: { type: String, default: '', trim: true },
    thumbnailImage: { type: String, default: '', trim: true },
    bannerImage: { type: String, default: '', trim: true },
    genres: { type: [String], default: ['Action', 'Cultivation'] },
    releaseYear: { type: Number, default: () => new Date().getFullYear() },
    status: { type: String, enum: ['Ongoing', 'Completed'], default: 'Ongoing' },
    totalEpisodes: { type: Number, default: 12, min: 1 },
    episodeCount: { type: Number, default: 0, min: 0 },
    languages: { type: [String], default: ['Tamil', 'Chinese'] },
    rating: { type: Number, default: 8.5, min: 0, max: 10 },
    subDub: { type: String, default: 'TAMIL DUB • SUB', trim: true },
    duration: { type: String, default: '21m', trim: true },
    featured: { type: Boolean, default: false },
    popular: { type: Boolean, default: true },
    artistId: { type: String, default: '', trim: true, index: true },
    artistName: { type: String, default: '', trim: true },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
      index: true,
    },
    approvalNote: { type: String, default: '', trim: true },
    viewsCount: { type: Number, default: 0, min: 0 },
    uniqueViewersCount: { type: Number, default: 0, min: 0 },
    completedCount: { type: Number, default: 0, min: 0 },
    watchTimeSeconds: { type: Number, default: 0, min: 0 },
    likesCount: { type: Number, default: 0, min: 0 },
    bookmarksCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'donghuas' }
);

donghuaSchema.index({ featured: -1, createdAt: -1 });
donghuaSchema.index({ popular: -1, featured: -1, createdAt: -1 });
donghuaSchema.index({ status: 1, featured: -1, createdAt: -1 });
donghuaSchema.index({ popular: 1, featured: -1, createdAt: -1 });
donghuaSchema.index({ approvalStatus: 1, featured: -1, createdAt: -1 });
donghuaSchema.index({ viewsCount: -1 });
donghuaSchema.index({ genres: 1 });

const donghuaMovieSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, index: true },
    title: { type: String, required: true, trim: true },
    altTitle: { type: String, default: '', trim: true },
    description: { type: String, default: 'No description available yet.', trim: true },
    poster: { type: String, default: '', trim: true },
    cover: { type: String, default: '', trim: true },
    banner: { type: String, default: '', trim: true },
    thumbnailImage: { type: String, default: '', trim: true },
    bannerImage: { type: String, default: '', trim: true },
    genres: { type: [String], default: ['Action', 'Fantasy'] },
    releaseYear: { type: Number, default: () => new Date().getFullYear() },
    duration: { type: String, default: '1h 45m', trim: true },
    languages: { type: [String], default: ['Tamil', 'Chinese'] },
    rating: { type: Number, default: 8.5, min: 0, max: 10 },
    subDub: { type: String, default: 'TAMIL DUB • SUB', trim: true },
    accessType: { type: String, enum: ['free', 'premium'], default: 'free' },
    coinType: { type: String, enum: ['silver', 'gold'], default: 'gold' },
    coinPrice: { type: Number, default: 0, min: 0 },
    videoProvider: { type: String, enum: ['rumble', 'youtube', 'direct'], default: 'youtube' },
    videoId: { type: String, default: '', trim: true },
    videoUrl: { type: String, default: '', trim: true },
    embedUrl: { type: String, default: '', trim: true },
    partCount: { type: Number, default: 0, min: 0 },
    featured: { type: Boolean, default: false },
    artistId: { type: String, default: '', trim: true, index: true },
    artistName: { type: String, default: '', trim: true },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
      index: true,
    },
    approvalNote: { type: String, default: '', trim: true },
    viewsCount: { type: Number, default: 0, min: 0 },
    uniqueViewersCount: { type: Number, default: 0, min: 0 },
    completedCount: { type: Number, default: 0, min: 0 },
    watchTimeSeconds: { type: Number, default: 0, min: 0 },
    likesCount: { type: Number, default: 0, min: 0 },
    bookmarksCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'donghuamovies' }
);

donghuaMovieSchema.index({ featured: -1, createdAt: -1 });
donghuaMovieSchema.index({ approvalStatus: 1, featured: -1, createdAt: -1 });
donghuaMovieSchema.index({ viewsCount: -1 });
donghuaMovieSchema.index({ genres: 1 });

const episodeSchema = new mongoose.Schema(
  {
    donghuaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Donghua',
      required: true,
      index: true,
    },
    donghuaSlug: { type: String, required: true, trim: true, index: true },
    episodeNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    thumbnail: { type: String, default: '', trim: true },
    duration: { type: String, default: '21:00', trim: true },
    accessType: { type: String, enum: ['free', 'premium'], default: 'free' },
    coinType: { type: String, enum: ['silver', 'gold'], default: 'gold' },
    coinPrice: { type: Number, default: 0, min: 0 },
    videoProvider: { type: String, enum: ['rumble', 'youtube', 'direct'], default: 'rumble' },
    videoId: { type: String, default: '', trim: true },
    videoUrl: { type: String, default: '', trim: true },
    embedUrl: { type: String, default: '', trim: true },
    sources: { type: [sourceSchema], default: [] },
    driveLease: { type: String, default: '' },
    driveLeaseUntil: { type: Date, default: null },
    driveJob: { type: String, enum: ['idle', 'queued', 'running', 'ready', 'failed'], default: 'idle' },
    artistId: { type: String, default: '', trim: true, index: true },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
      index: true,
    },
    viewsCount: { type: Number, default: 0, min: 0 },
    uniqueViewersCount: { type: Number, default: 0, min: 0 },
    completedCount: { type: Number, default: 0, min: 0 },
    watchTimeSeconds: { type: Number, default: 0, min: 0 },
    likesCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'episodes' }
);

episodeSchema.index({ donghuaSlug: 1, episodeNumber: 1 });
episodeSchema.index({ donghuaId: 1, episodeNumber: 1 });
episodeSchema.index({ createdAt: -1 });

const mediaAssetSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    kind: {
      type: String,
      enum: ['poster', 'cover', 'banner', 'thumbnail', 'profile', 'video', 'movie', 'logo', 'other'],
      default: 'poster',
    },
    url: { type: String, required: true, trim: true },
    provider: { type: String, enum: ['gdrive', 'cloudinary', 'external'], default: 'external' },
    publicId: { type: String, default: '', trim: true },
    driveFileId: { type: String, default: '', trim: true },
    driveFolderId: { type: String, default: '', trim: true },
    mimeType: { type: String, default: '', trim: true },
    sizeBytes: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'media' }
);

mediaAssetSchema.index({ kind: 1, createdAt: -1 });
mediaAssetSchema.index({ driveFileId: 1 });

const coinPackageSchema = new mongoose.Schema(
  {
    planKey: { type: String, default: '', trim: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    baseCoins: { type: Number, default: 0, min: 0 },
    bonusCoins: { type: Number, default: 0, min: 0 },
    coins: { type: Number, default: 0, min: 0 },
    baseSilverCoins: { type: Number, default: 0, min: 0 },
    bonusSilverCoins: { type: Number, default: 0, min: 0 },
    silverCoins: { type: Number, default: 0, min: 0 },
    adFree: { type: Boolean, default: false },
    adFreeDays: { type: Number, default: 0, min: 0 },
    priceInr: { type: Number, required: true, min: 1 },
    priceLkr: { type: Number, default: 0, min: 0 },
    priceUsd: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'INR', trim: true },
    badge: { type: String, default: '', trim: true },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'coinPackages' }
);

coinPackageSchema.index({ active: 1, sortOrder: 1 });

const rewardProviderSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    shortUrl: { type: String, default: '', trim: true },
    launchMode: { type: String, enum: ['direct', 'api'] },
    apiEndpoint: { type: String, default: '', trim: true },
    apiKey: { type: String, default: '', trim: true },
    secretKey: { type: String, default: '', trim: true },
    callbackUrl: { type: String, default: '', trim: true },
    legacyReturnKey: { type: String, default: '', trim: true },
    silverReward: { type: Number, required: true, min: 0.01, max: 1000, default: 5 },
    verificationMethod: {
      type: String,
      enum: ['redirect_return', 'api_callback', 'postback'],
      default: 'redirect_return',
    },
    verificationDurationSec: { type: Number, default: 15, min: 5, max: 180 },
    cooldownMinutes: { type: Number, default: 720, min: 0, max: 10080 },
    cooldownScheduleVersion: { type: Number, default: 0 },
    dailyClaimLimit: { type: Number, default: 1, min: 1, max: 100 },
    displayOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: false },
    totalSuccessClaims: { type: Number, default: 0, min: 0 },
    totalFailedClaims: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'rewardProviders' }
);

rewardProviderSchema.index({ active: 1, displayOrder: 1 });

const paymentConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true, trim: true },
    gateway: { type: String, enum: ['razorpay', 'cashfree'], default: 'razorpay' },
    cashfreeMode: { type: String, enum: ['sandbox', 'production'], default: 'production' },
    indiaEnabled: { type: Boolean, default: true },
    sriLankaEnabled: { type: Boolean, default: true },
    sriLankaCurrency: { type: String, enum: ['LKR', 'USD'], default: 'USD' },
    lkrExchangeRate: { type: Number, default: 3.55, min: 0.1 },
    usdExchangeRate: { type: Number, default: 84, min: 1 },
    orderExpiryMinutes: { type: Number, default: 15, min: 3, max: 60 },
    adsEnabled: { type: Boolean, default: true },
    watchAdShortUrl: { type: String, default: '', trim: true },
    watchAdShortUrl1: { type: String, default: '', trim: true },
    watchAdShortUrl2: { type: String, default: '', trim: true },
    watchAdShortUrl3: { type: String, default: '', trim: true },
    watchAdApiKey1: { type: String, default: '', trim: true },
    watchAdApiKey2: { type: String, default: '', trim: true },
    watchAdApiEndpoint1: { type: String, default: '', trim: true },
    watchAdApiEndpoint2: { type: String, default: '', trim: true },
    watchAdEnabled1: { type: Boolean, default: true },
    watchAdEnabled2: { type: Boolean, default: true },
    watchAdEnabled3: { type: Boolean, default: true },
    adCooldownMinutes1: { type: Number, default: 60, min: 0, max: 10080 },
    adCooldownMinutes2: { type: Number, default: 60, min: 0, max: 10080 },
    adCooldownMinutes3: { type: Number, default: 60, min: 0, max: 10080 },
    watchAdDestinationKey: { type: String, default: '', trim: true },
    watchAdPreviousDestinationKeys: { type: [String], default: [] },
    silverRewardPerAd: { type: Number, default: 5, min: 1, max: 1000 },
    adReward1: { type: Number, default: 0, min: 0, max: 1000 },
    adReward2: { type: Number, default: 0, min: 0, max: 1000 },
    adReward3: { type: Number, default: 0, min: 0, max: 1000 },
    adMinWatchSeconds: { type: Number, default: 15, min: 5, max: 180 },
    adCooldownSeconds: { type: Number, default: 0, min: 0, max: 3600 },
    adCycleCooldownHours: { type: Number, default: 12, min: 0, max: 72 },
    adCooldownMinutes1: { type: Number, default: 720, min: 0, max: 10080 },
    adCooldownMinutes2: { type: Number, default: 720, min: 0, max: 10080 },
    adCooldownMinutes3: { type: Number, default: 720, min: 0, max: 10080 },
    adDailyLimit: { type: Number, default: 6, min: 1, max: 500 },
    adConfigVersion: { type: Number, default: 3 },
    bannersDisabled: { type: Boolean, default: false },
    socialBarEnabled: { type: Boolean, default: true },
    popunderEnabled: { type: Boolean, default: true },
    popunderIntervalHours: { type: Number, default: 24, min: 1, max: 168 },
    nativeBannerBelowPlayer: { type: Boolean, default: true },
    analyticsResetAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'paymentConfig' }
);

function getAdminModels() {
  const db = getAdminDb();
  // Register models on first use, rather than starting index/collection work
  // for all admin, media and payment models during unrelated cold requests.
  const getMoviePartSchema = () =>
    db.models.MoviePart?.schema ||
    (() => {
      const s = new mongoose.Schema(
        {
          movieId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'DonghuaMovie',
            required: true,
            index: true,
          },
          movieSlug: { type: String, required: true, trim: true, index: true },
          partNumber: { type: Number, required: true, min: 1 },
          title: { type: String, default: '', trim: true },
          duration: { type: String, default: '25m', trim: true },
          accessType: { type: String, enum: ['free', 'premium'], default: 'free' },
          coinType: { type: String, enum: ['silver', 'gold'], default: 'gold' },
          coinPrice: { type: Number, default: 0, min: 0 },
          videoProvider: { type: String, enum: ['rumble', 'youtube', 'direct'], default: 'youtube' },
          videoId: { type: String, default: '', trim: true },
          videoUrl: { type: String, default: '', trim: true },
          embedUrl: { type: String, default: '', trim: true },
          sources: {
            type: [
              new mongoose.Schema(
                { quality: { type: String, required: true }, url: { type: String, required: true } },
                { _id: false }
              ),
            ],
            default: [],
          },
          viewsCount: { type: Number, default: 0, min: 0 },
          uniqueViewersCount: { type: Number, default: 0, min: 0 },
          completedCount: { type: Number, default: 0, min: 0 },
          watchTimeSeconds: { type: Number, default: 0, min: 0 },
          likesCount: { type: Number, default: 0, min: 0 },
        },
        { timestamps: true, collection: 'movieParts' }
      );
      s.index({ movieId: 1, partNumber: 1 }, { unique: true });
      s.index({ movieSlug: 1, partNumber: 1 });
      return s;
    })();

  const getCatalogMetaSchema = () =>
    db.models.CatalogMeta?.schema ||
    (() => {
      const s = new mongoose.Schema(
        {
          key: { type: String, required: true, unique: true },
          version: { type: Number, default: 1 },
        },
        { timestamps: true, collection: 'catalogMeta' }
      );
      return s;
    })();

  return {
    get Admin() { return db.models.Admin || db.model('Admin', adminSchema); },
    get AdminAuditLog() { return db.models.AdminAuditLog || db.model('AdminAuditLog', adminAuditLogSchema); },
    get Donghua() { return db.models.Donghua || db.model('Donghua', donghuaSchema); },
    get DonghuaMovie() { return db.models.DonghuaMovie || db.model('DonghuaMovie', donghuaMovieSchema); },
    get MoviePart() { return db.models.MoviePart || db.model('MoviePart', getMoviePartSchema()); },
    get Episode() { return db.models.Episode || db.model('Episode', episodeSchema); },
    get MediaAsset() { return db.models.MediaAsset || db.model('MediaAsset', mediaAssetSchema); },
    get CoinPackage() { return db.models.CoinPackage || db.model('CoinPackage', coinPackageSchema); },
    get RewardProvider() { return db.models.RewardProvider || db.model('RewardProvider', rewardProviderSchema); },
    get PaymentConfig() { return db.models.PaymentConfig || db.model('PaymentConfig', paymentConfigSchema); },
    get CatalogMeta() { return db.models.CatalogMeta || db.model('CatalogMeta', getCatalogMetaSchema()); },
  };
}

module.exports = { getAdminModels };

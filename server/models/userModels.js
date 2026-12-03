const mongoose = require('mongoose');
const { getUserDb } = require('../config/db');

const userSchema = new mongoose.Schema(
  {
    mobileNumber: { type: String, required: true, unique: true, trim: true },
    passwordHash: { type: String, required: true },
    displayName: { type: String, default: 'Donghua Fan', trim: true },
    bio: { type: String, default: 'Watching Donghua & Donghua Movies in Tamil.', trim: true },
    preferredLanguage: {
      type: String,
      enum: ['Tamil', 'English', 'Chinese'],
      default: 'Tamil',
    },
    avatarColor: { type: String, default: 'from-[#F5B942] to-[#38BDF8]' },
    role: { type: String, default: 'user', enum: ['user'], immutable: true },
    premiumStatus: { type: Boolean, default: false },
    subscriptionStart: { type: Date, default: null },
    subscriptionEnd: { type: Date, default: null },
    watchlist: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'users' }
);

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

const subscriptionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    planName: { type: String, default: 'Monthly Premium', trim: true },
    status: { type: String, enum: ['active', 'expired', 'cancelled'], default: 'active' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
  },
  { timestamps: true, collection: 'subscriptions' }
);

function getUserModels() {
  const db = getUserDb();
  return {
    User: db.models.User || db.model('User', userSchema),
    WatchHistory: db.models.WatchHistory || db.model('WatchHistory', watchHistorySchema),
    Subscription: db.models.Subscription || db.model('Subscription', subscriptionSchema),
  };
}

module.exports = { getUserModels };

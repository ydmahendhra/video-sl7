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
    avatarColor: { type: String, default: 'from-[#1D4ED8] to-[#38BDF8]' },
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
watchHistorySchema.index({ userId: 1, watchedAt: -1 });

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

subscriptionSchema.index({ userId: 1, createdAt: -1 });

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

function getUserModels() {
  const db = getUserDb();
  return {
    User: db.models.User || db.model('User', userSchema),
    WatchHistory: db.models.WatchHistory || db.model('WatchHistory', watchHistorySchema),
    Subscription: db.models.Subscription || db.model('Subscription', subscriptionSchema),
    Comment: db.models.Comment || db.model('Comment', commentSchema),
  };
}

module.exports = { getUserModels };

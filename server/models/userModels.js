const mongoose = require('mongoose');
const { getUserDb } = require('../config/db');

const userSchema = new mongoose.Schema(
  {
    mobileNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    displayName: {
      type: String,
      default: 'Anime Fan',
      trim: true,
    },
    bio: {
      type: String,
      default: 'Exploring Anime & Donghua on AniVerse.',
      trim: true,
    },
    preferredLanguage: {
      type: String,
      enum: ['Tamil', 'English', 'Japanese', 'Chinese'],
      default: 'Tamil',
    },
    avatarColor: {
      type: String,
      default: 'from-[#7B2CFF] to-[#2563EB]',
    },
    role: {
      type: String,
      default: 'user',
      enum: ['user'],
      immutable: true,
    },
    premiumStatus: {
      type: Boolean,
      default: false,
    },
    subscriptionStart: {
      type: Date,
      default: null,
    },
    subscriptionEnd: {
      type: Date,
      default: null,
    },
    watchlist: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    collection: 'users',
  }
);

const watchHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    animeId: { type: String, required: true, trim: true },
    animeTitle: { type: String, required: true, trim: true },
    animePoster: { type: String, default: '' },
    animeCategory: { type: String, default: 'Anime' },
    episodeNumber: { type: Number, default: 1 },
    episodeTitle: { type: String, default: 'Episode 1' },
    currentTime: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    progressPercent: { type: Number, default: 0 },
    watchedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'watchHistory',
  }
);

watchHistorySchema.index({ userId: 1, animeId: 1 }, { unique: true });

const subscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    planName: { type: String, default: 'Monthly Premium', trim: true },
    status: {
      type: String,
      enum: ['active', 'expired', 'cancelled'],
      default: 'active',
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    collection: 'subscriptions',
  }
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

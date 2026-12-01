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
      default: 'Administrator',
      trim: true,
    },
    role: {
      type: String,
      default: 'admin',
      enum: ['admin'],
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    collection: 'admins',
  }
);

const seriesSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, index: true },
    title: { type: String, required: true, trim: true },
    altTitle: { type: String, default: '', trim: true },
    category: {
      type: String,
      enum: ['Anime', 'Donghua', 'Movie'],
      default: 'Anime',
      index: true,
    },
    synopsis: { type: String, default: 'No synopsis available yet.', trim: true },
    genres: { type: [String], default: ['Action'] },
    releaseYear: { type: Number, default: () => new Date().getFullYear() },
    rating: { type: Number, default: 8.5, min: 0, max: 10 },
    totalEpisodes: { type: Number, default: 12, min: 1 },
    episodeCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['Ongoing', 'Completed'], default: 'Ongoing' },
    subDub: { type: String, default: 'SUB', trim: true },
    languages: { type: [String], default: ['Japanese'] },
    poster: { type: String, default: '', trim: true },
    banner: { type: String, default: '', trim: true },
    duration: { type: String, default: '24m', trim: true },
    featured: { type: Boolean, default: false },
    trending: { type: Boolean, default: false },
    popularDonghua: { type: Boolean, default: false },
    // Used when category === 'Movie'
    accessType: { type: String, enum: ['free', 'premium'], default: 'free' },
    videoProvider: { type: String, enum: ['direct', 'rumble', 'youtube'], default: 'direct' },
    videoId: { type: String, default: '', trim: true },
    videoUrl: { type: String, default: '', trim: true },
    embedUrl: { type: String, default: '', trim: true },
    sources: { type: [sourceSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'animes',
  }
);

const episodeSchema = new mongoose.Schema(
  {
    seriesId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Series',
      required: true,
      index: true,
    },
    animeSlug: { type: String, required: true, trim: true, index: true },
    episodeNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    thumbnail: { type: String, default: '', trim: true },
    duration: { type: String, default: '24:00', trim: true },
    accessType: {
      type: String,
      enum: ['free', 'premium'],
      default: 'free',
    },
    videoProvider: {
      type: String,
      enum: ['direct', 'rumble', 'youtube'],
      default: 'direct',
    },
    videoId: { type: String, default: '', trim: true },
    videoUrl: { type: String, default: '', trim: true },
    embedUrl: { type: String, default: '', trim: true },
    sources: {
      type: [sourceSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'episodes',
  }
);

episodeSchema.index({ animeSlug: 1, episodeNumber: 1 });

function getAdminModels() {
  const db = getAdminDb();
  return {
    Admin: db.models.Admin || db.model('Admin', adminSchema),
    Series: db.models.Series || db.model('Series', seriesSchema),
    Episode: db.models.Episode || db.model('Episode', episodeSchema),
  };
}

module.exports = { getAdminModels };

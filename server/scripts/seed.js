const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { isValidRumbleUrl, extractYouTubeVideoId } = require('../utils/videoProviders');
const { ensureRewardDestination } = require('../utils/rewardAds');

/**
 * Ensures the Admin account exists in the Admin database, migrates any legacy
 * Donghua items from the old `animes` collection if present, and preserves
 * only the user's own uploaded test content (Renegade Immortal) when empty.
 */
async function ensureSeedData() {
  const models = getAdminModels();

  // On an initialized production database, do not re-run admin provisioning
  // or legacy setup for every new serverless runtime.
  const { CatalogMeta } = models;
  const marker = { key: 'bootstrap_v1' };
  const sample = process.env.ALLOW_SAMPLE_SEED === 'true';
  const production = !sample && (process.env.VERCEL || process.env.NODE_ENV === 'production');
  const bootstrapped = Boolean(production && await CatalogMeta.exists(marker));
  if (bootstrapped && process.env.BOOTSTRAP_ADMIN_ON_STARTUP !== 'true') return;

  const adminMobile = String(process.env.ADMIN_MOBILE || '').trim();
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');
  if (adminMobile && adminPassword) {
    const { Admin } = models;
    const existingAdmin = await Admin.exists({ mobileNumber: adminMobile });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      await Admin.updateOne({ mobileNumber: adminMobile }, { $setOnInsert: {
        mobileNumber: adminMobile,
        passwordHash,
        displayName: 'Admin',
        role: 'admin',
      } }, { upsert: true });
      console.log('[Seed] Created initial administrator');
    }
  }
  if (bootstrapped) return;

  const { Donghua, DonghuaMovie, Episode, CoinPackage, RewardProvider, PaymentConfig } = models;
  const [donghuaCount, movieCount] = sample
    ? await Promise.all([Donghua.estimatedDocumentCount(), DonghuaMovie.estimatedDocumentCount()])
    : [0, 0];

  const officialPackages = [
    {
      planKey: 'gold_pack',
      name: 'Gold Coin Pack',
      description: 'Instant Gold Coin top-up for unlocking premium episodes & movies.',
      baseCoins: 48,
      bonusCoins: 2,
      coins: 50,
      baseSilverCoins: 0,
      bonusSilverCoins: 0,
      silverCoins: 0,
      adFree: false,
      adFreeDays: 0,
      priceInr: 29,
      currency: 'INR',
      badge: 'INSTANT TOP-UP',
      sortOrder: 1,
      active: true,
    },
    {
      planKey: 'base_combo',
      name: 'Base Combo',
      description: '65 Gold Coins + 150 Silver Coins + 30 Days Complete Website-Wide Ad-Free Access.',
      baseCoins: 65,
      bonusCoins: 0,
      coins: 65,
      baseSilverCoins: 150,
      bonusSilverCoins: 0,
      silverCoins: 150,
      adFree: true,
      adFreeDays: 30,
      priceInr: 69,
      currency: 'INR',
      badge: 'TOP PICK',
      sortOrder: 2,
      active: true,
    },
    {
      planKey: 'plus_combo',
      name: 'Plus Combo',
      description: '100 Gold Coins (95+5) + 220 Silver Coins (210+10) + 30 Days Complete Ad-Free Access.',
      baseCoins: 95,
      bonusCoins: 5,
      coins: 100,
      baseSilverCoins: 210,
      bonusSilverCoins: 10,
      silverCoins: 220,
      adFree: true,
      adFreeDays: 30,
      priceInr: 99,
      currency: 'INR',
      badge: '30-DAY AD-FREE',
      sortOrder: 3,
      active: true,
    },
  ];

  // Clean up legacy Starter/Mid/Value packs once if new plans are not yet present
  const hasNewPlans = await CoinPackage.exists({ planKey: { $in: ['gold_pack', 'base_combo', 'plus_combo'] } });
  if (!hasNewPlans) {
    await CoinPackage.deleteMany({
      name: { $in: ['Starter Pack', 'Mid Pack', 'Value Pack'] },
    });
    for (const pkg of officialPackages) {
      await CoinPackage.findOneAndUpdate(
        { planKey: pkg.planKey },
        { $setOnInsert: pkg },
        { upsert: true, new: true }
      );
    }
    console.log('[Seed] Seeded official Gold/Combo Subscription Plans (₹29, ₹69, ₹99)');
  }

  // Seed 6 default URL Shortener Reward Providers (inactive until configured by Admin)
  if (!await RewardProvider.exists({})) {
    const defaults = [
      { name: 'VPLink', slug: 'vplink', silverReward: 5, displayOrder: 1, active: false, cooldownMinutes: 720, dailyClaimLimit: 1 },
      { name: 'Arolinks', slug: 'arolinks', silverReward: 5, displayOrder: 2, active: false, cooldownMinutes: 720, dailyClaimLimit: 1 },
      { name: 'GPLinks', slug: 'gplinks', silverReward: 5, displayOrder: 3, active: false, cooldownMinutes: 720, dailyClaimLimit: 1 },
      { name: 'InShortURL', slug: 'inshorturl', silverReward: 5, displayOrder: 4, active: false, cooldownMinutes: 720, dailyClaimLimit: 1 },
      { name: 'EarnSip', slug: 'earnsip', silverReward: 3.5, displayOrder: 5, active: false, cooldownMinutes: 720, dailyClaimLimit: 1 },
      { name: 'NowShort', slug: 'nowshort', silverReward: 1.5, displayOrder: 6, active: false, cooldownMinutes: 720, dailyClaimLimit: 1 },
    ];
    await RewardProvider.bulkWrite(defaults.map(doc => ({
      updateOne: { filter: { slug: doc.slug }, update: { $setOnInsert: doc }, upsert: true },
    })));
    console.log('[Seed] Seeded 6 default URL Shortener Reward Providers (inactive by default)');
  }

  // Only migrate legacy records or restore sample test content if explicitly enabled
  if (process.env.ALLOW_SAMPLE_SEED === 'true' && donghuaCount === 0 && movieCount === 0) {
    try {
      const db = Donghua.db;
      const collections = await db.listCollections({ name: 'animes' }).toArray();

      if (collections.length > 0) {
        const legacyDocs = await db.collection('animes').find({}).toArray();
        const donghuaIdMap = new Map();

        for (const item of legacyDocs) {
          if (item.category === 'Donghua') {
            const created = await Donghua.create({
              slug: item.slug,
              title: item.title,
              altTitle: item.altTitle || '',
              description: item.synopsis || item.description || '',
              poster: item.poster || '',
              cover: item.poster || '',
              banner: item.banner || item.poster || '',
              genres: Array.isArray(item.genres) ? item.genres : ['Action', 'Fantasy'],
              releaseYear: item.releaseYear || new Date().getFullYear(),
              status: item.status === 'Completed' ? 'Completed' : 'Ongoing',
              totalEpisodes: item.totalEpisodes || 0,
              episodeCount: item.episodeCount || 0,
              languages: Array.isArray(item.languages) ? item.languages : ['Chinese', 'Tamil'],
              rating: item.rating || 8.0,
              subDub: item.subDub || 'SUB • DUB',
              duration: item.duration || '24m',
              featured: Boolean(item.featured),
              popular: Boolean(item.popularDonghua || item.popular),
            });
            donghuaIdMap.set(String(item._id), created);
          }
        }

        if (donghuaIdMap.size > 0) {
          const legacyEpisodes = await db.collection('episodes').find({}).toArray();
          for (const ep of legacyEpisodes) {
            const targetDonghua = donghuaIdMap.get(String(ep.seriesId));
            if (!targetDonghua) continue;
            await Episode.updateOne(
              { _id: ep._id },
              {
                $set: {
                  donghuaId: targetDonghua._id,
                  donghuaSlug: targetDonghua.slug,
                },
              }
            );
          }
          console.log(`[Seed] Migrated ${donghuaIdMap.size} legacy Donghua series`);
        }

        await db.collection('animes').drop().catch(() => {});
      }
    } catch (migrationErr) {
      console.warn('[Seed] Legacy migration skipped:', migrationErr.message);
    }
  }

  // Only seed sample test title if explicitly enabled via ALLOW_SAMPLE_SEED=true
  if (process.env.ALLOW_SAMPLE_SEED === 'true' && donghuaCount === 0) {
    const postMigrationCount = await Donghua.estimatedDocumentCount();
    if (postMigrationCount === 0) {
      const uploadedVideoFile =
        '1796101270289-renegade-immortal--263-donghuatamil-animetamilex.mp4';
      const uploadedVideoPath = path.join(__dirname, '..', 'uploads', 'videos', uploadedVideoFile);

      if (fs.existsSync(uploadedVideoPath)) {
        const donghua = await Donghua.create({
          slug: 'renegade-immortal',
          title: 'Renegade Immortal',
          altTitle: '仙逆',
          description:
            'It tells the story of Wang Lin, an ordinary young man in the countryside, who is moved by his heart and cultivates against immortality.',
          genres: ['Action', 'Fantasy'],
          releaseYear: 2026,
          rating: 8.8,
          totalEpisodes: 263,
          episodeCount: 1,
          status: 'Ongoing',
          subDub: 'SUB • DUB',
          languages: ['Chinese', 'English', 'Tamil'],
          poster:
            'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx137653-1wHbCVvABGOr.png',
          cover:
            'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx137653-1wHbCVvABGOr.png',
          banner:
            'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx137653-1wHbCVvABGOr.png',
          duration: '24m',
          featured: true,
          popular: true,
        });

        await Episode.create({
          donghuaId: donghua._id,
          donghuaSlug: donghua.slug,
          episodeNumber: 263,
          title: 'Episode 263',
          duration: '24:00',
          accessType: 'free',
          videoProvider: 'direct',
          sources: [
            {
              quality: '1080p',
              url: `/uploads/videos/${uploadedVideoFile}`,
            },
          ],
        });

        console.log('[Seed] Restored user-uploaded test content: Renegade Immortal (EP 263)');
      }
    }
  }

  // Only inspect episodes missing provider metadata instead of full collection scan
  const episodesNeedingNormalization = await Episode.find({
    $or: [{ videoProvider: { $exists: false } }, { videoProvider: null }, { videoProvider: '' }],
  }).limit(50);

  for (const ep of episodesNeedingNormalization) {
    const firstUrl = ep.videoUrl || ep.sources?.[0]?.url || '';
    if (firstUrl && isValidRumbleUrl(firstUrl)) {
      ep.videoProvider = 'rumble';
      ep.videoUrl = firstUrl;
      await ep.save();
    } else if (firstUrl && extractYouTubeVideoId(firstUrl)) {
      ep.videoProvider = 'youtube';
      ep.videoId = extractYouTubeVideoId(firstUrl);
      ep.videoUrl = firstUrl;
      await ep.save();
    }
  }

  const crypto = require('crypto');
  const existingCfg = await PaymentConfig.findOne({ key: 'default' }).lean();
  if (!existingCfg) {
    await PaymentConfig.updateOne({ key: 'default' }, { $setOnInsert: {
      key: 'default',
      watchAdShortUrl: '',
      watchAdShortUrl1: '',
      watchAdShortUrl2: '',
      watchAdShortUrl3: '',
      watchAdEnabled1: true,
      watchAdEnabled2: true,
      watchAdEnabled3: true,
      adCooldownSeconds: 0,
      adCycleCooldownHours: 12,
      adDailyLimit: 6,
      adConfigVersion: 2,
      watchAdDestinationKey: crypto.randomBytes(16).toString('hex'),
    } }, { upsert: true });
  } else {
    const patch = {};
    if (!existingCfg.watchAdDestinationKey) {
      await ensureRewardDestination(PaymentConfig, existingCfg);
    }
    if ((existingCfg.adConfigVersion || 1) < 2) {
      patch.watchAdShortUrl = '';
      patch.watchAdShortUrl1 = '';
      patch.watchAdShortUrl2 = '';
      patch.watchAdShortUrl3 = '';
      patch.watchAdEnabled1 = true;
      patch.watchAdEnabled2 = true;
      patch.watchAdEnabled3 = true;
      patch.adCooldownSeconds = 0;
      patch.adCycleCooldownHours = 12;
      patch.adDailyLimit = 6;
      patch.adConfigVersion = 2;

      // Expire stale in-progress sessions from the previous configuration
      const { AdRewardSession } = getUserModels();
      await AdRewardSession.updateMany(
        { status: { $in: ['started', 'verified'] } },
        { $set: { status: 'expired', rejectionReason: 'Ad configuration reset' } }
      ).catch(() => {});
    }
    if (Object.keys(patch).length > 0) {
      await PaymentConfig.updateOne({ key: 'default' }, { $set: patch });
    }
  }
  if (production && episodesNeedingNormalization.length < 50) {
    await CatalogMeta.updateOne(marker, { $setOnInsert: { version: 1 } }, { upsert: true });
  }
}

module.exports = { ensureSeedData };

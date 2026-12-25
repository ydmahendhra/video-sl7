const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { isValidRumbleUrl, extractYouTubeVideoId } = require('../utils/videoProviders');

/**
 * Ensures the Admin account exists in the Admin database, migrates any legacy
 * Donghua items from the old `animes` collection if present, and preserves
 * only the user's own uploaded test content (Renegade Immortal) when empty.
 */
async function ensureSeedData() {
  const { Admin, Donghua, DonghuaMovie, Episode, CoinPackage, PaymentConfig } = getAdminModels();

  const adminMobile = String(process.env.ADMIN_MOBILE || '').trim();
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');

  if (adminMobile && adminPassword) {
    const existingAdmin = await Admin.exists({ mobileNumber: adminMobile });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      await Admin.create({
        mobileNumber: adminMobile,
        passwordHash,
        displayName: 'Admin',
        role: 'admin',
      });
      console.log(`[Seed] Created Admin account for mobile ${adminMobile}`);
    }
  }

  const [donghuaCount, movieCount, coinPackageCount] = await Promise.all([
    Donghua.estimatedDocumentCount(),
    DonghuaMovie.estimatedDocumentCount(),
    CoinPackage.estimatedDocumentCount(),
  ]);

  const officialPackages = [
    { name: 'Starter Pack', baseCoins: 65, bonusCoins: 0, coins: 65, priceInr: 39, currency: 'INR', badge: '', sortOrder: 1, active: true },
    { name: 'Mid Pack', baseCoins: 131, bonusCoins: 10, coins: 141, priceInr: 79, currency: 'INR', badge: '+10 Bonus', sortOrder: 2, active: true },
    { name: 'Value Pack', baseCoins: 198, bonusCoins: 20, coins: 218, priceInr: 119, currency: 'INR', badge: 'Best Value', sortOrder: 3, active: true },
  ];

  await CoinPackage.deleteMany({
    $or: [
      { coins: { $in: [30, 60, 100, 200, 500] } },
      { name: { $nin: officialPackages.map((p) => p.name) } },
    ],
  });

  for (const pkg of officialPackages) {
    const canonical = await CoinPackage.findOneAndUpdate(
      { name: pkg.name },
      { $set: pkg },
      { upsert: true, new: true }
    );
    await CoinPackage.deleteMany({
      _id: { $ne: canonical._id },
      $or: [{ name: pkg.name }, { priceInr: pkg.priceInr }],
    });
  }
  if (coinPackageCount === 0) {
    console.log('[Seed] Seeded official Gold coin packages');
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
    await PaymentConfig.create({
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
    });
  } else {
    const patch = {};
    if (!existingCfg.watchAdDestinationKey) {
      patch.watchAdDestinationKey = crypto.randomBytes(16).toString('hex');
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
}

module.exports = { ensureSeedData };

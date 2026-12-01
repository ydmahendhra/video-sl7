const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { getAdminModels } = require('../models/adminModels');
const { isValidRumbleUrl, extractYouTubeVideoId } = require('../utils/videoProviders');

/**
 * Ensures the Admin account exists in the Admin database and preserves ONLY
 * the user's own uploaded test content (Renegade Immortal + Episode 263).
 */
async function ensureSeedData() {
  const { Admin, Series, Episode } = getAdminModels();

  const adminMobile = String(process.env.ADMIN_MOBILE || '').trim();
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');

  if (adminMobile && adminPassword) {
    const existingAdmin = await Admin.findOne({ mobileNumber: adminMobile });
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

  // Only seed the user's already-uploaded test title (Renegade Immortal + Ep 263) if DB is empty
  const seriesCount = await Series.countDocuments();
  if (seriesCount === 0) {
    const uploadedVideoFile =
      '1796101270289-renegade-immortal--263-donghuatamil-animetamilex.mp4';
    const uploadedVideoPath = path.join(__dirname, '..', 'uploads', 'videos', uploadedVideoFile);

    if (fs.existsSync(uploadedVideoPath)) {
      const series = await Series.create({
        slug: 'renegade-immortal',
        title: 'Renegade Immortal',
        altTitle: '仙逆',
        category: 'Donghua',
        synopsis:
          'It tells the story of Wang Lin, an ordinary young man in the countryside, who is moved by his heart and cultivates against immortality.',
        genres: ['Action', 'Fantasy'],
        releaseYear: 2026,
        rating: 8.8,
        totalEpisodes: 263,
        episodeCount: 263,
        status: 'Ongoing',
        subDub: 'SUB • DUB',
        languages: ['Chinese', 'English', 'Tamil'],
        poster:
          'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx137653-1wHbCVvABGOr.png',
        banner:
          'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx137653-1wHbCVvABGOr.png',
        duration: '24m',
        featured: true,
        trending: false,
        popularDonghua: true,
        accessType: 'free',
      });

      await Episode.create({
        seriesId: series._id,
        animeSlug: series.slug,
        episodeNumber: 263,
        title: 'Episode 263',
        duration: '24:00',
        accessType: 'free',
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

  // Migrate any existing episode whose URL is a Rumble or YouTube URL
  const episodes = await Episode.find();
  for (const ep of episodes) {
    const firstUrl = ep.videoUrl || ep.sources?.[0]?.url || '';
    if (firstUrl && isValidRumbleUrl(firstUrl) && ep.videoProvider !== 'rumble') {
      ep.videoProvider = 'rumble';
      ep.videoUrl = firstUrl;
      await ep.save();
    } else if (firstUrl && extractYouTubeVideoId(firstUrl) && ep.videoProvider !== 'youtube') {
      ep.videoProvider = 'youtube';
      ep.videoId = extractYouTubeVideoId(firstUrl);
      ep.videoUrl = firstUrl;
      await ep.save();
    }
  }
}

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const { connectDatabases, closeDatabases } = require('../config/db');
  connectDatabases()
    .then(() => ensureSeedData())
    .then(() => closeDatabases())
    .then(() => {
      console.log('[Seed] Done.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Error:', err);
      process.exit(1);
    });
}

module.exports = { ensureSeedData };

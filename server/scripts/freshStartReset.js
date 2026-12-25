const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectDatabases, closeDatabases } = require('../config/db');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');

function getArgValue(prefix) {
  const found = process.argv.find((a) => a.startsWith(`${prefix}=`));
  return found ? found.slice(prefix.length + 1) : '';
}

async function run() {
  const args = process.argv.slice(2);
  const isConfirm = args.includes('--confirm');
  const allowLocal = args.includes('--allow-local');

  const adminUriArg = getArgValue('--admin-uri');
  const userUriArg = getArgValue('--user-uri');
  if (adminUriArg) process.env.MONGODB_ADMIN_URI = adminUriArg;
  if (userUriArg) process.env.MONGODB_USER_URI = userUriArg;
  if (adminUriArg || userUriArg) process.env.USE_EMBEDDED_MONGOD = 'false';

  const adminUri = String(process.env.MONGODB_ADMIN_URI || process.env.MONGODB_URI || '');
  const userUri = String(process.env.MONGODB_USER_URI || process.env.MONGODB_URI || '');

  const isLocal =
    process.env.USE_EMBEDDED_MONGOD === 'true' ||
    /127\.0\.0\.1|localhost/i.test(adminUri) ||
    /127\.0\.0\.1|localhost/i.test(userUri);

  if (isLocal && !allowLocal) {
    console.error('Refusing to run against local/embedded MongoDB without --allow-local.');
    console.error('Pass your production MongoDB URIs via --admin-uri="..." --user-uri="..."');
    process.exit(1);
  }

  console.log('===================================================================');
  console.log(' Donghua Tamil — Fresh Start Reset (Preserve Users & Artists)');
  console.log('===================================================================');
  console.log(`Mode: ${isConfirm ? 'LIVE RESET (--confirm)' : 'DRY RUN + BACKUP (safe preview)'}`);

  await connectDatabases();

  const adminModels = getAdminModels();
  const userModels = getUserModels();

  const allModels = [
    ['Admin', adminModels.Admin],
    ['AdminAuditLog', adminModels.AdminAuditLog],
    ['Donghua', adminModels.Donghua],
    ['DonghuaMovie', adminModels.DonghuaMovie],
    ['Episode', adminModels.Episode],
    ['MediaAsset', adminModels.MediaAsset],
    ['CoinPackage', adminModels.CoinPackage],
    ['PaymentConfig', adminModels.PaymentConfig],
    ['User', userModels.User],
    ['WatchHistory', userModels.WatchHistory],
    ['WatchAnalyticsSession', userModels.WatchAnalyticsSession],
    ['EpisodeUnlock', userModels.EpisodeUnlock],
    ['CoinPurchase', userModels.CoinPurchase],
    ['CoinTransaction', userModels.CoinTransaction],
    ['AdRewardSession', userModels.AdRewardSession],
    ['AdLinkCooldown', userModels.AdLinkCooldown],
    ['LoginAttempt', userModels.LoginAttempt],
    ['Comment', userModels.Comment],
    ['ArtistApplication', userModels.ArtistApplication],
    ['ContentLike', userModels.ContentLike],
  ];

  // 1. Full JSON backup BEFORE any modification
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, '..', 'backups', `fresh-start-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  console.log(`\n[1/3] Creating full backup in:\n  ${backupDir}\n`);
  for (const [name, Model] of allModels) {
    const docs = await Model.find().lean();
    const filePath = path.join(backupDir, `${name}.json`);
    fs.writeFileSync(filePath, JSON.stringify(docs, null, 2), 'utf8');
    console.log(`  - ${name.padEnd(22)} : ${docs.length} record(s) backed up`);
  }

  // 2. Audit existing users, artists & payment records
  const [normalUsersCount, artistUsersCount, completedPurchases] = await Promise.all([
    userModels.User.countDocuments({ role: 'user' }),
    userModels.User.countDocuments({ role: 'artist' }),
    userModels.CoinPurchase.find({ status: 'completed' })
      .select('orderId amount currency coins createdAt')
      .lean(),
  ]);

  console.log('\n[2/3] Preservation & Fresh Start Plan:');
  console.log(`  - PRESERVE Normal Users : ${normalUsersCount}`);
  console.log(`  - PRESERVE Artists      : ${artistUsersCount}`);
  console.log('  - PRESERVE Admins, Donghua, Movies, Episodes, CoinPackages, PaymentConfig');
  console.log(`  - Completed CoinPurchases found (${completedPurchases.length}):`);
  for (const p of completedPurchases) {
    console.log(
      `      * ${p.orderId} | ${p.amount} ${p.currency} | ${p.coins} coins | ${new Date(p.createdAt).toISOString()}`
    );
  }

  if (!isConfirm) {
    console.log('\n[DRY RUN COMPLETE] No records were modified or deleted.');
    console.log('Verify the backup and completed purchase list above, then run with --confirm.');
    await closeDatabases();
    return;
  }

  // 3. Execute fresh start reset while preserving User & Artist accounts
  console.log('\n[3/3] Resetting testing activity, balances & historical analytics...');
  const resetAt = new Date();

  await Promise.all([
    userModels.User.updateMany(
      {},
      {
        $set: {
          silverBalance: 0,
          totalSilverEarned: 0,
          totalSilverSpent: 0,
          goldBalance: 0,
          totalGoldPurchased: 0,
          totalGoldSpent: 0,
          coinBalance: 0,
          totalCoinsPurchased: 0,
          totalCoinsSpent: 0,
        },
      }
    ),
    adminModels.Donghua.updateMany(
      {},
      {
        $set: {
          viewsCount: 0,
          uniqueViewersCount: 0,
          completedCount: 0,
          watchTimeSeconds: 0,
          likesCount: 0,
          bookmarksCount: 0,
        },
      }
    ),
    adminModels.DonghuaMovie.updateMany(
      {},
      {
        $set: {
          viewsCount: 0,
          uniqueViewersCount: 0,
          completedCount: 0,
          watchTimeSeconds: 0,
          likesCount: 0,
          bookmarksCount: 0,
        },
      }
    ),
    adminModels.Episode.updateMany(
      {},
      {
        $set: {
          viewsCount: 0,
          uniqueViewersCount: 0,
          completedCount: 0,
          watchTimeSeconds: 0,
          likesCount: 0,
        },
      }
    ),
    adminModels.AdminAuditLog.deleteMany({}),
    userModels.WatchHistory.deleteMany({}),
    userModels.WatchAnalyticsSession.deleteMany({}),
    userModels.EpisodeUnlock.deleteMany({}),
    userModels.CoinPurchase.deleteMany({}),
    userModels.CoinTransaction.deleteMany({}),
    userModels.AdRewardSession.deleteMany({}),
    userModels.AdLinkCooldown.deleteMany({}),
    userModels.LoginAttempt.deleteMany({}),
    userModels.ContentLike.deleteMany({}),
    adminModels.PaymentConfig.updateOne(
      { key: 'default' },
      { $set: { analyticsResetAt: resetAt } },
      { upsert: true }
    ),
  ]);

  const [finalUsers, finalArtists] = await Promise.all([
    userModels.User.countDocuments({ role: 'user' }),
    userModels.User.countDocuments({ role: 'artist' }),
  ]);

  console.log('\n[VERIFICATION] Fresh Start Complete:');
  console.log(`  - Preserved Users        : ${finalUsers}`);
  console.log(`  - Preserved Artists      : ${finalArtists}`);
  console.log(`  - Analytics Baseline Set : ${resetAt.toISOString()}`);
  await closeDatabases();
}

run().catch(async (err) => {
  console.error('Fresh start reset failed:', err);
  await closeDatabases().catch(() => {});
  process.exit(1);
});

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectDatabases, closeDatabases } = require('../config/db');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { ensureSeedData } = require('./seed');

async function run() {
  const args = process.argv.slice(2);
  const isConfirm = args.includes('--confirm');

  console.log('=====================================================');
  console.log(' Donghua Tamil — Database Backup & Clean Reset Tool');
  console.log('=====================================================');
  console.log(`Mode: ${isConfirm ? 'LIVE RESET (--confirm)' : 'DRY RUN + BACKUP (safe preview)'}`);
  console.log(`Admin DB URI set: ${Boolean(process.env.MONGODB_ADMIN_URI || process.env.MONGODB_URI)}`);
  console.log(`User DB URI set:  ${Boolean(process.env.MONGODB_USER_URI || process.env.MONGODB_URI)}`);

  await connectDatabases();
  await ensureSeedData();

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

  // 1. Create timestamped JSON backup of all collections BEFORE any deletion
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, '..', 'backups', `backup-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  console.log(`\n[1/3] Creating full database backup in:\n  ${backupDir}\n`);
  const countsBefore = {};
  for (const [name, Model] of allModels) {
    const docs = await Model.find().lean();
    countsBefore[name] = docs.length;
    const filePath = path.join(backupDir, `${name}.json`);
    fs.writeFileSync(filePath, JSON.stringify(docs, null, 2), 'utf8');
    if (!fs.existsSync(filePath)) {
      throw new Error(`Backup verification failed for ${name}`);
    }
    console.log(`  - ${name.padEnd(22)} : ${docs.length} record(s) backed up`);
  }

  // Identify Super Admin to preserve
  const adminMobile = String(process.env.ADMIN_MOBILE || '').trim();
  const superAdmin =
    (adminMobile && (await adminModels.Admin.findOne({ mobileNumber: adminMobile }).lean())) ||
    (await adminModels.Admin.findOne({ role: { $in: ['super_admin', 'admin'] } })
      .sort({ createdAt: 1 })
      .lean());

  console.log('\n[2/3] Preservation & Cleanup Plan:');
  console.log(
    `  - PRESERVE Super Admin : ${superAdmin ? `${superAdmin.displayName} (${superAdmin.mobileNumber})` : 'NONE FOUND (will create from ADMIN_MOBILE)'}`
  );
  console.log(`  - PRESERVE CoinPackages: ${countsBefore.CoinPackage} official package(s)`);
  console.log(`  - PRESERVE PaymentConfig: ${countsBefore.PaymentConfig} config(s)`);
  console.log('  - CLEAR Users, Artists, Donghua, Movies, Episodes, Media, WatchHistory,');
  console.log('    WatchAnalyticsSession, EpisodeUnlocks, CoinPurchases, CoinTransactions,');
  console.log('    AdRewardSessions, AdLinkCooldowns, LoginAttempts, Comments, Likes, AuditLogs.');

  if (!isConfirm) {
    console.log('\n[DRY RUN COMPLETE] No records were deleted.');
    console.log('Backup verified. To execute the reset, re-run with --confirm:');
    console.log('  node server/scripts/resetDatabase.js --confirm\n');
    await closeDatabases();
    return;
  }

  console.log('\n[3/3] Executing clean database reset...');
  const deleteTargets = [
    adminModels.AdminAuditLog,
    adminModels.Donghua,
    adminModels.DonghuaMovie,
    adminModels.Episode,
    adminModels.MediaAsset,
    userModels.User,
    userModels.WatchHistory,
    userModels.WatchAnalyticsSession,
    userModels.EpisodeUnlock,
    userModels.CoinPurchase,
    userModels.CoinTransaction,
    userModels.AdRewardSession,
    userModels.AdLinkCooldown,
    userModels.LoginAttempt,
    userModels.Comment,
    userModels.ArtistApplication,
    userModels.ContentLike,
  ];

  await Promise.all(deleteTargets.map((Model) => Model.deleteMany({})));

  if (superAdmin) {
    await adminModels.Admin.deleteMany({ _id: { $ne: superAdmin._id } });
  }

  // Re-ensure Super Admin, official CoinPackages, and PaymentConfig
  await ensureSeedData();

  console.log('\n[VERIFICATION] Post-reset collection counts:');
  for (const [name, Model] of allModels) {
    const count = await Model.countDocuments();
    console.log(`  - ${name.padEnd(22)} : ${count}`);
  }

  console.log('\nDatabase reset complete. All dashboard metrics are now at 0.');
  await closeDatabases();
}

run().catch(async (err) => {
  console.error('Database reset failed:', err);
  await closeDatabases().catch(() => {});
  process.exit(1);
});

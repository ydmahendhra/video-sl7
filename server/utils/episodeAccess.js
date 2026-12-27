const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { resolveAccountFromReq } = require('../middleware/auth');
const { resolveItemCoinRequirement, extractUserCoinBalances } = require('./coinService');
const { extractDriveFileIdFromUrl } = require('./googleDrive');

function parseCookiesHeader(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

async function checkAccess(doc, targetType, account) {
  const { accessType, coinType, coinPrice: requiredCoins } = resolveItemCoinRequirement(doc);
  const coinLabel = coinType === 'silver' ? 'Silver Coins' : 'Gold Coins';

  if (accessType !== 'premium' || requiredCoins <= 0) {
    return { allowed: true, unlocked: true, requiredCoins: 0, coinType: 'gold' };
  }
  if (!account) {
    return {
      allowed: false,
      status: 401,
      requiredCoins,
      coinType,
      silverBalance: 0,
      goldBalance: 0,
      coinBalance: 0,
      canAfford: false,
      error: `This ${targetType} requires ${requiredCoins} ${coinLabel}. Please log in to unlock or watch.`,
    };
  }
  if (account.role === 'admin') {
    return { allowed: true, unlocked: true, requiredCoins, coinType };
  }

  const { EpisodeUnlock } = getUserModels();
  const unlocked = Boolean(
    await EpisodeUnlock.exists({
      userId: account.id,
      targetType,
      targetId: String(doc._id),
    })
  );

  if (unlocked) {
    return { allowed: true, unlocked: true, requiredCoins, coinType };
  }

  const { silverBalance, goldBalance } = extractUserCoinBalances(account);
  const relevantBalance = coinType === 'silver' ? silverBalance : goldBalance;
  return {
    allowed: false,
    status: 402,
    requiresCoins: true,
    requiredCoins,
    coinType,
    silverBalance,
    goldBalance,
    coinBalance: relevantBalance,
    canAfford: relevantBalance >= requiredCoins,
    error: `Unlock this ${targetType} permanently using ${requiredCoins} ${coinLabel}.`,
  };
}

/**
 * Resolves a Drive-backed episode for GET /api/episodes/:episodeId/drive.
 * Returns null if the feature flag is off, the episode/series is missing or unpublished,
 * or the episode is not a Google Drive source.
 */
async function resolveEpisode(request, episodeId) {
  if (process.env.ENABLE_DRIVE_STREAM_PROXY !== 'true') {
    return null;
  }
  if (!mongoose.Types.ObjectId.isValid(String(episodeId || ''))) {
    return null;
  }

  const { Donghua, Episode } = getAdminModels();
  const episode = await Episode.findById(episodeId).lean();
  if (!episode) {
    return null;
  }

  const donghua = await Donghua.findById(episode.donghuaId).lean();
  if (!donghua || ['pending', 'rejected'].includes(donghua.approvalStatus)) {
    return null;
  }
  if (['pending', 'rejected'].includes(episode.approvalStatus)) {
    return null;
  }

  const provider = String(episode.videoProvider || '').toLowerCase();
  if (provider === 'youtube' || provider === 'rumble') {
    return null;
  }

  const fileId =
    extractDriveFileIdFromUrl(episode.videoUrl || episode.sources?.[0]?.url || episode.embedUrl) ||
    (provider === 'direct' && /^[\w-]{10,128}$/.test(String(episode.videoId || ''))
      ? String(episode.videoId)
      : '');

  if (!fileId) {
    return null;
  }

  const cookieHeader = request?.headers?.get ? request.headers.get('cookie') : '';
  const authHeader = request?.headers?.get ? request.headers.get('authorization') : '';
  const account = await resolveAccountFromReq({
    cookies: parseCookiesHeader(cookieHeader),
    headers: { authorization: authHeader || '' },
  });

  const access = await checkAccess(episode, 'episode', account);
  return {
    provider: 'gdrive',
    fileId,
    allowed: Boolean(access?.allowed),
  };
}

module.exports = {
  checkAccess,
  resolveEpisode,
};

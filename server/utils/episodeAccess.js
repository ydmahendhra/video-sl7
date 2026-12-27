const mongoose = require('mongoose');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const { resolveAccountFromReq } = require('../middleware/auth');
const { resolveItemCoinRequirement, extractUserCoinBalances } = require('./coinService');
const { selectVariant } = require('./driveVariants');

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

// Share concurrent reads only. Never reuse a viewer's permissions or a completed lookup.
const pendingEpisodes = new Map();
async function loadPublishedEpisode(episodeId) {
  const { Donghua, Episode } = getAdminModels();
  const episode = await Episode.findById(episodeId, 'donghuaId approvalStatus videoProvider videoId videoUrl embedUrl sources accessType coinType coinPrice').lean();
  if (!episode) {
    return null;
  }

  const donghua = await Donghua.findById(episode.donghuaId, 'approvalStatus').lean();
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

  return episode;
}

/**
 * Resolves a Drive-backed episode for GET /api/episodes/:episodeId/drive.
 * Returns null if the episode/series is missing or unpublished,
 * or the episode is not a Google Drive source.
 */
async function resolveEpisode(request, episodeId) {
  if (!mongoose.Types.ObjectId.isValid(String(episodeId || ''))) {
    return null;
  }

  const key = String(episodeId);
  if (!pendingEpisodes.has(key)) {
    pendingEpisodes.set(key, loadPublishedEpisode(key).finally(() => pendingEpisodes.delete(key)));
  }
  const episode = await pendingEpisodes.get(key);
  if (!episode) return null;
  const variant = selectVariant(episode, request.url);
  const fileId = variant?.id;
  if (!fileId) {
    return null;
  }

  const cookieHeader = request?.headers?.get ? request.headers.get('cookie') : '';
  const authHeader = request?.headers?.get ? request.headers.get('authorization') : '';
  const account = episode.accessType !== 'premium' ? null : await resolveAccountFromReq({
    cookies: parseCookiesHeader(cookieHeader),
    headers: { authorization: authHeader || '' },
  });

  const access = await checkAccess(episode, 'episode', account);
  return {
    provider: 'gdrive',
    fileId,
    resourceKey: new URL(variant.url || '/', 'https://local.invalid').searchParams.get('resourcekey'),
    allowed: Boolean(access?.allowed),
  };
}

module.exports = {
  checkAccess,
  resolveEpisode,
};

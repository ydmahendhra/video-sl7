const crypto = require('crypto');
const { getUserModels } = require('../models/userModels');

function getAdSigningSecret() {
  return process.env.AD_REWARD_SECRET || process.env.JWT_SECRET || 'donghua-tamil-ad-secret';
}

function hashValue(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex');
}

function signAdSessionToken(sessionId, userId) {
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${sessionId}:${userId}:${nonce}`;
  const sig = crypto.createHmac('sha256', getAdSigningSecret()).update(payload).digest('hex');
  return `${payload}:${sig}`;
}

function verifyAdSessionToken(token, sessionId, userId) {
  const parts = String(token || '').split(':');
  if (parts.length !== 4) return false;
  const [tokSessionId, tokUserId, nonce, sig] = parts;
  if (tokSessionId !== String(sessionId) || tokUserId !== String(userId) || !nonce || !sig) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getAdSigningSecret())
    .update(`${tokSessionId}:${tokUserId}:${nonce}`)
    .digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signVerifiedClaimToken(sessionId, userId, verifiedAtMs) {
  const payload = `verified:${sessionId}:${userId}:${verifiedAtMs}`;
  const sig = crypto.createHmac('sha256', getAdSigningSecret()).update(payload).digest('hex');
  return `${payload}:${sig}`;
}

function verifyVerifiedClaimToken(token, sessionId, userId, verifiedAtMs) {
  const parts = String(token || '').split(':');
  if (parts.length !== 5) return false;
  const [prefix, tokSessionId, tokUserId, tokVerifiedMs, sig] = parts;
  if (
    prefix !== 'verified' ||
    tokSessionId !== String(sessionId) ||
    tokUserId !== String(userId) ||
    tokVerifiedMs !== String(verifiedAtMs) ||
    !sig
  ) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getAdSigningSecret())
    .update(`verified:${tokSessionId}:${tokUserId}:${tokVerifiedMs}`)
    .digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resolveItemCoinRequirement(doc) {
  if (!doc || doc.accessType !== 'premium') {
    return { accessType: 'free', coinType: 'gold', coinPrice: 0 };
  }
  const coinType = doc.coinType === 'silver' ? 'silver' : 'gold';
  const coinPrice = Math.max(1, Math.floor(Number(doc.coinPrice) || 10));
  return { accessType: 'premium', coinType, coinPrice };
}

function extractUserCoinBalances(userDoc) {
  const legacy = Math.max(0, Number(userDoc?.coinBalance) || 0);
  const hasExplicitGold = userDoc?.goldBalance !== undefined && userDoc?.goldBalance !== null;
  const goldBalance = hasExplicitGold
    ? Math.max(0, Number(userDoc.goldBalance) || 0) ||
      (legacy > 0 && !userDoc?.totalGoldSpent && !userDoc?.totalGoldPurchased ? legacy : 0)
    : legacy;
  const silverBalance = Math.max(0, Number(userDoc?.silverBalance) || 0);
  return { silverBalance, goldBalance };
}

/**
 * Atomically credits Silver or Gold coins and writes an immutable CoinTransaction log.
 */
async function creditUserCoins({
  userId,
  coinType = 'gold',
  coins,
  type = 'purchase',
  description,
  purchaseId = null,
  adSessionId = '',
  claimTransactionId = '',
  performedByName = '',
  countAsEarnedOrPurchased = true,
}) {
  const amount = Math.floor(Number(coins));
  if (!Number.isFinite(amount) || amount < 1) return null;

  const { User, CoinTransaction } = getUserModels();
  const isSilver = coinType === 'silver';

  // Ensure legacy coinBalance is synced if user hasn't migrated to goldBalance yet
  if (!isSilver) {
    const existing = await User.findById(userId)
      .select('goldBalance coinBalance totalGoldPurchased totalGoldSpent')
      .lean();
    if (
      existing &&
      (existing.goldBalance === undefined ||
        (existing.goldBalance === 0 &&
          existing.coinBalance > 0 &&
          !existing.totalGoldPurchased &&
          !existing.totalGoldSpent))
    ) {
      await User.updateOne(
        { _id: userId },
        {
          $set: {
            goldBalance: Math.max(0, Number(existing.coinBalance) || 0),
          },
        }
      );
    }
  }

  const incFields = isSilver
    ? {
        silverBalance: amount,
        ...(countAsEarnedOrPurchased ? { totalSilverEarned: amount } : {}),
      }
    : {
        goldBalance: amount,
        coinBalance: amount,
        ...(countAsEarnedOrPurchased
          ? { totalGoldPurchased: amount, totalCoinsPurchased: amount }
          : {}),
      };

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    { $inc: incFields },
    { new: true }
  );
  if (!updatedUser) return null;

  const balanceAfter = isSilver ? updatedUser.silverBalance : updatedUser.goldBalance;
  const tx = await CoinTransaction.create({
    userId,
    coinType: isSilver ? 'silver' : 'gold',
    type,
    direction: 'credit',
    coins: amount,
    description,
    purchaseId,
    adSessionId: String(adSessionId || '').trim(),
    claimTransactionId: String(claimTransactionId || '').trim(),
    performedByName,
    balanceAfter,
  });

  return { user: updatedUser, transaction: tx, balanceAfter };
}

/**
 * Atomically debits Silver or Gold coins with a $gte balance guard.
 */
async function debitUserCoins({
  userId,
  coinType = 'gold',
  coins,
  type = 'spend',
  description,
  episodeName = '',
  targetType = '',
  targetId = '',
  performedByName = '',
}) {
  const amount = Math.floor(Number(coins));
  if (!Number.isFinite(amount) || amount < 1) return { ok: false, error: 'Invalid coin amount.' };

  const { User, CoinTransaction } = getUserModels();
  const isSilver = coinType === 'silver';

  if (!isSilver) {
    const existing = await User.findById(userId)
      .select('goldBalance coinBalance totalGoldPurchased totalGoldSpent')
      .lean();
    if (
      existing &&
      (existing.goldBalance === undefined ||
        (existing.goldBalance === 0 &&
          existing.coinBalance > 0 &&
          !existing.totalGoldPurchased &&
          !existing.totalGoldSpent))
    ) {
      await User.updateOne(
        { _id: userId },
        { $set: { goldBalance: Math.max(0, Number(existing.coinBalance) || 0) } }
      );
    }
  }

  const filter = isSilver
    ? { _id: userId, silverBalance: { $gte: amount } }
    : { _id: userId, goldBalance: { $gte: amount } };

  const incFields = isSilver
    ? {
        silverBalance: -amount,
        ...(type === 'spend' ? { totalSilverSpent: amount } : {}),
      }
    : {
        goldBalance: -amount,
        coinBalance: -amount,
        ...(type === 'spend' ? { totalGoldSpent: amount, totalCoinsSpent: amount } : {}),
      };

  const updatedUser = await User.findOneAndUpdate(filter, { $inc: incFields }, { new: true });
  if (!updatedUser) {
    const current = await User.findById(userId).select('silverBalance goldBalance coinBalance').lean();
    if (!current) return { ok: false, notFound: true, error: 'User not found.' };
    const { silverBalance, goldBalance } = extractUserCoinBalances(current);
    return {
      ok: false,
      insufficient: true,
      silverBalance,
      goldBalance,
      error: `Insufficient ${isSilver ? 'Silver' : 'Gold'} Coin balance.`,
    };
  }

  const balanceAfter = isSilver ? updatedUser.silverBalance : updatedUser.goldBalance;
  const tx = await CoinTransaction.create({
    userId,
    coinType: isSilver ? 'silver' : 'gold',
    type,
    direction: 'debit',
    coins: amount,
    description,
    episodeName,
    targetType,
    targetId,
    performedByName,
    balanceAfter,
  });

  return { ok: true, user: updatedUser, transaction: tx, balanceAfter };
}

module.exports = {
  hashValue,
  signAdSessionToken,
  verifyAdSessionToken,
  signVerifiedClaimToken,
  verifyVerifiedClaimToken,
  resolveItemCoinRequirement,
  extractUserCoinBalances,
  creditUserCoins,
  debitUserCoins,
};

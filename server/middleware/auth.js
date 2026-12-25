const jwt = require('jsonwebtoken');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');

const COOKIE_NAME = 'donghua_token';
let warnedMissingSecret = false;

function getJwtSecret() {
  if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production' && !warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn('SECURITY WARNING: JWT_SECRET is not set in production environment!');
  }
  return process.env.JWT_SECRET || 'donghua-tamil-dev-secret-change-in-production';
}

function sanitizeAccount(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.passwordHash;
  const legacyBalance = Math.max(0, Number(obj.coinBalance) || 0);
  const hasExplicitGold = obj.goldBalance !== undefined && obj.goldBalance !== null;
  const goldBalance = hasExplicitGold
    ? Math.max(0, Number(obj.goldBalance) || 0) || (legacyBalance > 0 && !obj.totalGoldSpent && !obj.totalGoldPurchased ? legacyBalance : 0)
    : legacyBalance;
  const silverBalance = Math.max(0, Number(obj.silverBalance) || 0);

  return {
    id: String(obj._id),
    mobileNumber: obj.mobileNumber,
    email: obj.email || '',
    role: obj.role,
    displayName: obj.displayName || (obj.role === 'admin' ? 'Administrator' : 'Donghua Fan'),
    bio: obj.bio || '',
    preferredLanguage: obj.preferredLanguage || 'Tamil',
    avatarColor: obj.avatarColor || 'from-[#1D4ED8] to-[#38BDF8]',
    avatarUrl: obj.avatarUrl || '',
    silverBalance,
    totalSilverEarned: Math.max(0, Number(obj.totalSilverEarned) || 0),
    totalSilverSpent: Math.max(0, Number(obj.totalSilverSpent) || 0),
    goldBalance,
    totalGoldPurchased: Math.max(
      0,
      Number(obj.totalGoldPurchased ?? obj.totalCoinsPurchased) || 0
    ),
    totalGoldSpent: Math.max(0, Number(obj.totalGoldSpent ?? obj.totalCoinsSpent) || 0),
    coinBalance: goldBalance,
    totalCoinsPurchased: Math.max(
      0,
      Number(obj.totalGoldPurchased ?? obj.totalCoinsPurchased) || 0
    ),
    totalCoinsSpent: Math.max(0, Number(obj.totalGoldSpent ?? obj.totalCoinsSpent) || 0),
    watchlist: Array.isArray(obj.watchlist) ? obj.watchlist : [],
    createdAt: obj.createdAt,
  };
}

function signAuthToken(account) {
  const isAdmin = account.role === 'admin';
  return jwt.sign(
    {
      sub: String(account._id),
      role: account.role,
      mobileNumber: account.mobileNumber,
      tv: Number(account.tokenVersion || 0),
    },
    getJwtSecret(),
    { expiresIn: isAdmin ? '12h' : '7d' }
  );
}

async function revokeAccountTokens(account) {
  if (!account?.id || !account?.role) return;
  try {
    if (account.role === 'admin') {
      const { Admin } = getAdminModels();
      await Admin.updateOne({ _id: account.id }, { $inc: { tokenVersion: 1 } });
    } else if (account.role === 'user') {
      const { User } = getUserModels();
      await User.updateOne({ _id: account.id }, { $inc: { tokenVersion: 1 } });
    }
  } catch {
    // ignore revocation errors on logout
  }
}

function isHttpsRequest(req) {
  return Boolean(
    req?.secure ||
      req?.headers?.['x-forwarded-proto'] === 'https' ||
      process.env.VERCEL
  );
}

function setAuthCookie(res, token, req) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookie(res, req) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    path: '/',
  });
}

async function resolveAccountFromReq(req) {
  const cookieToken = req.cookies?.[COOKIE_NAME];
  const authHeader = req.headers?.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = cookieToken || bearerToken;

  if (!token) return null;

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (!decoded?.sub || !decoded?.role) return null;

    if (decoded.role === 'admin') {
      const { Admin } = getAdminModels();
      const admin = await Admin.findById(decoded.sub).select('-passwordHash').lean();
      if (!admin || Number(decoded.tv || 0) !== Number(admin.tokenVersion || 0)) {
        return null;
      }
      return sanitizeAccount(admin);
    }

    if (decoded.role === 'user') {
      const { User } = getUserModels();
      const user = await User.findById(decoded.sub).select('-passwordHash').lean();
      if (!user || Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
        return null;
      }
      return sanitizeAccount(user);
    }

    return null;
  } catch {
    return null;
  }
}

async function optionalAuth(req, res, next) {
  req.account = await resolveAccountFromReq(req);
  next();
}

async function requireAuth(req, res, next) {
  const account = await resolveAccountFromReq(req);
  if (!account) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  req.account = account;
  next();
}

async function requireAdmin(req, res, next) {
  if (!req.account) {
    req.account = await resolveAccountFromReq(req);
  }
  if (!req.account) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.account.role !== 'admin') {
    return res.status(403).json({ error: '403 Forbidden: Access Denied' });
  }
  next();
}

module.exports = {
  COOKIE_NAME,
  sanitizeAccount,
  signAuthToken,
  revokeAccountTokens,
  setAuthCookie,
  clearAuthCookie,
  resolveAccountFromReq,
  optionalAuth,
  requireAuth,
  requireAdmin,
};

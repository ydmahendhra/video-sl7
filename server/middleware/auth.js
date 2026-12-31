const jwt = require('jsonwebtoken');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');

const COOKIE_NAME = 'donghua_token';
const localSecret = require('node:crypto').randomBytes(32).toString('hex');
function getJwtSecret() {
  if (process.env.JWT_SECRET?.trim()) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    throw new Error('JWT_SECRET is required in production');
  }
  return localSecret;
}

const ADMIN_ROLES = [
  'super_admin',
  'admin',
  'sub_admin',
  'content_manager',
  'moderator',
  'support_staff',
];

const ALL_ADMIN_PERMISSIONS = [
  'dashboard',
  'users',
  'artists',
  'donghua',
  'episodes',
  'movies',
  'content_approval',
  'comments',
  'reports',
  'coins',
  'payments',
  'analytics',
  'notifications',
  'settings',
  'staff',
];

function isAdminRole(role) {
  return ADMIN_ROLES.includes(String(role || ''));
}

function hasAdminPermission(account, permission) {
  if (!account || !isAdminRole(account.role)) return false;
  if (account.role === 'super_admin') return true;
  if (account.role === 'admin' && (!Array.isArray(account.permissions) || account.permissions.length === 0)) {
    return true;
  }
  return Array.isArray(account.permissions) && account.permissions.includes(permission);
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
  const silverBalance = Math.round(Math.max(0, Number(obj.silverBalance) || 0) * 100) / 100;
  const sub = obj.adFreeSubscription || {};
  const subExpiresAt = sub.expiresAt ? new Date(sub.expiresAt) : null;
  const hasAdFreeAccess = Boolean(
    sub.status === 'active' && subExpiresAt && subExpiresAt.getTime() > Date.now()
  );
  const adFreeRemainingDays = hasAdFreeAccess
    ? Math.max(1, Math.ceil((subExpiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;

  return {
    id: String(obj._id),
    mobileNumber: obj.mobileNumber,
    email: obj.email || '',
    role: obj.role,
    isAdmin: isAdminRole(obj.role),
    linkedUser: Boolean(obj.linkedUserId),
    permissions: Array.isArray(obj.permissions) ? obj.permissions : [],
    active: obj.active !== false,
    artistProfile: obj.artistProfile || null,
    artistSuspended: Boolean(obj.artistSuspended),
    displayName: obj.displayName || (isAdminRole(obj.role) ? 'Administrator' : 'Donghua Fan'),
    bio: obj.bio || '',
    preferredLanguage: obj.preferredLanguage || 'Tamil',
    avatarColor: obj.avatarColor || 'from-[#1D4ED8] to-[#38BDF8]',
    avatarUrl: obj.avatarUrl || '',
    silverBalance,
    totalSilverEarned: Math.round(Math.max(0, Number(obj.totalSilverEarned) || 0) * 100) / 100,
    totalSilverSpent: Math.round(Math.max(0, Number(obj.totalSilverSpent) || 0) * 100) / 100,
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
    hasAdFreeAccess,
    adFreeSubscription: {
      status: hasAdFreeAccess ? 'active' : sub.status === 'active' ? 'expired' : sub.status || 'none',
      planId: sub.planId || '',
      planName: sub.planName || '',
      activatedAt: sub.activatedAt || null,
      expiresAt: sub.expiresAt || null,
      remainingDays: adFreeRemainingDays,
    },
    watchlist: Array.isArray(obj.watchlist) ? obj.watchlist : [],
    createdAt: obj.createdAt,
  };
}

function signAuthToken(account) {
  const isAdmin = isAdminRole(account.role);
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
    if (isAdminRole(account.role)) {
      const { Admin } = getAdminModels();
      await Admin.updateOne({ _id: account.id }, { $inc: { tokenVersion: 1 } });
    } else if (account.role === 'user' || account.role === 'artist') {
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
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (!decoded?.sub || !decoded?.role) return null;

    if (isAdminRole(decoded.role)) {
      const { Admin } = getAdminModels();
      const admin = await Admin.findById(decoded.sub).select('-passwordHash').lean();
      if (!admin || admin.role !== decoded.role || admin.active === false || Number(decoded.tv || 0) !== Number(admin.tokenVersion || 0)) {
        return null;
      }
      if (admin.linkedUserId) {
        const { User } = getUserModels();
        const source = await User.findById(admin.linkedUserId).select('role blocked artistSuspended').lean();
        if (!source || !['user', 'artist'].includes(source.role) || source.blocked ||
          (source.role === 'artist' && source.artistSuspended)) return null;
      }
      return sanitizeAccount(admin);
    }

    if (decoded.role === 'user' || decoded.role === 'artist') {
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
  if (!isAdminRole(req.account.role)) {
    return res.status(403).json({ error: '403 Forbidden: Access Denied' });
  }
  next();
}

function requirePermission(permission) {
  return async (req, res, next) => {
    if (!req.account) {
      req.account = await resolveAccountFromReq(req);
    }
    if (!req.account) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!isAdminRole(req.account.role)) {
      return res.status(403).json({ error: '403 Forbidden: Access Denied' });
    }
    if (!hasAdminPermission(req.account, permission)) {
      return res.status(403).json({ error: `Permission denied: requires ${permission}` });
    }
    next();
  };
}

async function requireArtist(req, res, next) {
  if (!req.account) {
    req.account = await resolveAccountFromReq(req);
  }
  if (!req.account) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.account.role !== 'artist' && !isAdminRole(req.account.role)) {
    return res.status(403).json({ error: 'Artist account required.' });
  }
  if (req.account.role === 'artist' && req.account.artistSuspended) {
    return res.status(403).json({ error: 'Your Artist account is currently suspended.' });
  }
  next();
}

module.exports = {
  COOKIE_NAME,
  ADMIN_ROLES,
  ALL_ADMIN_PERMISSIONS,
  isAdminRole,
  hasAdminPermission,
  sanitizeAccount,
  signAuthToken,
  revokeAccountTokens,
  setAuthCookie,
  clearAuthCookie,
  resolveAccountFromReq,
  optionalAuth,
  requireAuth,
  requireAdmin,
  requirePermission,
  requireArtist,
};

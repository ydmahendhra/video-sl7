const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const {
  clearAuthCookie,
  isAdminRole,
  requireAuth,
  resolveAccountFromReq,
  revokeAccountTokens,
  sanitizeAccount,
  setAuthCookie,
  signAuthToken,
} = require('../middleware/auth');
const { csrfOriginGuard, logAdminAudit } = require('../middleware/security');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many failed login attempts. Please try again in 15 minutes.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const ACCOUNT_LOCKOUT_MS = 15 * 60 * 1000;

function normalizeMobile(raw) {
  return String(raw || '').replace(/[\s\-()]/g, '').trim();
}

function isValidMobile(mobile) {
  return /^\+?\d{7,15}$/.test(mobile);
}

/**
 * POST /api/auth/login
 * Common login endpoint for both Admin and normal Users.
 */
router.post('/login', csrfOriginGuard, loginLimiter, async (req, res) => {
  try {
    const mobileNumber = normalizeMobile(req.body?.mobileNumber);
    const password = String(req.body?.password || '');

    if (!mobileNumber || !password) {
      return res.status(400).json({ error: 'Mobile number and password are required.' });
    }

    const { Admin } = getAdminModels();
    const { User, LoginAttempt } = getUserModels();

    const now = new Date();
    const attemptDoc = await LoginAttempt.findOne({ mobileNumber }).lean();
    if (attemptDoc?.lockedUntil && new Date(attemptDoc.lockedUntil).getTime() > now.getTime()) {
      const remainingMin = Math.max(
        1,
        Math.ceil((new Date(attemptDoc.lockedUntil).getTime() - now.getTime()) / 60000)
      );
      const isAdminTarget = Boolean(await Admin.exists({ mobileNumber }));
      if (isAdminTarget) {
        await logAdminAudit({
          action: 'admin_login_locked',
          status: 'blocked',
          req,
          targetType: 'admin',
          targetId: mobileNumber,
          details: `Blocked login attempt during ${remainingMin}m lockout`,
        });
      }
      return res.status(429).json({
        error: `Account temporarily locked due to multiple failed attempts. Try again in ${remainingMin} minute(s).`,
      });
    }

    // Check Admin database first, then User/Artist database (mobileNumber, username, or email)
    let account = await Admin.findOne({ mobileNumber });
    const isAdminAccount = Boolean(account);
    if (!account) {
      const rawIdentifier = String(req.body?.mobileNumber || '').trim().toLowerCase();
      account = await User.findOne({
        $or: [
          { mobileNumber },
          ...(rawIdentifier ? [{ username: rawIdentifier }, { email: rawIdentifier }] : []),
        ],
      });
    }

    if (!account) {
      await LoginAttempt.findOneAndUpdate(
        { mobileNumber },
        {
          $inc: { failedCount: 1 },
          $set: { lastFailedAt: now },
        },
        { upsert: true }
      );
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }

    if (isAdminAccount && account.active === false) {
      return res.status(403).json({ error: 'This staff/admin account has been deactivated.' });
    }

    const passwordMatches = await bcrypt.compare(password, account.passwordHash);
    if (!passwordMatches) {
      const updatedAttempt = await LoginAttempt.findOneAndUpdate(
        { mobileNumber },
        {
          $inc: { failedCount: 1 },
          $set: { lastFailedAt: now },
        },
        { upsert: true, new: true }
      );
      if (updatedAttempt.failedCount >= MAX_FAILED_LOGIN_ATTEMPTS) {
        await LoginAttempt.updateOne(
          { _id: updatedAttempt._id },
          { $set: { lockedUntil: new Date(now.getTime() + ACCOUNT_LOCKOUT_MS) } }
        );
      }
      if (isAdminAccount) {
        await logAdminAudit({
          action: 'admin_login_failed',
          status: 'failed',
          req,
          account: sanitizeAccount(account),
          targetType: 'admin',
          targetId: String(account._id),
          details: `Failed Admin password attempt (${updatedAttempt.failedCount}/${MAX_FAILED_LOGIN_ATTEMPTS})`,
        });
      }
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }

    await LoginAttempt.deleteOne({ mobileNumber }).catch(() => {});

    const token = signAuthToken(account);
    setAuthCookie(res, token, req);

    const sanitized = sanitizeAccount(account);
    if (isAdminAccount) {
      await logAdminAudit({
        action: 'admin_login_success',
        status: 'success',
        req,
        account: sanitized,
        targetType: 'admin',
        targetId: sanitized.id,
        details: 'Admin signed in successfully',
      });
    }

    res.json({
      user: sanitized,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

/**
 * POST /api/auth/register
 * Registers a normal User account. Always assigns role: "user".
 */
router.post('/register', authLimiter, async (req, res) => {
  try {
    const mobileNumber = normalizeMobile(req.body?.mobileNumber);
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');
    const displayName = String(req.body?.displayName || '').trim();

    if (!isValidMobile(mobileNumber)) {
      return res.status(400).json({ error: 'Enter a valid mobile number (7-15 digits).' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const { Admin } = getAdminModels();
    const { User } = getUserModels();

    const [existingAdmin, existingUser] = await Promise.all([
      Admin.findOne({ mobileNumber }),
      User.findOne({ mobileNumber }),
    ]);

    if (existingAdmin || existingUser) {
      return res.status(409).json({ error: 'An account with this mobile number already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const createdUser = await User.create({
      mobileNumber,
      passwordHash,
      displayName: displayName || `User ${mobileNumber.slice(-4)}`,
      role: 'user',
      coinBalance: 0,
      totalCoinsPurchased: 0,
      totalCoinsSpent: 0,
    });

    const token = signAuthToken(createdUser);
    setAuthCookie(res, token, req);

    res.status(201).json({
      user: sanitizeAccount(createdUser),
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Unable to create account right now.' });
  }
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', csrfOriginGuard, async (req, res) => {
  try {
    const account = await resolveAccountFromReq(req);
    if (account) {
      await revokeAccountTokens(account);
      if (isAdminRole(account.role)) {
        await logAdminAudit({
          action: 'admin_logout',
          status: 'success',
          req,
          account,
          targetType: 'admin',
          targetId: account.id,
          details: 'Admin logged out and revoked active tokens',
        });
      }
    }
  } catch {
    // ignore errors during logout cleanup
  }
  clearAuthCookie(res, req);
  res.json({ message: 'Logged out successfully.' });
});

/**
 * GET /api/auth/me
 * Returns currently authenticated Admin or User profile from MongoDB.
 */
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.account });
});

module.exports = router;

const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { getAdminModels } = require('../models/adminModels');
const { getUserModels } = require('../models/userModels');
const {
  clearAuthCookie,
  requireAuth,
  sanitizeAccount,
  setAuthCookie,
  signAuthToken,
} = require('../middleware/auth');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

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
router.post('/login', authLimiter, async (req, res) => {
  try {
    const mobileNumber = normalizeMobile(req.body?.mobileNumber);
    const password = String(req.body?.password || '');

    if (!mobileNumber || !password) {
      return res.status(400).json({ error: 'Mobile number and password are required.' });
    }

    const { Admin } = getAdminModels();
    const { User } = getUserModels();

    // Check Admin database first, then User database
    let account = await Admin.findOne({ mobileNumber });
    if (!account) {
      account = await User.findOne({ mobileNumber });
    }

    if (!account) {
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }

    const passwordMatches = await bcrypt.compare(password, account.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }

    const token = signAuthToken(account);
    setAuthCookie(res, token, req);

    res.json({
      user: sanitizeAccount(account),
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
router.post('/logout', (req, res) => {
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

const crypto = require('crypto');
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
const { passwordLoginAccount, googleLoginAccount, isEligibleUser } = require('../utils/staffPromotion');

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

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again in 15 minutes.' },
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

    // Resolve identity before lockout so mobile, username and email share
    // the same failed-attempt counter, including promoted staff.
    const rawIdentifier = String(req.body?.mobileNumber || '').trim().toLowerCase();
    const account = await passwordLoginAccount({ Admin, User, mobileNumber, rawIdentifier });
    const isAdminAccount = Boolean(account && isAdminRole(account.role));
    const loginKey = account?.mobileNumber || mobileNumber;
    const now = new Date();
    const attemptDoc = await LoginAttempt.findOne({ mobileNumber: loginKey }).lean();
    if (attemptDoc?.lockedUntil && new Date(attemptDoc.lockedUntil).getTime() > now.getTime()) {
      const remainingMin = Math.max(
        1,
        Math.ceil((new Date(attemptDoc.lockedUntil).getTime() - now.getTime()) / 60000)
      );
      if (isAdminAccount) {
        await logAdminAudit({
          action: 'admin_login_locked',
          status: 'blocked',
          req,
          targetType: 'admin',
          targetId: String(account._id),
          details: `Blocked login attempt during ${remainingMin}m lockout`,
        });
      }
      return res.status(429).json({
        error: `Account temporarily locked due to multiple failed attempts. Try again in ${remainingMin} minute(s).`,
      });
    }

    if (!account) {
      await LoginAttempt.findOneAndUpdate(
        { mobileNumber: loginKey },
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

    if (isAdminAccount && account.linkedUserId) {
      const linked = await User.findById(account.linkedUserId).select('role blocked artistSuspended').lean();
      if (!isEligibleUser(linked)) return res.status(403).json({ error: 'This linked account is unavailable.' });
    }
    if (!isAdminAccount && account.blocked) return res.status(403).json({ error: 'This account has been suspended.' });

    const passwordMatches = await bcrypt.compare(password, account.passwordHash);
    if (!passwordMatches) {
      const updatedAttempt = await LoginAttempt.findOneAndUpdate(
        { mobileNumber: loginKey },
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

    await LoginAttempt.deleteOne({ mobileNumber: loginKey }).catch(() => {});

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
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (!isValidMobile(mobileNumber)) {
      return res.status(400).json({ error: 'Enter a valid mobile number (7-15 digits).' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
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
      email,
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

function hashResetSecret(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

async function sendPasswordResetEmail({ to, otp, resetUrl }) {
  const resendKey = process.env.RESEND_API_KEY || '';
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'Donghua Tamil <onboarding@resend.dev>';
  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject: 'Donghua Tamil — Password Reset OTP',
        html: `<div style="font-family:sans-serif;background:#030407;color:#fff;padding:24px;border-radius:12px;">
          <h2 style="color:#D4FF24;margin:0 0 12px;">Donghua Tamil Password Reset</h2>
          <p>Use this 6-digit OTP to reset your password (expires in 10 minutes):</p>
          <p style="font-size:28px;font-weight:800;letter-spacing:6px;color:#D4FF24;margin:16px 0;">${otp}</p>
          <p>Or open this link directly: <a href="${resetUrl}" style="color:#6DA2FF;">Reset Password</a></p>
          <p style="color:#8496B8;font-size:12px;margin-top:20px;">If you did not request this, you can safely ignore this email.</p>
        </div>`,
      }),
    });
    return res.ok;
  }
  const webhookUrl = process.env.SMTP_WEBHOOK_URL || '';
  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, otp, resetUrl, type: 'password_reset' }),
    });
    return res.ok;
  }
  return false;
}

/**
 * POST /api/auth/forgot-password
 * Generates a time-limited 6-digit OTP & reset token for a registered email.
 */
router.post('/forgot-password', csrfOriginGuard, forgotPasswordLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid registered email address.' });
    }

    const { User } = getUserModels();
    const user = await User.findOne({ email });

    if (!user) {
      return res.json({
        ok: true,
        message: 'If this email is registered, a verification OTP has been sent.',
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetOtpHash: hashResetSecret(otp),
          resetOtpExpiresAt: expiresAt,
          resetOtpAttempts: 0,
          resetTokenHash: hashResetSecret(rawToken),
          resetTokenExpiresAt: expiresAt,
        },
      }
    );

    const origin = (process.env.CLIENT_ORIGIN || '').split(',')[0].trim() || 'https://www.donghuatamil.site';
    const resetUrl = `${origin.replace(/\/+$/, '')}/reset-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(rawToken)}`;

    let emailSent = false;
    try {
      emailSent = await sendPasswordResetEmail({ to: email, otp, resetUrl });
    } catch (mailErr) {
      console.error('Password reset email error:', mailErr);
    }

    if (!emailSent && process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        error: 'Email delivery service is not configured yet (set RESEND_API_KEY in server environment variables).',
      });
    }

    res.json({
      ok: true,
      message: emailSent
        ? 'A 6-digit verification OTP has been sent to your registered email.'
        : 'Verification OTP generated (local dev mode).',
      ...(process.env.NODE_ENV !== 'production' && !process.env.VERCEL ? { devOtp: otp } : {}),
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process password reset request right now.' });
  }
});

/**
 * POST /api/auth/verify-reset-otp
 * Verifies the 6-digit OTP and returns a short-lived reset token.
 */
router.post('/verify-reset-otp', csrfOriginGuard, forgotPasswordLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    if (!email || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Please enter a valid email and 6-digit OTP.' });
    }

    const { User } = getUserModels();
    const user = await User.findOne({ email });
    if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
      return res.status(400).json({ error: 'Invalid or expired OTP. Please request a new one.' });
    }

    if (new Date(user.resetOtpExpiresAt).getTime() < Date.now()) {
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }

    if ((user.resetOtpAttempts || 0) >= 5) {
      await User.updateOne(
        { _id: user._id },
        { $set: { resetOtpHash: '', resetOtpExpiresAt: null } }
      );
      return res.status(429).json({ error: 'Too many invalid OTP attempts. Please request a new OTP.' });
    }

    if (hashResetSecret(otp) !== user.resetOtpHash) {
      await User.updateOne({ _id: user._id }, { $inc: { resetOtpAttempts: 1 } });
      return res.status(400).json({ error: 'Incorrect OTP. Please check and try again.' });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetOtpHash: '',
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
          resetTokenHash: hashResetSecret(resetToken),
          resetTokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      }
    );

    res.json({ ok: true, resetToken });
  } catch (err) {
    console.error('Verify reset OTP error:', err);
    res.status(500).json({ error: 'Unable to verify OTP right now.' });
  }
});

/**
 * POST /api/auth/reset-password
 * Updates password in MongoDB using a verified resetToken without altering user data.
 */
router.post('/reset-password', csrfOriginGuard, forgotPasswordLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const resetToken = String(req.body?.resetToken || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!email || !resetToken) {
      return res.status(400).json({ error: 'Invalid or missing password reset token.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const { User } = getUserModels();
    const user = await User.findOne({ email });
    if (!user || !user.resetTokenHash || !user.resetTokenExpiresAt) {
      return res.status(400).json({ error: 'Invalid or expired reset session. Please start again.' });
    }
    if (new Date(user.resetTokenExpiresAt).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Reset link/session expired. Please request a new one.' });
    }
    if (hashResetSecret(resetToken) !== user.resetTokenHash) {
      return res.status(400).json({ error: 'Invalid password reset token.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash,
          resetOtpHash: '',
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
          resetTokenHash: '',
          resetTokenExpiresAt: null,
        },
        $inc: { tokenVersion: 1 },
      }
    );

    res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password right now.' });
  }
});

// Only expose a public web client ID. Never use the Drive or OAuth secrets.
function googleWebClientId() {
  const id = process.env.GOOGLE_CLIENT_ID?.trim() || process.env.VITE_GOOGLE_CLIENT_ID?.trim() || '';
  return /^[0-9]+(?:-[a-z0-9]+)?\.apps\.googleusercontent\.com$/i.test(id) ? id : '';
}

router.get('/google/config', (_req, res) => {
  res.json({ clientId: googleWebClientId() });
});

async function verifyGoogleIdToken(idToken) {
  const clientId = googleWebClientId();
  if (!clientId) {
    return { ok: false, status: 503, error: 'Google sign-in is unavailable. Please use your mobile number.' };
  }
  const token = String(idToken || '').trim();
  if (!token) {
    return { ok: false, status: 400, error: 'Google ID token is required.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: 401, error: 'Invalid or expired Google credential.' };
    }
    const payload = await res.json();
    if (payload.aud !== clientId) {
      return { ok: false, status: 401, error: 'Google token audience mismatch.' };
    }
    if (payload.email_verified !== 'true' && payload.email_verified !== true) {
      return { ok: false, status: 401, error: 'Google email is not verified.' };
    }
    if (!payload.sub) {
      return { ok: false, status: 401, error: 'Missing Google subject identifier.' };
    }
    return {
      ok: true,
      sub: String(payload.sub),
      email: String(payload.email || '').trim().toLowerCase(),
      name: String(payload.name || '').trim(),
      picture: String(payload.picture || '').trim(),
    };
  } catch {
    return { ok: false, status: 502, error: 'Unable to verify Google credential right now.' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POST /api/auth/google
 * Verifies Google ID token, matches by googleSub, or creates a new User account.
 * Never auto-merges accounts solely by email.
 */
router.post('/google', csrfOriginGuard, authLimiter, async (req, res) => {
  try {
    const verified = await verifyGoogleIdToken(req.body?.idToken);
    if (!verified.ok) {
      return res.status(verified.status).json({ error: verified.error });
    }

    const { User } = getUserModels();
    let user = await User.findOne({ googleSub: verified.sub });
    const existingGoogleUser = Boolean(user);

    if (!user) {
      // Do NOT auto-merge existing mobile/password accounts based solely on email
      if (verified.email) {
        const emailOwner = await User.findOne({ email: verified.email }).select('_id').lean();
        if (emailOwner) {
          return res.status(409).json({
            error:
              'An account with this email already exists. Please sign in with your mobile number & password first, then link your Google account.',
          });
        }
      }

      const unguessableHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      const placeholderMobile = `g_${verified.sub.slice(-12)}`;
      user = await User.create({
        mobileNumber: placeholderMobile,
        email: verified.email,
        googleSub: verified.sub,
        authProviders: ['google'],
        passwordHash: unguessableHash,
        displayName: verified.name || 'Donghua Fan',
        avatarUrl: verified.picture || '',
        role: 'user',
        coinBalance: 0,
        goldBalance: 0,
        silverBalance: 0,
      });
    }

    if (user.blocked) {
      return res.status(403).json({ error: 'This account has been suspended.' });
    }

    const { Admin } = getAdminModels();
    const account = existingGoogleUser ? await googleLoginAccount(Admin, user, verified.sub) : user;
    const token = signAuthToken(account);
    setAuthCookie(res, token, req);
    const sanitized = sanitizeAccount(account);
    if (isAdminRole(account.role)) {
      await logAdminAudit({
        action: 'admin_login_success', status: 'success', req, account: sanitized,
        targetType: 'admin', targetId: sanitized.id, details: 'Linked staff signed in with verified Google account',
      });
    }
    res.json({ user: sanitized });
  } catch (err) {
    console.error('Google auth error:', err);
    res.status(500).json({ error: 'Unable to complete Google sign-in right now.' });
  }
});

/**
 * POST /api/auth/google/link
 * Allows an authenticated user to link their Google account (verified by sub).
 */
router.post('/google/link', csrfOriginGuard, requireAuth, async (req, res) => {
  try {
    if (isAdminRole(req.account.role)) {
      return res.status(403).json({ error: 'Admin accounts cannot be linked to Google Sign-In.' });
    }
    const verified = await verifyGoogleIdToken(req.body?.idToken);
    if (!verified.ok) {
      return res.status(verified.status).json({ error: verified.error });
    }

    const { User } = getUserModels();
    const existingOwner = await User.findOne({ googleSub: verified.sub }).select('_id').lean();
    if (existingOwner && String(existingOwner._id) !== String(req.account.id)) {
      return res.status(409).json({ error: 'This Google account is already linked to another user.' });
    }

    const updated = await User.findByIdAndUpdate(
      req.account.id,
      {
        $set: {
          googleSub: verified.sub,
          ...(verified.email ? { email: verified.email } : {}),
        },
        $addToSet: { authProviders: 'google' },
      },
      { new: true }
    );
    res.json({ user: sanitizeAccount(updated), linked: true });
  } catch (err) {
    console.error('Google link error:', err);
    res.status(500).json({ error: 'Unable to link Google account right now.' });
  }
});

module.exports = router;

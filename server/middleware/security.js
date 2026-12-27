const { getAdminModels } = require('../models/adminModels');

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function stripDollarKeys(value) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      value[i] = stripDollarKeys(value[i]);
    }
    return value;
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    for (const key of Object.keys(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key) || key.startsWith('$') || key.includes('\0')) {
        delete value[key];
      } else {
        value[key] = stripDollarKeys(value[key]);
      }
    }
  }
  return value;
}

function sanitizeNoSqlInput(req, res, next) {
  if (req.body && typeof req.body === 'object') stripDollarKeys(req.body);
  if (req.query && typeof req.query === 'object') stripDollarKeys(req.query);
  if (req.params && typeof req.params === 'object') stripDollarKeys(req.params);
  next();
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function csrfOriginGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const host = req.get('host');
  const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isAllowedUrl = (rawUrl) => {
    if (!rawUrl) return true;
    try {
      const parsed = new URL(rawUrl);
      if (host && parsed.host === host) return true;
      if (allowedOrigins.some((allowed) => parsed.origin === allowed || parsed.host === allowed)) {
        return true;
      }
      if (
        process.env.NODE_ENV !== 'production' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  if (origin && !isAllowedUrl(origin)) {
    return res.status(403).json({ error: 'Cross-origin request blocked by security policy.' });
  }
  if (!origin && referer && !isAllowedUrl(referer)) {
    return res.status(403).json({ error: 'Cross-origin referer blocked by security policy.' });
  }

  next();
}

function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return String(req?.ip || req?.socket?.remoteAddress || '').slice(0, 64);
}

async function logAdminAudit({
  action,
  status = 'success',
  req = null,
  account = null,
  targetType = '',
  targetId = '',
  details = '',
}) {
  try {
    const { AdminAuditLog } = getAdminModels();
    await AdminAuditLog.create({
      action: String(action || 'unknown').slice(0, 80),
      status,
      actorId: account?.id ? String(account.id) : '',
      actorMobile: account?.mobileNumber ? String(account.mobileNumber) : '',
      actorName: account?.displayName ? String(account.displayName) : '',
      targetType: String(targetType || '').slice(0, 60),
      targetId: String(targetId || '').slice(0, 100),
      details: String(details || '').slice(0, 1000),
      ip: req ? getClientIp(req) : '',
      userAgent: req ? String(req.headers?.['user-agent'] || '').slice(0, 250) : '',
    });
  } catch (err) {
    console.error('Admin audit log error:', err.message);
  }
}

module.exports = {
  securityHeaders,
  sanitizeNoSqlInput,
  escapeRegex,
  csrfOriginGuard,
  getClientIp,
  logAdminAudit,
};

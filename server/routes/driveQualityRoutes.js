const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { Readable } = require('stream');
const { getAdminModels } = require('../models/adminModels');
const { resolveAccountFromReq } = require('../middleware/auth');
const { csrfOriginGuard } = require('../middleware/security');
const { checkAccess } = require('../utils/episodeAccess');
const { getDriveAccessToken, extractDriveFileIdFromUrl } = require('../utils/googleDrive');

const router = express.Router();
const VERCEL_MAX_CHUNK_BYTES = 4 * 1024 * 1024;
const AUTH_CACHE_TTL_MS = 60 * 1000;
const VIEWER_CACHE_TTL_MS = 30 * 1000;
const MAX_CACHE_ENTRIES = 200;
let handlersPromise = null;

const authCache = new Map();
const viewerCache = new Map();

function getCachedEntry(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedEntry(cache, key, value, ttlMs) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getTicketSecret() {
  return (
    process.env.STREAM_TICKET_SECRET ||
    process.env.JWT_SECRET ||
    'donghua-tamil-dev-secret-change-in-production'
  );
}

function uaFingerprint(userAgent) {
  return crypto.createHash('sha256').update(String(userAgent || '').trim()).digest('hex').slice(0, 16);
}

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

function signTicket(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTicketSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyTicket(token) {
  if (!token || !String(token).includes('.') || String(token).length > 2048) return null;
  const [body, sig] = String(token).split('.', 2);
  const expected = crypto.createHmac('sha256', getTicketSecret()).update(body).digest('base64url');
  const a = Buffer.from(expected);
  const b = Buffer.from(sig || '');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data || typeof data !== 'object') return null;
    if (typeof data.expiresAt === 'number' && data.expiresAt <= Date.now() / 1000) return null;
    return data;
  } catch {
    return null;
  }
}

async function resolveViewerFromWebReq(req) {
  const cookieHeader = req?.headers?.get ? req.headers.get('cookie') : '';
  const authHeader = req?.headers?.get ? req.headers.get('authorization') : '';
  return resolveAccountFromReq({
    cookies: parseCookiesHeader(cookieHeader),
    headers: { authorization: authHeader || '' },
  });
}

async function authorizeEpisode(req, episodeId, options = {}) {
  if (!mongoose.Types.ObjectId.isValid(String(episodeId || ''))) return null;
  const account = await resolveViewerFromWebReq(req);
  const viewerKey = account?.id ? String(account.id) : 'anon';
  const cacheKey = `${episodeId}:${viewerKey}`;
  if (options.useCache) {
    const cached = getCachedEntry(authCache, cacheKey);
    if (cached !== null) return cached;
  }

  const { Donghua, Episode } = getAdminModels();
  const episode = await Episode.findById(episodeId).lean();
  if (!episode || ['pending', 'rejected'].includes(episode.approvalStatus)) return null;
  const donghua = await Donghua.findById(episode.donghuaId).lean();
  if (!donghua || ['pending', 'rejected'].includes(donghua.approvalStatus)) return null;

  const provider = String(episode.videoProvider || '').toLowerCase();
  if (provider === 'youtube' || provider === 'rumble') return null;

  let driveSources =
    episode.driveSources && typeof episode.driveSources === 'object' ? { ...episode.driveSources } : null;
  if (!driveSources || Object.keys(driveSources).length === 0) {
    const fallbackId =
      extractDriveFileIdFromUrl(episode.videoUrl || episode.sources?.[0]?.url || episode.embedUrl) ||
      (provider === 'direct' && /^[\w-]{10,200}$/.test(String(episode.videoId || ''))
        ? String(episode.videoId)
        : '');
    if (!fallbackId) return null;
    driveSources = { Original: fallbackId };
  }

  const access = await checkAccess(episode, 'episode', account);
  if (!access?.allowed) return null;

  const result = {
    id: String(episode._id),
    driveSources,
  };
  setCachedEntry(authCache, cacheKey, result, AUTH_CACHE_TTL_MS);
  return result;
}

async function issueTicket(req, { episodeId, quality, expiresAt }) {
  const account = await resolveViewerFromWebReq(req);
  const uaf = uaFingerprint(req?.headers?.get ? req.headers.get('user-agent') : '');
  return signTicket({
    episodeId: String(episodeId),
    quality: String(quality),
    uid: account?.id ? String(account.id) : 'anon',
    uaf,
    expiresAt,
  });
}

async function verifyTicketForReq(req, token) {
  const data = verifyTicket(token);
  if (!data) return null;
  const uaf = uaFingerprint(req?.headers?.get ? req.headers.get('user-agent') : '');
  if (data.uaf && data.uaf !== uaf) return null;
  if (data.uid && data.uid !== 'anon') {
    const cachedAccount = getCachedEntry(viewerCache, String(data.uid));
    if (cachedAccount) return data;
    const account = await resolveViewerFromWebReq(req);
    if (!account || String(account.id) !== String(data.uid)) return null;
    setCachedEntry(viewerCache, String(data.uid), true, VIEWER_CACHE_TTL_MS);
  }
  return data;
}

async function getHandlers() {
  if (!handlersPromise) {
    handlersPromise = import('../utils/driveRoutes.mjs').then(({ driveQualityRoutes }) =>
      driveQualityRoutes({
        authorize: (req, episodeId, meta) =>
          authorizeEpisode(req, episodeId, { useCache: meta?.purpose === 'stream' }),
        issue: issueTicket,
        verify: verifyTicketForReq,
        accessToken: () => getDriveAccessToken(),
      })
    );
  }
  return handlersPromise;
}

function normalizeRangeForVercel(rawRange) {
  if (!process.env.VERCEL) return rawRange || '';
  if (!rawRange || !String(rawRange).startsWith('bytes=')) {
    return `bytes=0-${VERCEL_MAX_CHUNK_BYTES - 1}`;
  }
  const [startStr, endStr] = String(rawRange).replace('bytes=', '').split(',')[0].split('-');
  const start = Number.parseInt(startStr, 10);
  if (!Number.isFinite(start) || start < 0) {
    return `bytes=0-${VERCEL_MAX_CHUNK_BYTES - 1}`;
  }
  const requestedEnd = Number.parseInt(endStr, 10);
  const maxEnd = start + VERCEL_MAX_CHUNK_BYTES - 1;
  const finalEnd =
    Number.isFinite(requestedEnd) && requestedEnd >= start ? Math.min(requestedEnd, maxEnd) : maxEnd;
  return `bytes=${start}-${finalEnd}`;
}

function toWebRequest(req, signal, overrideRange) {
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost';
  const url = `${protocol}://${host}${req.originalUrl}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (v === undefined) continue;
    if (Array.isArray(v)) headers.set(k, v.join(', '));
    else headers.set(k, String(v));
  }
  if (overrideRange) {
    headers.set('range', overrideRange);
  }
  return new Request(url, { method: req.method, headers, signal });
}

async function sendWebResponse(res, webRes) {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  if (!webRes.body) return res.end();
  const nodeStream = Readable.fromWeb(webRes.body);
  nodeStream.on('error', () => {
    if (!res.headersSent) res.status(502).end();
    else res.end();
  });
  nodeStream.pipe(res);
}

router.post('/videos/:id/ticket', csrfOriginGuard, async (req, res) => {
  try {
    const handlers = await getHandlers();
    const webReq = toWebRequest(req);
    const quality = req.body?.quality ? String(req.body.quality).trim() : '';
    const webRes = await handlers.ticket(webReq, req.params.id, quality);
    await sendWebResponse(res, webRes);
  } catch {
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'Ticket failed' });
  }
});

router.get('/stream/:token', async (req, res) => {
  const controller = new AbortController();
  const abortOnClose = () => controller.abort();
  res.on('close', abortOnClose);
  try {
    const handlers = await getHandlers();
    const rangeOverride = process.env.VERCEL ? normalizeRangeForVercel(req.headers?.range) : '';
    const webReq = toWebRequest(req, controller.signal, rangeOverride);
    const webRes = await handlers.stream(webReq, req.params.token);
    await sendWebResponse(res, webRes);
  } catch {
    if (!res.headersSent) res.status(502).end();
  } finally {
    res.off('close', abortOnClose);
  }
});

module.exports = router;

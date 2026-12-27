const express = require('express');
const { Readable } = require('stream');
const { resolveEpisode } = require('../utils/episodeAccess');
const { getDriveAccessToken } = require('../utils/googleDrive');

const router = express.Router();

const VERCEL_MAX_CHUNK_BYTES = 4 * 1024 * 1024;
let serveDrivePromise = null;

function normalizeRangeForVercel(rawRange) {
  if (!process.env.VERCEL) return rawRange || '';
  // MP4 metadata can live at the end. A suffix request must read the tail.
  const suffix = /^bytes=-(\d+)$/.exec(rawRange || '');
  if (suffix) return 'bytes=-' + Math.min(Number(suffix[1]), VERCEL_MAX_CHUNK_BYTES);
  // Let the browser inspect the MP4 header without waiting on a 4 MiB response.
  if (rawRange === 'bytes=0-') return 'bytes=0-262143';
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

async function getServeDrive() {
  if (!serveDrivePromise) {
    serveDrivePromise = import('../utils/drive.mjs').then(({ driveHandler }) =>
      driveHandler(resolveEpisode, () => getDriveAccessToken())
    );
  }
  return serveDrivePromise;
}

/**
 * GET /api/episodes/:episodeId/drive
 * Authenticated, same-origin Google Drive MP4 range-streaming endpoint.
 */
router.get('/:episodeId/drive', async (req, res) => {
  const controller = new AbortController();
  const abortOnClose = () => controller.abort();
  res.once('close', abortOnClose);

  try {
    const serveDrive = await getServeDrive();
    const protocol = req.protocol || 'http';
    const host = req.get('host') || 'localhost';
    const url = `${protocol}://${host}${req.originalUrl}`;

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers || {})) {
      if (v === undefined) continue;
      if (Array.isArray(v)) headers.set(k, v.join(', '));
      else headers.set(k, String(v));
    }
    if (process.env.VERCEL) {
      headers.set('range', normalizeRangeForVercel(req.headers?.range));
    }

    const webRequest = new Request(url, {
      method: req.method,
      headers,
      signal: controller.signal,
    });

    const webResponse = await serveDrive(webRequest, req.params.episodeId);
    res.status(webResponse.status);
    webResponse.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });

    if (!webResponse.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(webResponse.body);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).end();
    }
  }
});

module.exports = router;
module.exports.normalizeRangeForVercel = normalizeRangeForVercel;

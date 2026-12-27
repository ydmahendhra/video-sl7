const express = require('express');
const { Readable } = require('stream');
const {
  isGoogleDriveConfigured,
  fetchDriveMediaStream,
} = require('../utils/googleDrive');

const router = express.Router();

const VERCEL_MAX_CHUNK_BYTES = 4 * 1024 * 1024; // Stay under Vercel's 4.5MB serverless response limit

function isValidDriveId(fileId) {
  return /^[a-zA-Z0-9_-]{8,128}$/.test(String(fileId || ''));
}

function normalizeRangeForEnvironment(rawRange) {
  if (!process.env.VERCEL) {
    return rawRange || '';
  }

  if (!rawRange || !rawRange.startsWith('bytes=')) {
    return `bytes=0-${VERCEL_MAX_CHUNK_BYTES - 1}`;
  }

  const [startStr, endStr] = rawRange.replace('bytes=', '').split(',')[0].split('-');
  const start = Number.parseInt(startStr, 10);
  if (!Number.isFinite(start) || start < 0) {
    return `bytes=0-${VERCEL_MAX_CHUNK_BYTES - 1}`;
  }

  const requestedEnd = Number.parseInt(endStr, 10);
  const maxEnd = start + VERCEL_MAX_CHUNK_BYTES - 1;
  const finalEnd = Number.isFinite(requestedEnd) && requestedEnd >= start
    ? Math.min(requestedEnd, maxEnd)
    : maxEnd;

  return `bytes=${start}-${finalEnd}`;
}

/**
 * GET /api/media/file/:fileId
 * Streams images (posters, covers, thumbnails, profile images, logos) from Google Drive.
 */
router.get('/file/:fileId', async (req, res) => {
  const { fileId } = req.params;
  if (!isValidDriveId(fileId)) {
    return res.status(400).json({ error: 'Invalid file ID' });
  }
  if (!isGoogleDriveConfigured()) {
    return res.status(503).json({ error: 'Google Drive storage is not configured' });
  }

  try {
    const driveRes = await fetchDriveMediaStream(fileId);
    if (!driveRes.ok) {
      return res.status(driveRes.status === 404 ? 404 : 502).json({
        error: 'Unable to retrieve file from Google Drive',
      });
    }

    const contentType = driveRes.headers.get('content-type') || 'application/octet-stream';
    const contentLength = driveRes.headers.get('content-length');

    res.status(200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    if (!driveRes.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(driveRes.body);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch (err) {
    console.error('Google Drive image proxy error:', err);
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to load file from Google Drive' });
    }
  }
});

/**
 * GET /api/media/stream/:fileId
 * Streams Donghua videos & movies from Google Drive with full HTTP Range (seeking) support.
 */
router.get('/stream/:fileId', async (req, res) => {
  const { fileId } = req.params;
  if (!isValidDriveId(fileId)) {
    return res.status(400).json({ error: 'Invalid video file ID' });
  }
  if (!isGoogleDriveConfigured()) {
    return res.status(503).json({ error: 'Google Drive storage is not configured' });
  }

  try {
    const rangeHeader = normalizeRangeForEnvironment(req.headers.range);
    const resourceKey = String(req.query?.resourcekey || '').trim();
    const driveRes = await fetchDriveMediaStream(fileId, rangeHeader, resourceKey);

    if (!driveRes.ok && driveRes.status !== 206) {
      const status =
        driveRes.status === 404 ? 404 : driveRes.status === 403 || driveRes.status === 401 ? 403 : 502;
      return res.status(status).json({
        error:
          status === 403
            ? 'Google Drive file access restricted or playback quota exceeded.'
            : 'Unable to stream video from Google Drive',
      });
    }

    const rawContentType = driveRes.headers.get('content-type') || 'video/mp4';
    const contentType = rawContentType.includes('matroska')
      ? 'video/webm'
      : rawContentType.startsWith('video/')
        ? rawContentType
        : 'video/mp4';
    const contentLength = driveRes.headers.get('content-length');
    const contentRange = driveRes.headers.get('content-range');

    res.status(driveRes.status === 206 ? 206 : 200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    if (!driveRes.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(driveRes.body);
    req.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch (err) {
    console.error('Google Drive video stream error:', err);
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to stream video from Google Drive' });
    }
  }
});

module.exports = router;

const express = require('express');
const { Readable } = require('stream');
const { resolveEpisode } = require('../utils/episodeAccess');
const { getDriveAccessToken } = require('../utils/googleDrive');

const router = express.Router();

let serveDrivePromise = null;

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
  res.on('close', abortOnClose);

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
  } finally {
    res.off('close', abortOnClose);
  }
});

module.exports = router;

// Database availability is separate from user authentication and writes.
// Only a previously fetched, still-fresh anonymous catalog can be returned
// during an outage. Auth, payments, and playback permissions fail closed.
function databaseAvailability(initBackend, getFreshHomePayload, logger = console) {
  let lastLogged = 0;
  return async (req, res, next) => {
    try {
      await initBackend();
      return next();
    } catch (err) {
      // A coalesced recovery may fail many waiting requests; one diagnostic
      // per five seconds per instance is enough without exposing credentials.
      if (Date.now() - lastLogged >= 5000) {
        lastLogged = Date.now();
        logger.error('Database initialization unavailable', {
          name: err?.name || 'Error',
          code: typeof err?.code === 'number' ? err.code : undefined,
        });
      }
      res.set('Cache-Control', 'no-store');
      if (req.method === 'GET' && req.path === '/home') {
        const cached = getFreshHomePayload();
        if (cached !== undefined) {
          res.set('X-Catalog-Source', 'cached');
          return res.json(cached);
        }
      }
      res.set('Retry-After', '2');
      return res.status(503).json({
        code: 'DATABASE_TEMPORARILY_UNAVAILABLE',
        error: 'Service is temporarily unavailable. Please try again in a moment.',
        retryAfterSec: 2,
      });
    }
  };
}

module.exports = { databaseAvailability };

/**
 * Request Priority & Backpressure Middleware
 * Priority 1 (Critical): Payments, webhooks, wallet, coin unlocks, ad reward claims, auth
 * Priority 2 (Standard): Catalog, watch playback, user history/profile, comments
 * Priority 3 (Background): Analytics pings (/watch/track), non-critical logs
 */
const MAX_TOTAL_INFLIGHT = 220;
const P2_SOFT_LIMIT = 150;
const P3_SOFT_LIMIT = 90;

let inflightTotal = 0;

function classifyRequestPriority(req) {
  const path = String(req.originalUrl || req.url || '').toLowerCase();
  if (
    path.startsWith('/api/create-order') ||
    path.startsWith('/api/verify-payment') ||
    path.startsWith('/api/order-status/') ||
    path.startsWith('/api/coins/orders') ||
    path.startsWith('/api/coins/razorpay') ||
    path.startsWith('/api/coins/unlock') ||
    path.startsWith('/api/coins/ads/claim') ||
    path.startsWith('/api/auth')
  ) {
    return 1;
  }
  if (path.startsWith('/api/watch/track') || path.startsWith('/api/admin/logs')) {
    return 3;
  }
  return 2;
}

function priorityTrafficMiddleware(req, res, next) {
  if (req.path === '/health' || req.originalUrl === '/api/health') {
    return next();
  }

  const priority = classifyRequestPriority(req);
  req.requestPriority = priority;

  if (priority === 3 && inflightTotal >= P3_SOFT_LIMIT) {
    return res.status(202).json({ accepted: true, deferred: true });
  }
  if (priority === 2 && inflightTotal >= P2_SOFT_LIMIT) {
    res.set('Retry-After', '3');
    return res.status(503).json({
      error: 'Server is experiencing high traffic. Please retry in a few seconds.',
      retryAfterSec: 3,
    });
  }
  if (priority === 1 && inflightTotal >= MAX_TOTAL_INFLIGHT) {
    res.set('Retry-After', '2');
    return res.status(503).json({
      error: 'High demand right now. Please retry in 2 seconds.',
      retryAfterSec: 2,
    });
  }

  inflightTotal += 1;
  let decremented = false;
  const cleanup = () => {
    if (!decremented) {
      decremented = true;
      inflightTotal = Math.max(0, inflightTotal - 1);
    }
  };
  res.on('finish', cleanup);
  res.on('close', cleanup);
  next();
}

function getTrafficStats() {
  return {
    inflightTotal,
    p3SoftLimit: P3_SOFT_LIMIT,
    p2SoftLimit: P2_SOFT_LIMIT,
    maxInflight: MAX_TOTAL_INFLIGHT,
  };
}

module.exports = {
  priorityTrafficMiddleware,
  classifyRequestPriority,
  getTrafficStats,
};

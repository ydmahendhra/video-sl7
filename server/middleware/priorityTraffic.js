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

function requestPath(req) {
  return String(req.originalUrl || req.url || '').split('?')[0].toLowerCase();
}
function classifyRequestPriority(req) {
  const path = requestPath(req);
  if (
    path === '/api/create-order' || path === '/api/verify-payment' ||
    path.startsWith('/api/order-status/') ||
    path.startsWith('/api/coins/orders') ||
    path.startsWith('/api/coins/razorpay') ||
    path.startsWith('/api/coins/live-gold-test') ||
    path.startsWith('/api/coins/unlock') ||
    path === '/api/coins/wallet' ||
    /^\/api\/coins\/ads\/(?:start|claim|verify-return|postback|status|active)(?:\/|$)/.test(path) ||
    (path.startsWith('/api/auth/') && path !== '/api/auth/me') ||
    (req.method === 'POST' && path === '/api/admin/staff/promotion/grant')
  ) return 1;
  if (path === '/api/watch/track' || path.startsWith('/api/admin/logs') ||
      path === '/api/admin/performance' || path.startsWith('/api/media/stream/') ||
      /^\/api\/episodes\/[^/]+\/drive$/.test(path)) return 3;
  // Rumble/YouTube authorization and catalog browsing share normal capacity;
  // long-lived Drive range transfers cannot consume the reserved payment slots.
  return 2;
}

function priorityTrafficMiddleware(req, res, next) {
  if (req.path === '/health' || req.originalUrl === '/api/health') {
    return next();
  }

  const priority = classifyRequestPriority(req);
  req.requestPriority = priority;

  if (priority === 3 && inflightTotal >= P3_SOFT_LIMIT) {
    if (requestPath(req) === '/api/watch/track') {
      return res.status(202).json({ accepted: true, deferred: true });
    }
    res.set('Retry-After', '3');
    return res.status(503).json({ error: 'Background request delayed by high traffic. Please retry.', retryAfterSec: 3 });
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

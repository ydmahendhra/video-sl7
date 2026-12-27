const { hasAdminPermission } = require('../auth');

// Each section requires at least one matching permission. Unknown sections stay closed.
const sections = new Map(Object.entries({
  dashboard: ['dashboard'], stats: ['dashboard'], 'dashboard-analytics': ['dashboard'],
  performance: ['analytics', 'settings'], 'content-analytics': ['analytics'],
  'top-views': ['analytics'], 'content-approval': ['content_approval'],
  donghua: ['donghua'], episodes: ['episodes'], movies: ['movies'], 'movie-parts': ['movies'],
  lookup: ['donghua', 'movies'], media: ['settings', 'donghua', 'movies', 'episodes', 'artists'],
  users: ['users'], staff: ['staff'], artists: ['artists'], 'audit-logs': ['settings'],
  coins: ['coins'], payments: ['payments'], plans: ['payments'],
  'reward-providers': ['payments'], 'payment-config': ['payments'],
}));

module.exports = function adminAccess(req, res, next) {
  const account = req.account;
  const full = account?.role === 'super_admin' ||
    (account?.role === 'admin' && !account.permissions?.length);
  const path = req.path.toLowerCase();
  const section = path.split('/')[1];
  const read = ['GET','HEAD'].includes(req.method);
  const deny = () => res.status(403).json({ error: 'Admin permission required.' });
  if (section === 'system' || (section === 'staff' && !read)) {
    if (!full || (req.body?.role === 'super_admin' && account.role !== 'super_admin')) return deny();
    return next();
  }
  let required = sections.get(section);
  if (section === 'donghua' && read) required = ['donghua','episodes'];
  if (section === 'media' && (req.method === 'DELETE' || req.body?.kind === 'logo')) required = ['settings'];
  if (/^\/users\/[^/]+\/coins\/?$/.test(path)) required = ['coins'];
  if (!required?.some(key => hasAdminPermission(account, key))) return deny();
  return next();
};

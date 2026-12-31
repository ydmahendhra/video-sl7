const RETURN_KEY = 'dt_reward_return_v1';
const SHARED_KEY = 'dt_reward_open_sessions_v2';

function readShared(target, now = Date.now()) {
  try {
    const entries = JSON.parse(target.localStorage.getItem(SHARED_KEY) || '[]');
    return Array.isArray(entries) ? entries.filter(entry =>
      entry?.sessionId && entry?.accountId && Number(entry.expiresAt) > now
    ) : [];
  } catch { return []; }
}

function writeShared(target, entries) {
  try { target.localStorage.setItem(SHARED_KEY, JSON.stringify(entries)); } catch { /* storage disabled */ }
}

// The signed secret remains tab-scoped. Shorteners can create a brand new
// mobile tab at their final redirect; share ONLY the session identifier,
// account ID and expiration across same-origin tabs.
export function rememberRewardReturn(target, binding) {
  try {
    target.sessionStorage.setItem(RETURN_KEY, JSON.stringify({
      sessionId: binding.sessionId, token: binding.token || '',
    }));
  } catch { /* signed HttpOnly cookie remains available */ }
}

export function rememberOpenedReward(target, { sessionId, accountId, providerIndex, expiresAt }) {
  const expiry = new Date(expiresAt).getTime();
  if (!sessionId || !accountId || !Number.isFinite(expiry) || expiry <= Date.now()) return;
  const entries = readShared(target).filter(entry =>
    !(entry.accountId === accountId && (entry.providerIndex === providerIndex || entry.sessionId === sessionId)));
  writeShared(target, [...entries, { sessionId, accountId, providerIndex, expiresAt: expiry }]);
}

export function forgetOpenedReward(target, sessionId) {
  if (!sessionId) return;
  writeShared(target, readShared(target).filter(entry => entry.sessionId !== sessionId));
}

export function getRewardReturn(target, explicitId = '', accountId = '') {
  try {
    const value = JSON.parse(target.sessionStorage.getItem(RETURN_KEY) || 'null');
    if (value?.sessionId && (!explicitId || explicitId === value.sessionId)) return value;
  } catch { /* storage disabled */ }
  if (explicitId) return { sessionId: explicitId, token: '' };
  const opened = readShared(target).filter(entry => entry.accountId === accountId);
  if (opened.length === 1) return { sessionId: opened[0].sessionId, token: '' };
  // Static links share a callback URL. Never use the latest of several
  // unrelated opened sessions when the shortener creates a new tab.
  return opened.length > 1 ? { ambiguous: true } : null;
}

export function clearRewardReturn(target, sessionId) {
  try {
    const value = JSON.parse(target.sessionStorage.getItem(RETURN_KEY) || 'null');
    if (!sessionId || value?.sessionId === sessionId) target.sessionStorage.removeItem(RETURN_KEY);
  } catch { /* storage disabled */ }
  if (sessionId) forgetOpenedReward(target, sessionId);
}


// Keep the provider completion key and optional explicit session ID across
// redirects/login/reloads. Neither is a signed token or a claim result.
export function rewardReturnProfileUrl(key, search = '') {
  const params = new URLSearchParams({ coin: 'silver', rewardReturnKey: key || '' });
  const sid = new URLSearchParams(search).get('sid');
  if (sid) params.set('rewardReturnSid', sid);
  return `/user?${params}`;
}


// Prefer the authenticated provider callback. For legacy static links the
// site's own timed-visit policy is independent of obsolete destination keys.
export async function completeRewardReturn(api, key, binding) {
  const result = await api.verifyAdRewardReturn(key, binding, { autoClaim: true });
  if (result?.status === 'invalid_destination') {
    return api.completeAdVisit(binding);
  }
  return result;
}

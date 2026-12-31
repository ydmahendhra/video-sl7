const RETURN_KEY = 'dt_reward_return_v1';

// Tab-scoped binding survives normal external redirects without putting the
// signed token in a URL. An unrelated reward tab cannot overwrite it.
export function rememberRewardReturn(target, binding) {
  try { target.sessionStorage.setItem(RETURN_KEY, JSON.stringify(binding)); } catch { /* legacy cookie remains available */ }
}
export function getRewardReturn(target, explicitId = '') {
  try {
    const value = JSON.parse(target.sessionStorage.getItem(RETURN_KEY) || 'null');
    if (value?.sessionId && (!explicitId || explicitId === value.sessionId)) return value;
  } catch { /* storage disabled */ }
  return explicitId ? { sessionId: explicitId, token: '' } : null;
}
export function clearRewardReturn(target) {
  try { target.sessionStorage.removeItem(RETURN_KEY); } catch { /* storage disabled */ }
}

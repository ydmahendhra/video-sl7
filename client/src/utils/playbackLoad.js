// Keep Rumble analytics responsive; less-used YouTube/Drive playback syncs
// less frequently. Local playback progress and authorization are not throttled.
export function playbackSyncInterval(provider, random = Math.random()) {
  const lowPriority = provider === 'youtube' || provider === 'direct' || provider === 'gdrive';
  return (lowPriority ? 240000 : 120000) + Math.floor(random * (lowPriority ? 120000 : 60000));
}

export function playbackSyncAction({ now, lastAt, intervalMs, progressPercent, completionSent }) {
  const elapsed = lastAt ? now - lastAt : 0;
  if (progressPercent >= 80 && !completionSent && elapsed >= 15000) return 'complete';
  return elapsed >= intervalMs ? 'progress' : null;
}

// Browser-local progress is account-scoped. It may only enhance entries that
// the API has already confirmed still exist (never resurrect deleted content).
const prefix = accountId => 'dt-progress-v2:' + encodeURIComponent(accountId || 'guest') + ':';
const progressKey = (accountId, type, contentId, episodeNumber) =>
  prefix(accountId) + (type === 'movie' ? 'movie' : 'donghua') + ':' +
  encodeURIComponent(contentId) + ':' + (Number(episodeNumber) || 1);

export function storePlaybackProgress({ accountId, type, contentId, episodeNumber, currentTime, duration, updatedAt }, storage) {
  if (!contentId || !Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return;
  try {
    (storage || localStorage).setItem(progressKey(accountId, type, contentId, episodeNumber),
      JSON.stringify({ currentTime: Math.max(0, Math.min(currentTime, duration)), duration, updatedAt }));
  } catch { /* quota or privacy mode */ }
}

export function readPlaybackProgress(accountId, type, contentId, episodeNumber, storage) {
  try {
    const p = JSON.parse((storage || localStorage).getItem(progressKey(accountId, type, contentId, episodeNumber)));
    if (p && Number.isFinite(p.currentTime) && p.currentTime >= 0 && Number.isFinite(p.duration) &&
      p.duration > 0 && p.currentTime <= p.duration && Number.isFinite(p.updatedAt)) return p;
  } catch { /* missing or blocked storage */ }
  return null;
}

export function mergeVerifiedHistoryProgress(history, accountId, storage) {
  if (!Array.isArray(history)) return [];
  if (!accountId) return history;
  return history.map(entry => {
    const p = readPlaybackProgress(accountId, entry.contentType, entry.contentId, entry.episodeNumber, storage);
    if (!p || p.updatedAt <= new Date(entry.watchedAt || 0).getTime()) return entry;
    return { ...entry, currentTime: p.currentTime, duration: p.duration,
      progressPercent: Math.min(100, Math.round(p.currentTime * 100 / p.duration)) };
  });
}

export function clearLocalPlaybackProgress(accountId, contentId, storage) {
  if (!accountId) return;
  try {
    const target = storage || localStorage;
    const keys = [];
    for (let i = 0; i < target.length; i++) {
      const key = target.key(i);
      if (key?.startsWith(prefix(accountId)) &&
          (!contentId || key.startsWith(prefix(accountId) + 'movie:' + encodeURIComponent(contentId) + ':') ||
            key.startsWith(prefix(accountId) + 'donghua:' + encodeURIComponent(contentId) + ':'))) keys.push(key);
    }
    for (const key of keys) target.removeItem(key);
  } catch { /* quota or privacy mode */ }
}

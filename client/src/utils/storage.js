const WATCH_HISTORY_KEY = 'donghuatamil_recently_watched';
const USER_PROFILE_KEY = 'donghuatamil_user_profile';
const WATCHLIST_KEY = 'donghuatamil_watchlist';
const MAX_HISTORY_ITEMS = 12;

const DEFAULT_PROFILE = {
  displayName: 'Donghua Fan',
  bio: 'Watching the best Chinese Donghua & Donghua Movies in Tamil Dub and Subtitles.',
  preferredLanguage: 'Tamil',
  avatarColor: 'from-[#1D4ED8] to-[#38BDF8]',
};

/**
 * Returns the user's recently watched list sorted by most recent first.
 */
export function getRecentlyWatched() {
  try {
    const raw = localStorage.getItem(WATCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Saves or updates watch progress in localStorage.
 */
export function saveWatchProgress({
  contentId,
  contentTitle,
  contentPoster,
  contentType = 'donghua',
  episodeNumber,
  episodeTitle,
  currentTime = 0,
  duration = 0,
}) {
  if (!contentId) return;
  const list = getRecentlyWatched().filter((item) => item.contentId !== contentId);
  const progressPercent =
    duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;

  const entry = {
    contentId,
    contentTitle,
    contentPoster,
    contentType,
    episodeNumber: Number(episodeNumber) || 1,
    episodeTitle: episodeTitle || `Episode ${episodeNumber || 1}`,
    currentTime: Math.floor(currentTime || 0),
    duration: Math.floor(duration || 0),
    progressPercent,
    watchedAt: new Date().toISOString(),
  };

  const next = [entry, ...list].slice(0, MAX_HISTORY_ITEMS);
  try {
    localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Gets saved watch progress for a single title if available.
 */
export function getContentProgress(contentId) {
  return getRecentlyWatched().find((item) => item.contentId === contentId) || null;
}

/**
 * Removes a single item from recently watched history.
 */
export function removeWatchHistoryItem(contentId) {
  const next = getRecentlyWatched().filter((item) => item.contentId !== contentId);
  try {
    localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

/**
 * Clears recently watched history.
 */
export function clearRecentlyWatched() {
  try {
    localStorage.removeItem(WATCH_HISTORY_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Loads user profile preferences from localStorage.
 */
export function getUserProfile() {
  try {
    const raw = localStorage.getItem(USER_PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PROFILE;
  }
}

/**
 * Saves user profile preferences to localStorage and notifies listeners.
 */
export function saveUserProfile(profile) {
  const merged = { ...DEFAULT_PROFILE, ...profile };
  try {
    localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(merged));
    window.dispatchEvent(new Event('donghuatamil-profile-updated'));
  } catch {
    // Ignore
  }
  return merged;
}

/**
 * Returns the user's saved watchlist items.
 */
export function getWatchlist() {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Checks if a title is in the user's watchlist.
 */
export function isInWatchlist(contentId) {
  return getWatchlist().some((item) => item.id === contentId);
}

/**
 * Adds or removes a Donghua / Donghua Movie from the user's watchlist.
 */
export function toggleWatchlistItem(item) {
  if (!item?.id) return [];
  const current = getWatchlist();
  const exists = current.some((entry) => entry.id === item.id);

  const next = exists
    ? current.filter((entry) => entry.id !== item.id)
    : [
        {
          id: item.id,
          title: item.title,
          poster: item.poster,
          category: item.category || 'Donghua',
          contentType: item.contentType || 'donghua',
          releaseYear: item.releaseYear,
          rating: item.rating,
          status: item.status,
          subDub: item.subDub,
          episodeCount: item.episodeCount || item.totalEpisodes || 1,
          addedAt: new Date().toISOString(),
        },
        ...current,
      ];

  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

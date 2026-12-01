const WATCH_HISTORY_KEY = 'aniverse_recently_watched';
const USER_PROFILE_KEY = 'aniverse_user_profile';
const WATCHLIST_KEY = 'aniverse_watchlist';
const MAX_HISTORY_ITEMS = 12;

const DEFAULT_PROFILE = {
  displayName: 'Anime Fan',
  bio: 'Exploring the best Anime & Donghua in Sub, English & Tamil Dub.',
  preferredLanguage: 'Tamil',
  avatarColor: 'from-[#7B2CFF] to-[#2563EB]',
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
 * Saves or updates an anime's watch progress in localStorage.
 */
export function saveWatchProgress({
  animeId,
  animeTitle,
  animePoster,
  animeCategory,
  episodeNumber,
  episodeTitle,
  currentTime = 0,
  duration = 0,
}) {
  if (!animeId) return;
  const list = getRecentlyWatched().filter((item) => item.animeId !== animeId);
  const progressPercent =
    duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;

  const entry = {
    animeId,
    animeTitle,
    animePoster,
    animeCategory,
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
 * Gets saved watch progress for a single anime if available.
 */
export function getAnimeProgress(animeId) {
  return getRecentlyWatched().find((item) => item.animeId === animeId) || null;
}

/**
 * Removes a single anime from recently watched history.
 */
export function removeWatchHistoryItem(animeId) {
  const next = getRecentlyWatched().filter((item) => item.animeId !== animeId);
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
    window.dispatchEvent(new Event('aniverse-profile-updated'));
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
 * Checks if an anime is in the user's watchlist.
 */
export function isInWatchlist(animeId) {
  return getWatchlist().some((item) => item.id === animeId);
}

/**
 * Adds or removes an anime from the user's watchlist.
 */
export function toggleWatchlistItem(anime) {
  if (!anime?.id) return [];
  const current = getWatchlist();
  const exists = current.some((item) => item.id === anime.id);

  const next = exists
    ? current.filter((item) => item.id !== anime.id)
    : [
        {
          id: anime.id,
          title: anime.title,
          poster: anime.poster,
          category: anime.category,
          releaseYear: anime.releaseYear,
          rating: anime.rating,
          status: anime.status,
          subDub: anime.subDub,
          episodeCount: anime.episodeCount || anime.totalEpisodes || 1,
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

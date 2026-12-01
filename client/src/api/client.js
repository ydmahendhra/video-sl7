const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  /* -------- Auth -------- */
  login(payload) {
    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  register(payload) {
    return request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return request('/auth/logout', { method: 'POST' });
  },

  getMe() {
    return request('/auth/me');
  },

  /* -------- Public Catalog -------- */
  getAnimeList(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'all') {
        query.set(key, val);
      }
    });
    const qs = query.toString();
    return request(`/anime${qs ? `?${qs}` : ''}`);
  },

  getAnimeById(id) {
    return request(`/anime/${encodeURIComponent(id)}`);
  },

  getDonghuaList() {
    return request('/donghua');
  },

  getMoviesList() {
    return request('/movies');
  },

  getEpisodesByAnimeId(animeId) {
    return request(`/episodes/${encodeURIComponent(animeId)}`);
  },

  getRecentEpisodes() {
    return request('/episodes/recent');
  },

  searchAnime(q) {
    return request(`/search?q=${encodeURIComponent(q || '')}`);
  },

  /* -------- Protected Watch Playback -------- */
  async watchEpisode(episodeId) {
    const res = await fetch(`${API_BASE}/watch/${encodeURIComponent(episodeId)}`, {
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  },

  async watchMovie(movieId) {
    const res = await fetch(`${API_BASE}/watch/movie/${encodeURIComponent(movieId)}`, {
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  },

  /* -------- Authenticated User -------- */
  getUserProfile() {
    return request('/user/profile');
  },

  updateUserProfile(payload) {
    return request('/user/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getSubscription() {
    return request('/user/subscription');
  },

  activateSubscription(payload = {}) {
    return request('/user/subscription/activate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getWatchHistory() {
    return request('/user/history');
  },

  saveWatchHistory(payload) {
    return request('/user/history', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  removeWatchHistory(animeId) {
    return request(`/user/history/${encodeURIComponent(animeId)}`, {
      method: 'DELETE',
    });
  },

  clearWatchHistory() {
    return request('/user/history', { method: 'DELETE' });
  },

  getWatchlist() {
    return request('/user/watchlist');
  },

  toggleWatchlist(animeId) {
    return request(`/user/watchlist/${encodeURIComponent(animeId)}`, {
      method: 'POST',
    });
  },

  /* -------- Protected Admin -------- */
  getAdminSeries(id) {
    return request(`/admin/series/${encodeURIComponent(id)}`);
  },

  getAdminEpisodes(animeId) {
    return request(`/admin/episodes/${encodeURIComponent(animeId)}`);
  },

  createAnime(payload) {
    return request('/admin/anime', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAnime(id, payload) {
    return request(`/admin/anime/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAnime(id) {
    return request(`/admin/anime/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  createMovie(payload) {
    return request('/admin/movies', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateMovie(id, payload) {
    return request(`/admin/movies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteMovie(id) {
    return request(`/admin/movies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  createEpisode(payload) {
    return request('/admin/episodes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEpisode(episodeId, payload) {
    return request(`/admin/episodes/${encodeURIComponent(episodeId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteEpisode(episodeId) {
    return request(`/admin/episodes/${encodeURIComponent(episodeId)}`, {
      method: 'DELETE',
    });
  },

  lookupAnimePoster(title, category = 'Anime') {
    return request(
      `/admin/lookup?title=${encodeURIComponent(title)}&category=${encodeURIComponent(category)}`
    );
  },

  async uploadPosterImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    const res = await fetch(`${API_BASE}/admin/upload-poster`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || `Poster upload failed (${res.status})`);
    }
    return data;
  },

  uploadEpisodeVideo(file, onProgress) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('video', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/admin/upload-video`);
      xhr.withCredentials = true;

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && typeof onProgress === 'function') {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(new Error(data.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading video'));
      xhr.send(formData);
    });
  },

  getAdminUsers() {
    return request('/admin/users');
  },

  updateUserSubscription(userId, payload) {
    return request(`/admin/users/${encodeURIComponent(userId)}/subscription`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAdminUser(userId) {
    return request(`/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },
};

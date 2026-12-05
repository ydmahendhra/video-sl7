const API_ROOT = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${API_ROOT}/api`;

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

  /* -------- Public Branding & Catalog -------- */
  getBranding() {
    return request('/branding');
  },
  getDonghuaList(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'all') {
        query.set(key, val);
      }
    });
    const qs = query.toString();
    return request(`/donghua${qs ? `?${qs}` : ''}`);
  },

  getDonghuaById(id) {
    return request(`/donghua/${encodeURIComponent(id)}`);
  },

  getMoviesList(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'all') {
        query.set(key, val);
      }
    });
    const qs = query.toString();
    return request(`/movies${qs ? `?${qs}` : ''}`);
  },

  getMovieById(id) {
    return request(`/movies/${encodeURIComponent(id)}`);
  },

  getEpisodesByDonghuaId(donghuaId) {
    return request(`/episodes/${encodeURIComponent(donghuaId)}`);
  },

  getRecentEpisodes() {
    return request('/episodes/recent');
  },

  searchContent(q) {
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

  /* -------- Comments -------- */
  getComments(targetType, targetId) {
    return request(
      `/comments/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`
    );
  },

  createComment(payload) {
    return request('/comments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateComment(commentId, payload) {
    return request(`/comments/${encodeURIComponent(commentId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteComment(commentId) {
    return request(`/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
    });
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

  removeWatchHistory(contentId) {
    return request(`/user/history/${encodeURIComponent(contentId)}`, {
      method: 'DELETE',
    });
  },

  clearWatchHistory() {
    return request('/user/history', { method: 'DELETE' });
  },

  getWatchlist() {
    return request('/user/watchlist');
  },

  toggleWatchlist(contentId) {
    return request(`/user/watchlist/${encodeURIComponent(contentId)}`, {
      method: 'POST',
    });
  },

  /* -------- Protected Admin -------- */
  getAdminStats() {
    return request('/admin/stats');
  },

  getAdminDonghua() {
    return request('/admin/donghua');
  },

  createDonghua(payload) {
    return request('/admin/donghua', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateDonghua(id, payload) {
    return request(`/admin/donghua/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteDonghua(id) {
    return request(`/admin/donghua/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAdminMovies() {
    return request('/admin/movies');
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

  getAdminEpisodes(donghuaId) {
    return request(`/admin/episodes/${encodeURIComponent(donghuaId)}`);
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

  lookupDonghuaDetails(title) {
    return request(`/admin/lookup?title=${encodeURIComponent(title)}`);
  },

  getAdminMedia() {
    return request('/admin/media');
  },

  async uploadCloudImage(file, { kind = 'poster', label = '' } = {}) {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('kind', kind);
    if (label) formData.append('label', label);

    const res = await fetch(`${API_BASE}/admin/media/upload`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || `Image upload failed (${res.status})`);
    }
    return data;
  },

  saveExternalMedia(payload) {
    return request('/admin/media/external', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteMediaAsset(id) {
    return request(`/admin/media/${encodeURIComponent(id)}`, {
      method: 'DELETE',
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

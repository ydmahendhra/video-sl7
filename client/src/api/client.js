import { retryPublicRead } from '../utils/retryPublicRead';

const API_ROOT = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${API_ROOT}/api`;

const GET_CACHE_TTL_MS = 5 * 1000;
const responseCache = new Map();
const inflightRequests = new Map();

function invalidatePublicCache(prefix = '') {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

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
    err.retryAfterSec = Number(res.headers.get('Retry-After')) || Number(data?.retryAfterSec) || 0;
    err.data = data;
    throw err;
  }
  return data;
}

function cachedGet(path, { ttlMs = GET_CACHE_TTL_MS, force = false, retry = false } = {}) {
  if (!force) {
    const cached = responseCache.get(path);
    if (cached && Date.now() < cached.expiresAt) {
      return Promise.resolve(cached.data);
    }
    const inflight = inflightRequests.get(path);
    if (inflight) {
      return inflight;
    }
  }

  const promise = (retry ? retryPublicRead(() => request(path)) : request(path))
    .then((data) => {
      if (ttlMs > 0) {
        if (responseCache.size >= 100) responseCache.delete(responseCache.keys().next().value);
        responseCache.set(path, { data, expiresAt: Date.now() + ttlMs });
      }
      return data;
    })
    .finally(() => {
      inflightRequests.delete(path);
    });

  inflightRequests.set(path, promise);
  return promise;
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

  googleConfig(signal) {
    return request('/auth/google/config', { signal, cache: 'no-store' });
  },

  googleLogin(idToken) {
    return request('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });
  },

  linkGoogleAccount(idToken) {
    return request('/auth/google/link', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });
  },

  logout() {
    return request('/auth/logout', { method: 'POST' });
  },

  getMe(signal) {
    return request('/auth/me', { signal, cache: 'no-store' });
  },

  forgotPassword(payload) {
    return request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyResetOtp(payload) {
    return request('/auth/verify-reset-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resetPassword(payload) {
    return request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /* -------- Public Branding & Catalog -------- */
  getBranding({ force = false } = {}) {
    return cachedGet('/branding', { ttlMs: 60 * 1000, force });
  },
  getHomeData({ force = false } = {}) {
    return cachedGet('/home', { ttlMs: 5000, force, retry: true });
  },
  getDonghuaList(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'all') {
        query.set(key, val);
      }
    });
    const qs = query.toString();
    return cachedGet(`/donghua${qs ? `?${qs}` : ''}`);
  },

  getDonghuaById(id) {
    return cachedGet(`/donghua/${encodeURIComponent(id)}`, { ttlMs: 0 });
  },

  getMoviesList(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'all') {
        query.set(key, val);
      }
    });
    const qs = query.toString();
    return cachedGet(`/movies${qs ? `?${qs}` : ''}`);
  },

  getMovieById(id) {
    return cachedGet(`/movies/${encodeURIComponent(id)}`, { ttlMs: 0 });
  },

  getEpisodesByDonghuaId(donghuaId) {
    return cachedGet(`/episodes/${encodeURIComponent(donghuaId)}`, { ttlMs: 0 });
  },

  getRecentEpisodes() {
    return cachedGet('/episodes/recent', { ttlMs: 0 });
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

  async watchMovie(movieId, partNumber = null) {
    const qs = partNumber ? `?partNumber=${encodeURIComponent(partNumber)}` : '';
    const res = await fetch(`${API_BASE}/watch/movie/${encodeURIComponent(movieId)}${qs}`, {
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

  /* -------- Coin Packages, Wallet & Unlocking -------- */
  getCoinPackages() {
    return cachedGet('/coins/packages', { ttlMs: 60 * 1000 });
  },

  getCoinWallet() {
    return request('/coins/wallet', { cache: 'no-store' });
  },

  getLiveGoldTest() {
    return request('/coins/live-gold-test', { cache: 'no-store' });
  },

  reconcileLiveGoldPayment(orderId, paymentId) {
    return request('/coins/live-gold-test/reconcile/' + encodeURIComponent(orderId), { method: 'POST', body: JSON.stringify({ paymentId }) });
  },

  recoverLiveGoldPayment() {
    return request('/coins/live-gold-test/recover', { method: 'POST', body: '{}' });
  },

  startLiveGoldTest(planKey = 'gold_pack') {
    return request('/coins/live-gold-test/start', { method: 'POST', body: JSON.stringify({ planKey }) });
  },

  getPaymentConfig() {
    return cachedGet('/coins/payment-config', { ttlMs: 60 * 1000 });
  },

  createCoinOrder(payload) {
    return request('/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getCoinOrderStatus(orderId) {
    return request(`/order-status/${encodeURIComponent(orderId)}`, { cache: 'no-store' });
  },

  verifyCoinOrderPayment(payload) {
    return request('/verify-payment', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelCoinOrder(orderId) {
    return request(`/coins/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    });
  },

  unlockPremiumContent(payload) {
    return request('/coins/unlock', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAdConfig() {
    return request('/coins/ads/config', { cache: 'no-store' });
  },

  startAdReward(providerIndex) {
    return request('/coins/ads/start', {
      method: 'POST',
      body: JSON.stringify(providerIndex ? { providerIndex } : {}),
    });
  },

  cancelAdReward(providerIndex) {
    return request('/coins/ads/cancel', {
      method: 'POST',
      body: JSON.stringify(providerIndex ? { providerIndex } : {}),
    });
  },

  getActiveAdSession() {
    return request('/coins/ads/active', { cache: 'no-store' });
  },

  verifyAdRewardReturn(key, binding, { autoClaim = false } = {}) {
    return request(`/coins/ads/verify-return?key=${encodeURIComponent(key || '')}&mode=json`, {
      cache: 'no-store',
      ...(binding || autoClaim ? { method: 'POST', body: JSON.stringify({ ...binding, ...(autoClaim ? { autoClaim: true } : {}) }) } : {}),
    });
  },

  completeAdVisit(binding) {
    return request('/coins/ads/complete-visit', {
      method: 'POST', cache: 'no-store', body: JSON.stringify(binding || {}),
    });
  },

  getAdRewardStatus(sessionId) {
    return request(`/coins/ads/status/${encodeURIComponent(sessionId)}`);
  },

  claimAdReward(payload) {
    return request('/coins/ads/claim', {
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

  getAdminDashboardAnalytics(params = {}) {
    const qs = new URLSearchParams();
    if (params.period) qs.set('period', params.period);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/admin/dashboard-analytics${suffix}`);
  },

  getAdminDonghua() {
    return request('/admin/donghua');
  },

  createDonghua(payload) {
    invalidatePublicCache();
    return request('/admin/donghua', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateDonghua(id, payload) {
    invalidatePublicCache();
    return request(`/admin/donghua/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteDonghua(id) {
    invalidatePublicCache();
    return request(`/admin/donghua/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAdminMovies() {
    return request('/admin/movies');
  },

  createMovie(payload) {
    invalidatePublicCache();
    return request('/admin/movies', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateMovie(id, payload) {
    invalidatePublicCache();
    return request(`/admin/movies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteMovie(id) {
    invalidatePublicCache();
    return request(`/admin/movies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAdminMovieParts(movieId) {
    return request(`/admin/movie-parts/${encodeURIComponent(movieId)}`);
  },

  createAdminMoviePart(payload) {
    invalidatePublicCache();
    return request('/admin/movie-parts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createAdminMoviePartsBulk(payload) {
    invalidatePublicCache();
    return request('/admin/movie-parts/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminMoviePart(id, payload) {
    invalidatePublicCache();
    return request(`/admin/movie-parts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAdminMoviePart(id) {
    invalidatePublicCache();
    return request(`/admin/movie-parts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAdminEpisodes(donghuaId) {
    return request(`/admin/episodes/${encodeURIComponent(donghuaId)}`);
  },

  createEpisode(payload) {
    invalidatePublicCache();
    return request('/admin/episodes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEpisode(episodeId, payload) {
    invalidatePublicCache();
    return request(`/admin/episodes/${encodeURIComponent(episodeId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteEpisode(episodeId) {
    invalidatePublicCache();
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
    const rawText = await res.text().catch(() => '');
    let data = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const fallbackText = rawText && rawText.length < 220 ? rawText.replace(/<[^>]+>/g, '').trim() : '';
      throw new Error(data?.error || fallbackText || `Image upload failed (${res.status})`);
    }
    if (kind === 'logo') invalidatePublicCache('/branding');
    return data;
  },

  async uploadDriveVideo(file, { kind = 'video', label = '', onProgress } = {}) {
    let uploaded = false;
    try {
      const session = await request('/admin/media/drive-upload-session', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          fileName: file.name,
          mimeType: file.type || 'video/mp4',
        }),
      });

      const uploadedMeta = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', session.uploadUrl);
        xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && typeof onProgress === 'function') {
            onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const parsed = JSON.parse(xhr.responseText || '{}');
              if (parsed?.id) {
                resolve(parsed);
                return;
              }
            } catch {
              // ignore parse error
            }
          }
          reject(new Error(`Google Drive upload failed (HTTP ${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error('Direct Google Drive upload blocked by network/CORS'));
        xhr.send(file);
      });

      if (typeof onProgress === 'function') onProgress(100);
      uploaded = true;
      return await request('/admin/media/drive-complete', {
        method: 'POST',
        body: JSON.stringify({
          fileId: uploadedMeta.id,
          folderId: session.folderId,
          kind,
          label: label || file.name,
          mimeType: uploadedMeta.mimeType || file.type || 'video/mp4',
          sizeBytes: Number(uploadedMeta.size) || file.size,
        }),
      });
    } catch (directErr) {
      // Never upload twice after a successful Drive PUT or relay a large file through Vercel.
      if (uploaded || (file.size > 4 * 1024 * 1024 && !API_ROOT && import.meta.env.PROD)) throw directErr;
      const formData = new FormData();
      formData.append('video', file);
      formData.append('kind', kind);
      if (label) formData.append('label', label);

      const res = await fetch(`${API_BASE}/admin/media/upload-video`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || directErr.message || 'Google Drive video upload failed');
      }
      if (typeof onProgress === 'function') onProgress(100);
      return data;
    }
  },

  updateAdminUserAvatar(id, avatarUrl) {
    return request(`/admin/users/${encodeURIComponent(id)}/avatar`, {
      method: 'PUT',
      body: JSON.stringify({ avatarUrl }),
    });
  },

  saveExternalMedia(payload) {
    if (payload?.kind === 'logo') invalidatePublicCache('/branding');
    return request('/admin/media/external', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteMediaAsset(id) {
    invalidatePublicCache('/branding');
    return request(`/admin/media/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAdminUsers() {
    return request('/admin/users');
  },

  getAdminPerformance() {
    return request('/admin/performance');
  },

  getAdminPlans() {
    return request('/admin/plans');
  },

  createAdminPlan(payload) {
    invalidatePublicCache('/coins/packages');
    return request('/admin/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminPlan(id, payload) {
    invalidatePublicCache('/coins/packages');
    return request(`/admin/plans/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAdminPlan(id) {
    invalidatePublicCache('/coins/packages');
    return request(`/admin/plans/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAdminRewardProviders() {
    return request('/admin/reward-providers', { cache: 'no-store' });
  },

  createAdminRewardProvider(payload) {
    return request('/admin/reward-providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminRewardProvider(id, payload) {
    return request(`/admin/reward-providers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAdminRewardProvider(id) {
    return request(`/admin/reward-providers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  testAdminRewardProvider(id) {
    return request(`/admin/reward-providers/${encodeURIComponent(id)}/test`, {
      method: 'POST',
    });
  },

  getAdminUserDetail(userId) {
    return request(`/admin/users/${encodeURIComponent(userId)}`);
  },

  grantAdminUserCoins(userId, payload) {
    return request(`/admin/users/${encodeURIComponent(userId)}/coins`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  grantAdminAdFree(userId) {
    return request(`/admin/users/${encodeURIComponent(userId)}/ad-free`, { method: 'POST' });
  },

  getAdminCoinActivity() {
    return request('/admin/coins/activity');
  },

  deleteAdminUser(userId) {
    return request(`/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },

  getAdminCoinPackages() {
    return request('/admin/coins/packages');
  },

  createAdminCoinPackage(payload) {
    invalidatePublicCache('/coins');
    return request('/admin/coins/packages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminCoinPackage(id, payload) {
    invalidatePublicCache('/coins');
    return request(`/admin/coins/packages/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getAdminCoinStats() {
    return request('/admin/coins/stats');
  },

  getAdminPayments(status = '') {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/admin/payments${qs}`);
  },

  getAdminPaymentConfig() {
    return request('/admin/payment-config');
  },

  updateAdminPaymentConfig(payload) {
    return request('/admin/payment-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getAdminAuditLogs({ page = 1, limit = 25, status = '', action = '' } = {}) {
    const query = new URLSearchParams();
    query.set('page', String(page));
    query.set('limit', String(limit));
    if (status) query.set('status', status);
    if (action) query.set('action', action);
    return request(`/admin/audit-logs?${query.toString()}`);
  },

  /* -------- Watch Tracking, Likes & Dynamic Top Views -------- */
  getTopViews({ period = 'all', type = 'all', limit = 10, force = false } = {}) {
    const query = new URLSearchParams({ period, type, limit: String(limit) });
    return cachedGet(`/top-views?${query.toString()}`, { ttlMs: 30 * 1000, force });
  },

  trackWatchSession(payload) {
    return request('/watch/track', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getLikeStatus(targetType, targetId) {
    return request(`/user/like/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`);
  },

  toggleLike(targetType, targetId) {
    return request(`/user/like/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`, {
      method: 'POST',
    });
  },

  /* -------- Artist Application & Artist Dashboard -------- */
  getArtistApplication() {
    return request('/user/artist-application');
  },

  applyForArtist(payload) {
    return request('/user/artist-apply', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getArtistDashboard() {
    return request('/artist/dashboard');
  },

  createArtistDonghua(payload) {
    return request('/artist/donghua', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateArtistDonghua(id, payload) {
    return request(`/artist/donghua/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteArtistDonghua(id) {
    return request(`/artist/donghua/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  createArtistEpisode(payload) {
    return request('/artist/episodes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteArtistEpisode(id) {
    return request(`/artist/episodes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  createArtistMovie(payload) {
    return request('/artist/movies', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteArtistMovie(id) {
    return request(`/artist/movies/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  /* -------- Admin Analytics, Artists, Content Approval & Staff RBAC -------- */
  getAdminContentAnalytics(contentType, id, { period = 'all', from = '', to = '' } = {}) {
    const query = new URLSearchParams({ period });
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    return request(
      `/admin/content-analytics/${encodeURIComponent(contentType)}/${encodeURIComponent(id)}?${query.toString()}`
    );
  },

  getAdminTopViews({ period = 'all', type = 'all', limit = 20, from = '', to = '' } = {}) {
    const query = new URLSearchParams({ period, type, limit: String(limit) });
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    return request(`/admin/top-views?${query.toString()}`);
  },

  getAdminArtists() {
    return request('/admin/artists');
  },

  createAdminArtist(payload) {
    return request('/admin/artists', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminArtist(userId, payload) {
    return request(`/admin/artists/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAdminArtist(userId) {
    return request(`/admin/artists/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },

  runAdminFreshStartReset(payload) {
    invalidatePublicCache();
    return request('/admin/system/fresh-start-reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  reviewArtistApplication(id, payload) {
    return request(`/admin/artists/applications/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateArtistStatus(userId, suspended) {
    return request(`/admin/artists/${encodeURIComponent(userId)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ suspended }),
    });
  },

  reviewContentApproval(contentType, id, payload) {
    invalidatePublicCache();
    return request(`/admin/content-approval/${encodeURIComponent(contentType)}/${encodeURIComponent(id)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAdminStaff() {
    return request('/admin/staff');
  },

  findStaffPromotionCandidate(identifier) {
    return request('/admin/staff/promotion/candidate', { method: 'POST', body: JSON.stringify({ identifier }) });
  },

  promoteExistingUser(payload) {
    return request('/admin/staff/promotion/grant', { method: 'POST', body: JSON.stringify(payload) });
  },

  createAdminStaff(payload) {
    return request('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminStaff(id, payload) {
    return request(`/admin/staff/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAdminStaff(id) {
    return request(`/admin/staff/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};


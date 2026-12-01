import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  CheckCircle2,
  Clapperboard,
  Crown,
  Edit3,
  ExternalLink,
  Film,
  HardDriveUpload,
  Image as ImageIcon,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { api } from '../api/client';

function extractYouTubeVideoId(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return null;
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      return match?.[1] || null;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidRumbleUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return false;
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'rumble.com' && host !== 'www.rumble.com') return false;
    const p = parsed.pathname.trim();
    return /^\/embed\/[a-z0-9_-]+\/?$/i.test(p) || /^\/v[a-z0-9]+(?:-[^/]+)?(?:\.html)?\/?$/i.test(p);
  } catch {
    return false;
  }
}

function detectProviderFromUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return null;
  if (input.startsWith('/uploads/')) return 'direct';
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'youtu.be' ||
      host === 'www.youtu.be' ||
      host.includes('youtube.com') ||
      host.includes('youtube-nocookie.com')
    ) {
      return 'youtube';
    }
    if (host === 'rumble.com' || host === 'www.rumble.com') {
      return 'rumble';
    }
    if (/\.(mp4|webm|m4v|ogg|mov)(\?.*)?$/i.test(parsed.pathname)) {
      return 'direct';
    }
  } catch {
    return null;
  }
  return null;
}

const EMPTY_SERIES_FORM = {
  title: '',
  altTitle: '',
  category: 'Anime',
  synopsis: '',
  genres: 'Action, Fantasy',
  releaseYear: new Date().getFullYear(),
  rating: 8.8,
  totalEpisodes: 12,
  episodeCount: 0,
  status: 'Ongoing',
  subDub: 'SUB • DUB',
  languages: 'Japanese, English, Tamil',
  poster: '',
  banner: '',
  duration: '24m',
  featured: false,
  trending: false,
  popularDonghua: false,
  // Movie-specific fields
  accessType: 'free',
  videoProvider: 'direct',
  videoUrl: '',
  sources: [{ quality: '1080p', url: '' }],
};

const EMPTY_EPISODE_FORM = {
  episodeNumber: 1,
  title: '',
  thumbnail: '',
  duration: '24:00',
  accessType: 'free',
  videoProvider: 'direct',
  videoUrl: '',
  sources: [{ quality: '1080p', url: '' }],
};

const ADMIN_TABS = [
  { key: 'anime', label: 'Anime', to: '/admin/anime', icon: Film },
  { key: 'donghua', label: 'Donghua', to: '/admin/donghua', icon: Sparkles },
  { key: 'movies', label: 'Movies', to: '/admin/movies', icon: Clapperboard },
  { key: 'episodes', label: 'Episodes', to: '/admin/episodes', icon: Video },
  { key: 'users', label: 'Users', to: '/admin/users', icon: Users },
];

export default function AdminPage({ activeTab = 'anime' }) {
  const [catalog, setCatalog] = useState([]);
  const [selectedAnimeId, setSelectedAnimeId] = useState('');
  const [episodes, setEpisodes] = useState([]);
  const [users, setUsers] = useState([]);

  const [editingSeriesId, setEditingSeriesId] = useState(null);
  const [seriesForm, setSeriesForm] = useState(EMPTY_SERIES_FORM);

  const [editingEpisodeId, setEditingEpisodeId] = useState(null);
  const [episodeForm, setEpisodeForm] = useState(EMPTY_EPISODE_FORM);

  const [uploadState, setUploadState] = useState({ idx: null, progress: 0, fileName: '' });
  const [posterBusy, setPosterBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState({ type: '', text: '' });

  function showNotice(type, text) {
    setNotice({ type, text });
    setTimeout(() => setNotice({ type: '', text: '' }), 4500);
  }

  // Keep form category synced with active tab (Anime / Donghua / Movie)
  useEffect(() => {
    if (editingSeriesId) return;
    if (activeTab === 'donghua') {
      setSeriesForm((prev) => ({
        ...EMPTY_SERIES_FORM,
        category: 'Donghua',
        languages: 'Chinese, Tamil, English',
        popularDonghua: true,
      }));
    } else if (activeTab === 'movies') {
      setSeriesForm({
        ...EMPTY_SERIES_FORM,
        category: 'Movie',
        duration: '1h 45m',
        totalEpisodes: 1,
        status: 'Completed',
      });
    } else if (activeTab === 'anime') {
      setSeriesForm({ ...EMPTY_SERIES_FORM, category: 'Anime' });
    }
  }, [activeTab, editingSeriesId]);

  async function loadCatalog(keepSelection = true) {
    try {
      setLoading(true);
      const list = await api.getAnimeList();
      setCatalog(list);
      const nonMovies = list.filter((item) => item.category !== 'Movie');
      if (
        nonMovies.length > 0 &&
        (!keepSelection || !nonMovies.some((a) => a.id === selectedAnimeId))
      ) {
        setSelectedAnimeId(nonMovies[0].id);
      } else if (nonMovies.length === 0) {
        setSelectedAnimeId('');
        setEpisodes([]);
      }
    } catch (err) {
      showNotice('error', err.message || 'Failed to load catalog');
    } finally {
      setLoading(false);
    }
  }

  async function loadEpisodes(animeId) {
    if (!animeId) {
      setEpisodes([]);
      return;
    }
    try {
      const list = await api.getAdminEpisodes(animeId);
      setEpisodes(list);
    } catch {
      setEpisodes([]);
    }
  }

  async function loadUsers() {
    try {
      const list = await api.getAdminUsers();
      setUsers(list);
    } catch (err) {
      showNotice('error', err.message || 'Failed to load users');
    }
  }

  useEffect(() => {
    loadCatalog(false);
  }, []);

  useEffect(() => {
    if (activeTab === 'users') {
      loadUsers();
    }
  }, [activeTab]);

  useEffect(() => {
    loadEpisodes(selectedAnimeId);
    setEditingEpisodeId(null);
  }, [selectedAnimeId]);

  useEffect(() => {
    if (!editingEpisodeId) {
      const nextNum =
        episodes.reduce((max, ep) => Math.max(max, Number(ep.episodeNumber) || 0), 0) + 1;
      setEpisodeForm((prev) => ({ ...prev, episodeNumber: nextNum }));
    }
  }, [episodes, editingEpisodeId]);

  async function startEditSeries(item) {
    try {
      const full = await api.getAdminSeries(item.id);
      setEditingSeriesId(full.id);
      setSeriesForm({
        title: full.title || '',
        altTitle: full.altTitle || '',
        category: full.category || 'Anime',
        synopsis: full.synopsis || '',
        genres: (full.genres || []).join(', '),
        releaseYear: full.releaseYear || 2026,
        rating: full.rating || 8.5,
        totalEpisodes: full.totalEpisodes || 12,
        episodeCount: full.episodeCount || 0,
        status: full.status || 'Ongoing',
        subDub: full.subDub || 'SUB',
        languages: (full.languages || []).join(', '),
        poster: full.poster || '',
        banner: full.banner || '',
        duration: full.duration || '24m',
        featured: Boolean(full.featured),
        trending: Boolean(full.trending),
        popularDonghua: Boolean(full.popularDonghua),
        accessType: full.accessType || 'free',
        videoProvider: full.videoProvider || (isValidRumbleUrl(full.videoUrl || full.sources?.[0]?.url) ? 'rumble' : 'direct'),
        videoUrl: full.videoUrl || full.sources?.[0]?.url || '',
        sources:
          full.sources && full.sources.length > 0
            ? full.sources.map((s) => ({ quality: s.quality, url: s.url }))
            : [{ quality: '1080p', url: '' }],
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      showNotice('error', err.message || 'Failed to load details for editing');
    }
  }

  function cancelEditSeries() {
    setEditingSeriesId(null);
    setSeriesForm(
      activeTab === 'donghua'
        ? { ...EMPTY_SERIES_FORM, category: 'Donghua', languages: 'Chinese, Tamil, English' }
        : activeTab === 'movies'
          ? { ...EMPTY_SERIES_FORM, category: 'Movie', duration: '1h 45m', status: 'Completed' }
          : EMPTY_SERIES_FORM
    );
  }

  async function handleLookupPoster() {
    const title = seriesForm.title.trim();
    if (!title) {
      showNotice('error', 'Enter a title first.');
      return;
    }
    try {
      setPosterBusy(true);
      const data = await api.lookupAnimePoster(title, seriesForm.category);
      setSeriesForm((prev) => ({
        ...prev,
        poster: data.poster || prev.poster,
        banner: data.banner || prev.banner,
        altTitle: prev.altTitle || data.altTitle || '',
        synopsis: prev.synopsis.trim() ? prev.synopsis : data.synopsis || prev.synopsis,
        genres:
          data.genres && data.genres.length && prev.genres === EMPTY_SERIES_FORM.genres
            ? data.genres.join(', ')
            : prev.genres,
        releaseYear: data.releaseYear || prev.releaseYear,
        totalEpisodes: data.totalEpisodes || prev.totalEpisodes,
        rating: data.rating || prev.rating,
      }));
      showNotice(
        'success',
        data.found
          ? `Found official poster & info for "${title}".`
          : `Generated custom themed poster for "${title}".`
      );
    } catch (err) {
      showNotice('error', err.message || 'Could not find poster');
    } finally {
      setPosterBusy(false);
    }
  }

  async function handlePosterFileUpload(field, file) {
    if (!file) return;
    try {
      setPosterBusy(true);
      const res = await api.uploadPosterImage(file);
      setSeriesForm((prev) => ({
        ...prev,
        [field]: res.url,
        ...(field === 'poster' && !prev.banner ? { banner: res.url } : {}),
      }));
      showNotice('success', `Uploaded "${file.name}" from PC.`);
    } catch (err) {
      showNotice('error', err.message || 'Failed to upload image');
    } finally {
      setPosterBusy(false);
    }
  }

  async function handleSeriesSubmit(e) {
    e.preventDefault();
    try {
      const isMovie = seriesForm.category === 'Movie';
      if (isMovie) {
        if (seriesForm.videoProvider === 'youtube') {
          if (!extractYouTubeVideoId(seriesForm.videoUrl)) {
            showNotice('error', 'Invalid video URL. Please check the URL and try again.');
            return;
          }
        } else if (seriesForm.videoProvider === 'rumble') {
          if (!isValidRumbleUrl(seriesForm.videoUrl)) {
            showNotice('error', 'Invalid video URL. Please check the URL and try again.');
            return;
          }
        } else if (!seriesForm.sources.some((s) => s.url.trim())) {
          showNotice('error', 'Invalid video URL. Please check the URL and try again.');
          return;
        }
      }

      if (editingSeriesId) {
        if (isMovie) {
          await api.updateMovie(editingSeriesId, seriesForm);
        } else {
          await api.updateAnime(editingSeriesId, seriesForm);
        }
        showNotice('success', `Updated "${seriesForm.title}".`);
      } else {
        const created = isMovie
          ? await api.createMovie(seriesForm)
          : await api.createAnime(seriesForm);
        if (!isMovie) setSelectedAnimeId(created.id);
        showNotice('success', `Added "${created.title}" to MongoDB.`);
      }
      cancelEditSeries();
      await loadCatalog(true);
    } catch (err) {
      showNotice('error', err.message || 'Failed to save entry');
    }
  }

  async function handleDeleteSeries(item) {
    if (!window.confirm(`Delete "${item.title}" and all its episodes?`)) return;
    try {
      if (item.category === 'Movie') {
        await api.deleteMovie(item.id);
      } else {
        await api.deleteAnime(item.id);
      }
      showNotice('success', `Deleted "${item.title}".`);
      if (editingSeriesId === item.id) cancelEditSeries();
      await loadCatalog(false);
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete item');
    }
  }

  function startEditEpisode(ep) {
    const firstUrl = ep.videoUrl || ep.sources?.[0]?.url || '';
    const provider = ep.videoProvider || detectProviderFromUrl(firstUrl) || 'direct';
    setEditingEpisodeId(ep.id);
    setEpisodeForm({
      episodeNumber: ep.episodeNumber,
      title: ep.title || '',
      thumbnail: ep.thumbnail || '',
      duration: ep.duration || '24:00',
      accessType: ep.accessType || 'free',
      videoProvider: provider,
      videoUrl: firstUrl,
      sources:
        ep.sources && ep.sources.length > 0
          ? ep.sources.map((s) => ({ quality: s.quality, url: s.url }))
          : [{ quality: '1080p', url: firstUrl }],
    });
  }

  function cancelEditEpisode() {
    setEditingEpisodeId(null);
    const nextNum =
      episodes.reduce((max, ep) => Math.max(max, Number(ep.episodeNumber) || 0), 0) + 1;
    setEpisodeForm({
      ...EMPTY_EPISODE_FORM,
      episodeNumber: nextNum,
    });
  }

  async function handleEpisodeThumbUpload(file) {
    if (!file) return;
    try {
      setPosterBusy(true);
      const res = await api.uploadPosterImage(file);
      setEpisodeForm((prev) => ({ ...prev, thumbnail: res.url }));
      showNotice('success', `Uploaded thumbnail "${file.name}".`);
    } catch (err) {
      showNotice('error', err.message || 'Thumbnail upload failed');
    } finally {
      setPosterBusy(false);
    }
  }

  async function handleEpisodeVideoUpload(idx, file) {
    if (!file) return;
    try {
      setUploadState({ idx, progress: 0, fileName: file.name });
      const result = await api.uploadEpisodeVideo(file, (percent) => {
        setUploadState({ idx, progress: percent, fileName: file.name });
      });
      setEpisodeForm((prev) => ({
        ...prev,
        title: prev.title || file.name.replace(/\.[^/.]+$/, ''),
        sources: prev.sources.map((src, i) => (i === idx ? { ...src, url: result.url } : src)),
      }));
      showNotice('success', `Uploaded "${file.name}" from PC.`);
    } catch (err) {
      showNotice('error', err.message || 'Video upload failed');
    } finally {
      setUploadState({ idx: null, progress: 0, fileName: '' });
    }
  }

  async function handleEpisodeSubmit(e) {
    e.preventDefault();
    if (!selectedAnimeId) {
      showNotice('error', 'Select an Anime or Donghua first.');
      return;
    }

    const isYouTube = episodeForm.videoProvider === 'youtube';
    const isRumble = episodeForm.videoProvider === 'rumble';
    const validSources = episodeForm.sources.filter((s) => s.url.trim());

    if (isYouTube) {
      if (!extractYouTubeVideoId(episodeForm.videoUrl)) {
        showNotice('error', 'Invalid video URL. Please check the URL and try again.');
        return;
      }
    } else if (isRumble) {
      if (!isValidRumbleUrl(episodeForm.videoUrl)) {
        showNotice('error', 'Invalid video URL. Please check the URL and try again.');
        return;
      }
    } else if (validSources.length === 0) {
      showNotice('error', 'Invalid video URL. Please check the URL and try again.');
      return;
    }

    try {
      const externalUrl = episodeForm.videoUrl.trim();
      const payload = {
        animeId: selectedAnimeId,
        episodeNumber: Number(episodeForm.episodeNumber),
        title: episodeForm.title || `Episode ${episodeForm.episodeNumber}`,
        thumbnail: episodeForm.thumbnail.trim(),
        duration: episodeForm.duration || '24:00',
        accessType: episodeForm.accessType,
        videoProvider: episodeForm.videoProvider,
        videoUrl: isYouTube || isRumble ? externalUrl : validSources[0]?.url || '',
        sources: isYouTube
          ? [{ quality: 'YouTube', url: externalUrl }]
          : isRumble
            ? [{ quality: 'Rumble', url: externalUrl }]
            : validSources,
      };

      if (editingEpisodeId) {
        await api.updateEpisode(editingEpisodeId, payload);
        showNotice('success', `Updated Episode ${payload.episodeNumber} (${payload.accessType}).`);
      } else {
        await api.createEpisode(payload);
        showNotice('success', `Added Episode ${payload.episodeNumber} (${payload.accessType}).`);
      }
      cancelEditEpisode();
      await loadEpisodes(selectedAnimeId);
      await loadCatalog(true);
    } catch (err) {
      showNotice('error', err.message || 'Failed to save episode');
    }
  }

  async function handleDeleteEpisode(ep) {
    if (!window.confirm(`Delete Episode ${ep.episodeNumber}: ${ep.title}?`)) return;
    try {
      await api.deleteEpisode(ep.id);
      showNotice('success', `Deleted Episode ${ep.episodeNumber}.`);
      if (editingEpisodeId === ep.id) cancelEditEpisode();
      await loadEpisodes(selectedAnimeId);
      await loadCatalog(true);
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete episode');
    }
  }

  async function handleToggleUserPremium(user) {
    try {
      await api.updateUserSubscription(user.id, {
        premiumStatus: !user.premiumStatus,
        days: 30,
      });
      showNotice(
        'success',
        `${user.mobileNumber} is now ${!user.premiumStatus ? 'Premium' : 'Free'}.`
      );
      await loadUsers();
    } catch (err) {
      showNotice('error', err.message || 'Failed to update user subscription');
    }
  }

  async function handleDeleteUser(user) {
    if (!window.confirm(`Delete user ${user.mobileNumber} (${user.displayName})?`)) return;
    try {
      await api.deleteAdminUser(user.id);
      showNotice('success', `Deleted user ${user.mobileNumber}.`);
      await loadUsers();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete user');
    }
  }

  const seriesOnly = catalog.filter((item) => item.category !== 'Movie');
  const filteredList =
    activeTab === 'donghua'
      ? catalog.filter((i) => i.category === 'Donghua')
      : activeTab === 'movies'
        ? catalog.filter((i) => i.category === 'Movie')
        : catalog.filter((i) => i.category === 'Anime');

  const selectedAnime = seriesOnly.find((a) => a.id === selectedAnimeId);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
            Admin Panel
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Protected content management for Anime, Donghua, Movies, Episodes (Free / Premium),
            and User Subscriptions.
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#101626] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#7B2CFF]"
        >
          View Live Website
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <NavLink
              key={tab.key}
              to={tab.to}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
                isActive
                  ? 'bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] text-white shadow-glow'
                  : 'border border-white/10 bg-[#101626] text-slate-300 hover:bg-white/10'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </NavLink>
          );
        })}
      </div>

      {notice.text && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* ANIME / DONGHUA / MOVIES TAB */}
      {(activeTab === 'anime' || activeTab === 'donghua' || activeTab === 'movies') && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleSeriesSubmit}
            className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#101626] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-white">
                {editingSeriesId
                  ? `Edit ${seriesForm.category}`
                  : activeTab === 'movies'
                    ? 'Add Movie'
                    : activeTab === 'donghua'
                      ? 'Add Donghua'
                      : 'Add Anime'}
              </h2>
              {editingSeriesId && (
                <button
                  type="button"
                  onClick={cancelEditSeries}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-white/20"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-300">Title *</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    required
                    type="text"
                    value={seriesForm.title}
                    onChange={(e) => setSeriesForm({ ...seriesForm, title: e.target.value })}
                    placeholder={
                      activeTab === 'movies'
                        ? 'Movie Title'
                        : activeTab === 'donghua'
                          ? 'e.g. Renegade Immortal'
                          : 'Anime Title'
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                  />
                  <button
                    type="button"
                    disabled={posterBusy}
                    onClick={handleLookupPoster}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#7B2CFF]/50 bg-[#7B2CFF]/20 px-4 py-2 text-xs font-bold text-[#D4BAFF] transition hover:bg-[#7B2CFF] hover:text-white disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {posterBusy ? 'Finding...' : 'Find Poster by Title'}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Category</label>
                <select
                  value={seriesForm.category}
                  onChange={(e) => setSeriesForm({ ...seriesForm, category: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                >
                  <option value="Anime">Anime</option>
                  <option value="Donghua">Donghua</option>
                  <option value="Movie">Movie</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Status</label>
                <select
                  value={seriesForm.status}
                  onChange={(e) => setSeriesForm({ ...seriesForm, status: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                >
                  <option value="Ongoing">Ongoing</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Release Year
                </label>
                <input
                  type="number"
                  value={seriesForm.releaseYear}
                  onChange={(e) => setSeriesForm({ ...seriesForm, releaseYear: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  {seriesForm.category === 'Movie' ? 'Duration (e.g. 1h 45m)' : 'Total Episodes'}
                </label>
                {seriesForm.category === 'Movie' ? (
                  <input
                    type="text"
                    value={seriesForm.duration}
                    onChange={(e) => setSeriesForm({ ...seriesForm, duration: e.target.value })}
                    className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                  />
                ) : (
                  <input
                    type="number"
                    min="1"
                    value={seriesForm.totalEpisodes}
                    onChange={(e) =>
                      setSeriesForm({ ...seriesForm, totalEpisodes: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Genres (comma separated)
                </label>
                <input
                  type="text"
                  value={seriesForm.genres}
                  onChange={(e) => setSeriesForm({ ...seriesForm, genres: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Available Languages
                </label>
                <input
                  type="text"
                  value={seriesForm.languages}
                  onChange={(e) => setSeriesForm({ ...seriesForm, languages: e.target.value })}
                  placeholder="Tamil, English, Japanese, Chinese"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">Poster Image</label>
                <input
                  type="text"
                  value={seriesForm.poster}
                  onChange={(e) => setSeriesForm({ ...seriesForm, poster: e.target.value })}
                  placeholder="Paste URL, upload from PC, or auto"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2563EB]/40 bg-[#2563EB]/15 px-3 py-1.5 text-[11px] font-semibold text-blue-300 hover:bg-[#2563EB]/30 hover:text-white">
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Upload Poster from PC</span>
                    <input
                      type="file"
                      accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.svg"
                      disabled={posterBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) handlePosterFileUpload('poster', file);
                      }}
                      className="hidden"
                    />
                  </label>
                  {seriesForm.poster && (
                    <img
                      src={seriesForm.poster}
                      alt="Poster preview"
                      className="h-12 w-9 rounded border border-white/15 object-cover"
                    />
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Sub / Dub Label
                </label>
                <input
                  type="text"
                  value={seriesForm.subDub}
                  onChange={(e) => setSeriesForm({ ...seriesForm, subDub: e.target.value })}
                  placeholder="SUB • DUB"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-[#7B2CFF] hover:text-white">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Upload Banner from PC</span>
                  <input
                    type="file"
                    accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.svg"
                    disabled={posterBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handlePosterFileUpload('banner', file);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Movie Video Provider, URL & Free / Premium Access Type */}
              {seriesForm.category === 'Movie' && (
                <>
                  <div className="sm:col-span-2 rounded-xl border border-white/10 bg-[#0B0F19]/80 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-200">
                        Movie Access Type
                      </label>
                      <div className="flex items-center gap-4 text-xs font-semibold">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-emerald-300">
                          <input
                            type="radio"
                            name="movieAccessType"
                            value="free"
                            checked={seriesForm.accessType === 'free'}
                            onChange={() => setSeriesForm({ ...seriesForm, accessType: 'free' })}
                            className="accent-emerald-400"
                          />
                          Free
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-300">
                          <input
                            type="radio"
                            name="movieAccessType"
                            value="premium"
                            checked={seriesForm.accessType === 'premium'}
                            onChange={() =>
                              setSeriesForm({ ...seriesForm, accessType: 'premium' })
                            }
                            className="accent-amber-400"
                          />
                          Premium
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                      <label className="text-xs font-bold text-slate-200">Video Provider</label>
                      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-blue-300">
                          <input
                            type="radio"
                            name="movieVideoProvider"
                            value="direct"
                            checked={seriesForm.videoProvider === 'direct'}
                            onChange={() =>
                              setSeriesForm({ ...seriesForm, videoProvider: 'direct' })
                            }
                            className="accent-[#2563EB]"
                          />
                          Direct Video
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-rose-300">
                          <input
                            type="radio"
                            name="movieVideoProvider"
                            value="youtube"
                            checked={seriesForm.videoProvider === 'youtube'}
                            onChange={() =>
                              setSeriesForm({ ...seriesForm, videoProvider: 'youtube' })
                            }
                            className="accent-rose-500"
                          />
                          YouTube
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-emerald-300">
                          <input
                            type="radio"
                            name="movieVideoProvider"
                            value="rumble"
                            checked={seriesForm.videoProvider === 'rumble'}
                            onChange={() =>
                              setSeriesForm({ ...seriesForm, videoProvider: 'rumble' })
                            }
                            className="accent-emerald-400"
                          />
                          Rumble
                        </label>
                      </div>
                    </div>

                    {seriesForm.videoProvider === 'youtube' ? (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-rose-300">
                          YouTube Video URL *
                        </label>
                        <input
                          type="text"
                          required
                          value={seriesForm.videoUrl}
                          onChange={(e) => {
                            const val = e.target.value;
                            const detected = detectProviderFromUrl(val);
                            setSeriesForm({
                              ...seriesForm,
                              videoProvider: detected || seriesForm.videoProvider,
                              videoUrl: val,
                            });
                          }}
                          placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                          className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                        />
                        {extractYouTubeVideoId(seriesForm.videoUrl) && (
                          <p className="text-[11px] text-emerald-400">
                            Detected YouTube ID: {extractYouTubeVideoId(seriesForm.videoUrl)}
                          </p>
                        )}
                      </div>
                    ) : seriesForm.videoProvider === 'rumble' ? (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-emerald-300">
                          Rumble Video URL *
                        </label>
                        <input
                          type="text"
                          required
                          value={seriesForm.videoUrl}
                          onChange={(e) => {
                            const val = e.target.value;
                            const detected = detectProviderFromUrl(val);
                            setSeriesForm({
                              ...seriesForm,
                              videoProvider: detected || seriesForm.videoProvider,
                              videoUrl: val,
                            });
                          }}
                          placeholder="https://rumble.com/xxxxxxxx-example-video.html"
                          className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-300">
                          Authorized Video URL *
                        </label>
                        <input
                          type="text"
                          required
                          value={seriesForm.sources[0]?.url || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            const detected = detectProviderFromUrl(val);
                            setSeriesForm({
                              ...seriesForm,
                              videoProvider: detected || 'direct',
                              videoUrl: val,
                              sources: [{ quality: '1080p', url: val }],
                            });
                          }}
                          placeholder="https://my-video-storage.example/video/movie.mp4 (or paste YouTube/Rumble URL)"
                          className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Description / Synopsis
                </label>
                <textarea
                  rows={3}
                  value={seriesForm.synopsis}
                  onChange={(e) => setSeriesForm({ ...seriesForm, synopsis: e.target.value })}
                  placeholder="Enter story description..."
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap gap-5 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={seriesForm.featured}
                    onChange={(e) => setSeriesForm({ ...seriesForm, featured: e.target.checked })}
                    className="rounded accent-[#7B2CFF]"
                  />
                  Featured Banner
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={seriesForm.trending}
                    onChange={(e) => setSeriesForm({ ...seriesForm, trending: e.target.checked })}
                    className="rounded accent-[#7B2CFF]"
                  />
                  Trending
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] px-5 py-2.5 text-sm font-bold text-white shadow-glow hover:brightness-110"
            >
              {editingSeriesId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editingSeriesId ? 'Save Changes' : `Save ${seriesForm.category}`}
            </button>
          </form>

          {/* Existing List for Current Tab */}
          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#101626] p-5">
            <h2 className="mb-4 font-display text-lg font-extrabold text-white">
              {activeTab === 'movies'
                ? `Movies (${filteredList.length})`
                : activeTab === 'donghua'
                  ? `Donghua (${filteredList.length})`
                  : `Anime (${filteredList.length})`}
            </h2>

            {loading ? (
              <div className="space-y-3">
                <div className="h-14 rounded-xl skeleton-shimmer" />
                <div className="h-14 rounded-xl skeleton-shimmer" />
              </div>
            ) : filteredList.length > 0 ? (
              <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                {filteredList.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#0B0F19]/80 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={item.poster || '/posters/placeholder.svg'}
                        alt={item.title}
                        onError={(e) => {
                          e.currentTarget.src = '/posters/placeholder.svg';
                        }}
                        className="h-12 w-9 shrink-0 rounded-lg object-cover bg-slate-800"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{item.title}</p>
                        <p className="text-xs text-slate-400">
                          {item.releaseYear} • {item.status}
                          {item.category === 'Movie' && ` • ${item.accessType?.toUpperCase()}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditSeries(item)}
                        aria-label={`Edit ${item.title}`}
                        className="rounded-lg bg-white/10 p-2 text-slate-200 hover:bg-[#7B2CFF] hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSeries(item)}
                        aria-label={`Delete ${item.title}`}
                        className="rounded-lg bg-rose-500/15 p-2 text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                No entries added in this category yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* EPISODES TAB */}
      {activeTab === 'episodes' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleEpisodeSubmit}
            className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#101626] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-white">
                {editingEpisodeId ? 'Edit Episode' : 'Add Episode'}
              </h2>
              {editingEpisodeId && (
                <button
                  type="button"
                  onClick={cancelEditEpisode}
                  className="text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Anime / Donghua
              </label>
              <select
                value={selectedAnimeId}
                onChange={(e) => setSelectedAnimeId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
              >
                {seriesOnly.length === 0 && <option value="">No Anime/Donghua yet</option>}
                {seriesOnly.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} ({item.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Episode #
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={episodeForm.episodeNumber}
                  onChange={(e) =>
                    setEpisodeForm({ ...episodeForm, episodeNumber: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-300">Duration</label>
                <input
                  type="text"
                  value={episodeForm.duration}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, duration: e.target.value })}
                  placeholder="24:00"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Episode Title
              </label>
              <input
                type="text"
                value={episodeForm.title}
                onChange={(e) => setEpisodeForm({ ...episodeForm, title: e.target.value })}
                placeholder={`Episode ${episodeForm.episodeNumber}`}
                className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
              />
            </div>

            {/* Free / Premium Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0F19]/80 px-4 py-3">
              <span className="text-xs font-bold text-slate-200">Access Type</span>
              <div className="flex items-center gap-5 text-xs font-bold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-emerald-300">
                  <input
                    type="radio"
                    name="episodeAccessType"
                    value="free"
                    checked={episodeForm.accessType === 'free'}
                    onChange={() => setEpisodeForm({ ...episodeForm, accessType: 'free' })}
                    className="accent-emerald-400"
                  />
                  Free
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-300">
                  <input
                    type="radio"
                    name="episodeAccessType"
                    value="premium"
                    checked={episodeForm.accessType === 'premium'}
                    onChange={() => setEpisodeForm({ ...episodeForm, accessType: 'premium' })}
                    className="accent-amber-400"
                  />
                  Premium
                </label>
              </div>
            </div>

            {/* Thumbnail URL + PC Upload */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Thumbnail URL (optional)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={episodeForm.thumbnail}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, thumbnail: e.target.value })}
                  placeholder="Optional thumbnail URL"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#7B2CFF]">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleEpisodeThumbUpload(f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Video Provider Selector (Direct Video vs YouTube vs Rumble) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0F19]/80 px-4 py-3">
              <span className="text-xs font-bold text-slate-200">Video Provider</span>
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-blue-300">
                  <input
                    type="radio"
                    name="episodeVideoProvider"
                    value="direct"
                    checked={episodeForm.videoProvider === 'direct'}
                    onChange={() => setEpisodeForm({ ...episodeForm, videoProvider: 'direct' })}
                    className="accent-[#2563EB]"
                  />
                  Direct Video
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-rose-300">
                  <input
                    type="radio"
                    name="episodeVideoProvider"
                    value="youtube"
                    checked={episodeForm.videoProvider === 'youtube'}
                    onChange={() => setEpisodeForm({ ...episodeForm, videoProvider: 'youtube' })}
                    className="accent-rose-500"
                  />
                  YouTube
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-emerald-300">
                  <input
                    type="radio"
                    name="episodeVideoProvider"
                    value="rumble"
                    checked={episodeForm.videoProvider === 'rumble'}
                    onChange={() => setEpisodeForm({ ...episodeForm, videoProvider: 'rumble' })}
                    className="accent-emerald-400"
                  />
                  Rumble
                </label>
              </div>
            </div>

            {/* Video Sources */}
            {episodeForm.videoProvider === 'youtube' ? (
              <div className="space-y-2 rounded-xl border border-rose-500/30 bg-[#0B0F19]/80 p-3.5">
                <label className="block text-xs font-semibold text-rose-300">
                  YouTube Video URL *
                </label>
                <input
                  required
                  type="text"
                  value={episodeForm.videoUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    const detected = detectProviderFromUrl(val);
                    setEpisodeForm({
                      ...episodeForm,
                      videoProvider: detected || episodeForm.videoProvider,
                      videoUrl: val,
                    });
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                  className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
                {extractYouTubeVideoId(episodeForm.videoUrl) ? (
                  <p className="text-[11px] font-medium text-emerald-400">
                    Detected YouTube Video ID: {extractYouTubeVideoId(episodeForm.videoUrl)}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Uses YouTube&apos;s official embedded player. Only embed videos permitted by the owner.
                  </p>
                )}
              </div>
            ) : episodeForm.videoProvider === 'rumble' ? (
              <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-[#0B0F19]/80 p-3.5">
                <label className="block text-xs font-semibold text-emerald-300">
                  Rumble Video URL *
                </label>
                <input
                  required
                  type="text"
                  value={episodeForm.videoUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    const detected = detectProviderFromUrl(val);
                    setEpisodeForm({
                      ...episodeForm,
                      videoProvider: detected || episodeForm.videoProvider,
                      videoUrl: val,
                    });
                  }}
                  placeholder="https://rumble.com/xxxxxxxx-example-video.html"
                  className="w-full rounded-xl border border-white/10 bg-[#101626] px-3 py-2 text-sm text-white outline-none focus:border-[#7B2CFF]"
                />
                <p className="text-[11px] text-slate-400">
                  Uses Rumble&apos;s official embedded player. Only use videos that allow embedding.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">
                    Authorized Video URL(s)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEpisodeForm((prev) => ({
                        ...prev,
                        sources: [...prev.sources, { quality: '720p', url: '' }],
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#B48BFF] hover:text-white"
                  >
                    <Plus className="h-3 w-3" />
                    Add Quality
                  </button>
                </div>

                {episodeForm.sources.map((src, idx) => {
                  const isUploadingThis = uploadState.idx === idx;
                  const isLocalUpload = String(src.url || '').startsWith('/uploads/videos/');
                  return (
                    <div
                      key={idx}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#0B0F19]/80 p-3"
                    >
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={src.quality}
                          onChange={(e) =>
                            setEpisodeForm((prev) => ({
                              ...prev,
                              sources: prev.sources.map((s, i) =>
                                i === idx ? { ...s, quality: e.target.value } : s
                              ),
                            }))
                          }
                          placeholder="1080p"
                          className="w-20 shrink-0 rounded-lg border border-white/10 bg-[#101626] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#7B2CFF]"
                        />
                        <input
                          required
                          type="text"
                          value={src.url}
                          onChange={(e) => {
                            const val = e.target.value;
                            const detected = idx === 0 ? detectProviderFromUrl(val) : null;
                            if (detected === 'youtube' || detected === 'rumble') {
                              setEpisodeForm((prev) => ({
                                ...prev,
                                videoProvider: detected,
                                videoUrl: val,
                              }));
                              showNotice(
                                'success',
                                `Auto-detected ${detected === 'youtube' ? 'YouTube' : 'Rumble'} provider from URL.`
                              );
                              return;
                            }
                            setEpisodeForm((prev) => ({
                              ...prev,
                              sources: prev.sources.map((s, i) =>
                                i === idx ? { ...s, url: val } : s
                              ),
                            }));
                          }}
                          placeholder="https://... (MP4, YouTube, or Rumble URL)"
                          className="w-full rounded-lg border border-white/10 bg-[#101626] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#7B2CFF]"
                        />
                        {episodeForm.sources.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodeForm((prev) => ({
                                ...prev,
                                sources: prev.sources.filter((_, i) => i !== idx),
                              }))
                            }
                            className="rounded-lg bg-rose-500/15 px-2 text-rose-300 hover:bg-rose-500 hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2563EB]/40 bg-[#2563EB]/15 px-3 py-1.5 text-[11px] font-semibold text-blue-300 hover:bg-[#2563EB]/30 hover:text-white">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{isUploadingThis ? 'Uploading...' : 'Upload Video from PC'}</span>
                          <input
                            type="file"
                            accept="video/*,.mp4,.webm,.mkv,.mov,.m4v,.ogg"
                            disabled={uploadState.idx !== null}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) handleEpisodeVideoUpload(idx, file);
                            }}
                            className="hidden"
                          />
                        </label>
                        {isLocalUpload && !isUploadingThis && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                            <HardDriveUpload className="h-3.5 w-3.5" />
                            Stored locally
                          </span>
                        )}
                      </div>

                      {isUploadingThis && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] text-slate-300">
                            <span className="truncate max-w-[200px]">{uploadState.fileName}</span>
                            <span>{uploadState.progress}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#7B2CFF] to-[#2563EB]"
                              style={{ width: `${uploadState.progress}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="submit"
              disabled={uploadState.idx !== null || !selectedAnimeId}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] py-2.5 text-sm font-bold text-white shadow-glow hover:brightness-110 disabled:opacity-50"
            >
              {editingEpisodeId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editingEpisodeId ? 'Update Episode' : 'Add Episode'}
            </button>
          </form>

          {/* Uploaded Episodes List */}
          <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#101626] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-white">
                Episodes ({episodes.length})
              </h2>
              {selectedAnime && (
                <Link
                  to={`/anime/${selectedAnime.id}`}
                  className="text-xs font-semibold text-[#B48BFF] hover:underline"
                >
                  Open {selectedAnime.title}
                </Link>
              )}
            </div>

            {episodes.length > 0 ? (
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                {episodes.map((ep) => (
                  <div
                    key={ep.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0B0F19]/80 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-white">
                          EP {ep.episodeNumber}: {ep.title}
                        </p>
                        {ep.accessType === 'premium' ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                            <Crown className="h-2.5 w-2.5" />
                            PREMIUM
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            FREE
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {ep.duration} •{' '}
                        {ep.videoProvider === 'youtube'
                          ? `YouTube (${ep.videoId || 'Embed'})`
                          : ep.videoProvider === 'rumble'
                            ? 'Rumble Embed'
                            : (ep.sources || []).map((s) => s.quality).join(' / ') || 'Direct'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditEpisode(ep)}
                        aria-label={`Edit Episode ${ep.episodeNumber}`}
                        className="rounded-lg bg-white/10 p-2 text-slate-200 hover:bg-[#7B2CFF] hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEpisode(ep)}
                        aria-label={`Delete Episode ${ep.episodeNumber}`}
                        className="rounded-lg bg-rose-500/15 p-2 text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                No episodes uploaded for this title yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* USERS & SUBSCRIPTIONS TAB */}
      {activeTab === 'users' && (
        <section className="rounded-2xl border border-white/10 bg-[#101626] p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Registered Users ({users.length})
              </h2>
              <p className="text-xs text-slate-400">
                Manage user Premium Subscription status stored in the User MongoDB database.
              </p>
            </div>
          </div>

          {users.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                    <th className="py-3 pr-4">Mobile Number</th>
                    <th className="py-3 pr-4">Name</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3 pr-4">Subscription</th>
                    <th className="py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-4 font-semibold text-white">{u.mobileNumber}</td>
                      <td className="py-3 pr-4 text-slate-300">{u.displayName}</td>
                      <td className="py-3 pr-4">
                        <span className="rounded bg-white/10 px-2 py-0.5 text-xs font-semibold text-blue-300">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        {u.premiumStatus ? (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                            <Crown className="h-3 w-3" />
                            Active Premium
                          </span>
                        ) : (
                          <span className="rounded bg-white/5 px-2.5 py-0.5 text-xs text-slate-400">
                            Free Plan
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleUserPremium(u)}
                            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                              u.premiumStatus
                                ? 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500 hover:text-white'
                                : 'bg-gradient-to-r from-[#7B2CFF] to-[#2563EB] text-white hover:brightness-110'
                            }`}
                          >
                            {u.premiumStatus ? 'Revoke Premium' : 'Grant Premium (30d)'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            title={`Delete ${u.mobileNumber}`}
                            aria-label={`Delete user ${u.mobileNumber}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
              No registered users yet.
            </p>
          )}
        </section>
      )}
    </main>
  );
}

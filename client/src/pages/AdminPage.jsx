import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Film,
  ImagePlus,
  LayoutGrid,
  Link2,
  ListVideo,
  PlusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Users,
  Video,
  Wand2,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'donghua', label: 'Donghua', icon: Tv },
  { id: 'episodes', label: 'Episodes', icon: ListVideo },
  { id: 'movies', label: 'Donghua Movies', icon: Film },
  { id: 'media', label: 'Media', icon: ImagePlus },
  { id: 'users', label: 'Users', icon: Users },
];

const EMPTY_DONGHUA_FORM = {
  title: '',
  altTitle: '',
  description: '',
  genres: 'Action, Fantasy, Cultivation',
  releaseYear: new Date().getFullYear(),
  rating: '8.5',
  totalEpisodes: 24,
  status: 'Ongoing',
  subDub: 'SUB • DUB',
  languages: 'Chinese, Tamil',
  poster: '',
  cover: '',
  banner: '',
  duration: '24m',
  featured: true,
  popular: true,
};

const EMPTY_MOVIE_FORM = {
  title: '',
  altTitle: '',
  description: '',
  genres: 'Action, Fantasy',
  releaseYear: new Date().getFullYear(),
  rating: '8.5',
  duration: '1h 45m',
  subDub: 'SUB • DUB',
  languages: 'Chinese, Tamil',
  poster: '',
  cover: '',
  banner: '',
  accessType: 'free',
  videoProvider: 'rumble',
  videoUrl: '',
  featured: false,
};

const EMPTY_EPISODE_FORM = {
  donghuaId: '',
  episodeNumber: 1,
  title: 'Episode 1',
  duration: '24:00',
  thumbnail: '',
  accessType: 'free',
  videoProvider: 'rumble',
  videoUrl: '',
};

function detectVideoUrlInfo(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return { provider: null, videoId: '', valid: false };

  try {
    const parsed = new URL(val);
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) {
        return { provider: 'youtube', videoId: id, valid: true };
      }
      return { provider: 'youtube', videoId: '', valid: false };
    }

    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      let id = '';
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v') || '';
      } else {
        const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
        id = match?.[1] || '';
      }
      return { provider: 'youtube', videoId: id, valid: Boolean(id) };
    }

    if (host === 'rumble.com' || host.endsWith('.rumble.com')) {
      const cleanPath = parsed.pathname.replace(/^\/+/, '');
      return { provider: 'rumble', videoId: '', valid: cleanPath.length > 0 };
    }
  } catch {
    return { provider: null, videoId: '', valid: false };
  }

  return { provider: null, videoId: '', valid: false };
}

function ImageUrlField({
  label,
  value,
  onChange,
  kind = 'poster',
  placeholder = 'https://... or upload to Cloud',
  onUploadFile,
}) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploadedUrl = await onUploadFile(file, kind);
      if (uploadedUrl) onChange(uploadedUrl);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-slate-300">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#38BDF8] focus:outline-none"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileSelect}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-[#141720] px-3 py-2 text-xs font-semibold text-[#38BDF8] transition hover:border-[#38BDF8]"
        >
          <Upload className="h-3.5 w-3.5" />
          {uploading ? 'Uploading...' : 'Upload'}
        </button>
      </div>
    </div>
  );
}

function VideoProviderField({ provider, onProviderChange, videoUrl, onUrlChange }) {
  const detected = useMemo(() => detectVideoUrlInfo(videoUrl), [videoUrl]);

  function handleUrlInput(nextUrl) {
    onUrlChange(nextUrl);
    const info = detectVideoUrlInfo(nextUrl);
    if (info.provider && info.provider !== provider) {
      onProviderChange(info.provider);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-[#050507] p-4">
      <div>
        <label className="mb-2 block text-xs font-semibold text-slate-300">Video Provider</label>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { id: 'rumble', label: 'Rumble' },
            { id: 'youtube', label: 'YouTube' },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onProviderChange(option.id)}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                provider === option.id
                  ? 'border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]'
                  : 'border-white/10 bg-[#0E1016] text-slate-300 hover:border-white/25'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full border ${
                  provider === option.id
                    ? 'border-[#F5B942] bg-[#F5B942]'
                    : 'border-slate-500 bg-transparent'
                }`}
              />
              {option.label}
            </button>
          ))}
        </div>
        {provider === 'direct' && (
          <p className="mt-2 text-[11px] text-[#38BDF8]">
            Currently using a legacy direct video path. Switch to Rumble or YouTube anytime.
          </p>
        )}
      </div>

      {provider !== 'direct' && (
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            {provider === 'youtube' ? 'YouTube Video URL *' : 'Rumble Video URL *'}
          </label>
          <input
            type="url"
            value={videoUrl}
            onChange={(e) => handleUrlInput(e.target.value)}
            placeholder={
              provider === 'youtube'
                ? 'https://www.youtube.com/watch?v=... or https://youtu.be/...'
                : 'https://rumble.com/...'
            }
            className="w-full rounded-xl border border-white/10 bg-[#0E1016] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-[#F5B942] focus:outline-none"
          />

          {videoUrl.trim() && (
            <div className="mt-2 text-[11px]">
              {detected.provider === 'youtube' && detected.valid && (
                <span className="text-emerald-400">
                  Detected YouTube Video ID: <strong>{detected.videoId}</strong>
                </span>
              )}
              {detected.provider === 'rumble' && detected.valid && (
                <span className="text-emerald-400">Valid Rumble video URL detected.</span>
              )}
              {!detected.valid && (
                <span className="text-amber-400">
                  Enter a full official {provider === 'youtube' ? 'YouTube' : 'Rumble'} video URL.
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminPage({ activeTab: initialTab = 'dashboard' }) {
  const { refreshBranding } = useAuth();
  const [tab, setTab] = useState(initialTab);
  const [stats, setStats] = useState(null);
  const [donghuaList, setDonghuaList] = useState([]);
  const [moviesList, setMoviesList] = useState([]);
  const [episodesList, setEpisodesList] = useState([]);
  const [mediaAssets, setMediaAssets] = useState([]);
  const [cloudinaryConfigured, setCloudinaryConfigured] = useState(false);
  const [usersList, setUsersList] = useState([]);

  const [donghuaForm, setDonghuaForm] = useState(EMPTY_DONGHUA_FORM);
  const [editingDonghuaId, setEditingDonghuaId] = useState(null);

  const [movieForm, setMovieForm] = useState(EMPTY_MOVIE_FORM);
  const [editingMovieId, setEditingMovieId] = useState(null);

  const [episodeForm, setEpisodeForm] = useState(EMPTY_EPISODE_FORM);
  const [editingEpisodeId, setEditingEpisodeId] = useState(null);

  const [externalMediaForm, setExternalMediaForm] = useState({
    label: '',
    kind: 'poster',
    url: '',
  });
  const [cloudMediaForm, setCloudMediaForm] = useState({
    label: '',
    kind: 'poster',
  });
  const cloudMediaFileRef = useRef(null);

  const [fetchingDetails, setFetchingDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const showNotice = useCallback((type, text) => {
    setNotice({ type, text });
  }, []);

  const refreshCoreData = useCallback(async () => {
    try {
      const [statsRes, donghuas, movies, mediaRes, users] = await Promise.all([
        api.getAdminStats(),
        api.getAdminDonghua(),
        api.getAdminMovies(),
        api.getAdminMedia(),
        api.getAdminUsers(),
      ]);
      setStats(statsRes);
      setDonghuaList(Array.isArray(donghuas) ? donghuas : []);
      setMoviesList(Array.isArray(movies) ? movies : []);
      setMediaAssets(Array.isArray(mediaRes?.assets) ? mediaRes.assets : []);
      setCloudinaryConfigured(Boolean(mediaRes?.cloudinaryConfigured));
      setUsersList(Array.isArray(users) ? users : []);

      setEpisodeForm((prev) => {
        if (prev.donghuaId || !Array.isArray(donghuas) || donghuas.length === 0) return prev;
        return { ...prev, donghuaId: donghuas[0]._id };
      });
    } catch (err) {
      showNotice('error', err.message || 'Failed to load admin data');
    }
  }, [showNotice]);

  useEffect(() => {
    refreshCoreData();
  }, [refreshCoreData]);

  useEffect(() => {
    if (!episodeForm.donghuaId) {
      setEpisodesList([]);
      return;
    }
    let ignore = false;
    api
      .getAdminEpisodes(episodeForm.donghuaId)
      .then((list) => {
        if (!ignore) setEpisodesList(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!ignore) setEpisodesList([]);
      });
    return () => {
      ignore = true;
    };
  }, [episodeForm.donghuaId]);

  async function handleCloudUploadHelper(file, kind = 'poster', label = '') {
    try {
      const uploaded = await api.uploadCloudImage(file, { kind, label: label || file.name });
      showNotice('success', 'Image uploaded to cloud storage.');
      refreshCoreData();
      if (kind === 'logo') refreshBranding();
      return uploaded.url;
    } catch (err) {
      showNotice('error', err.message || 'Cloud image upload failed');
      return '';
    }
  }

  async function handleFetchDetails(targetType) {
    const titleQuery = targetType === 'movie' ? movieForm.title : donghuaForm.title;
    if (!titleQuery.trim()) {
      showNotice('error', 'Enter a Donghua title first before fetching details.');
      return;
    }
    setFetchingDetails(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await api.lookupDonghuaDetails(titleQuery.trim());
      const match = res?.bestMatch;
      if (!match) {
        showNotice('error', 'No official Donghua metadata matched. Enter fields manually.');
        return;
      }

      if (targetType === 'movie') {
        setMovieForm((prev) => ({
          ...prev,
          title: match.title || prev.title,
          altTitle: match.altTitle || prev.altTitle,
          description: match.description || prev.description,
          releaseYear: match.releaseYear || prev.releaseYear,
          genres: match.genres?.length ? match.genres.join(', ') : prev.genres,
          rating: match.rating || prev.rating,
          poster: match.poster || prev.poster,
          cover: match.cover || match.poster || prev.cover,
          banner: match.banner || match.cover || prev.banner,
        }));
      } else {
        setDonghuaForm((prev) => ({
          ...prev,
          title: match.title || prev.title,
          altTitle: match.altTitle || prev.altTitle,
          description: match.description || prev.description,
          releaseYear: match.releaseYear || prev.releaseYear,
          genres: match.genres?.length ? match.genres.join(', ') : prev.genres,
          status: match.status === 'Completed' ? 'Completed' : 'Ongoing',
          totalEpisodes: match.totalEpisodes || prev.totalEpisodes,
          rating: match.rating || prev.rating,
          poster: match.poster || prev.poster,
          cover: match.cover || match.poster || prev.cover,
          banner: match.banner || match.cover || prev.banner,
        }));
      }

      showNotice('success', `Fetched official Donghua metadata for "${match.title}".`);
    } catch (err) {
      showNotice('error', err.message || 'Unable to fetch Donghua details');
    } finally {
      setFetchingDetails(false);
    }
  }

  /* ---------- Donghua CRUD ---------- */
  async function handleDonghuaSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const payload = {
        ...donghuaForm,
        releaseYear: Number(donghuaForm.releaseYear) || new Date().getFullYear(),
        rating: Number(donghuaForm.rating) || 8.0,
        totalEpisodes: Number(donghuaForm.totalEpisodes) || 0,
      };
      if (editingDonghuaId) {
        await api.updateDonghua(editingDonghuaId, payload);
        showNotice('success', `Updated Donghua "${payload.title}".`);
      } else {
        await api.createDonghua(payload);
        showNotice('success', `Created Donghua "${payload.title}".`);
      }
      setDonghuaForm(EMPTY_DONGHUA_FORM);
      setEditingDonghuaId(null);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save Donghua');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditDonghua(item) {
    setEditingDonghuaId(item.slug);
    setDonghuaForm({
      title: item.title || '',
      altTitle: item.altTitle || '',
      description: item.description || item.synopsis || '',
      genres: Array.isArray(item.genres) ? item.genres.join(', ') : '',
      releaseYear: item.releaseYear || new Date().getFullYear(),
      rating: item.rating || '8.0',
      totalEpisodes: item.totalEpisodes || 0,
      status: item.status || 'Ongoing',
      subDub: item.subDub || 'SUB • DUB',
      languages: Array.isArray(item.languages) ? item.languages.join(', ') : 'Chinese, Tamil',
      poster: item.poster || '',
      cover: item.cover || '',
      banner: item.banner || '',
      duration: item.duration || '24m',
      featured: Boolean(item.featured),
      popular: Boolean(item.popular),
    });
    setTab('donghua');
  }

  async function handleDeleteDonghua(item) {
    if (!window.confirm(`Delete "${item.title}" and all its episodes?`)) return;
    try {
      await api.deleteDonghua(item.slug);
      showNotice('success', `Deleted "${item.title}".`);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete Donghua');
    }
  }

  /* ---------- Episodes CRUD ---------- */
  async function handleEpisodeSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const payload = {
        donghuaId: episodeForm.donghuaId,
        episodeNumber: Number(episodeForm.episodeNumber),
        title: episodeForm.title,
        duration: episodeForm.duration,
        thumbnail: episodeForm.thumbnail,
        accessType: episodeForm.accessType,
        videoProvider: episodeForm.videoProvider,
        videoUrl: episodeForm.videoUrl,
      };
      if (editingEpisodeId) {
        await api.updateEpisode(editingEpisodeId, payload);
        showNotice('success', `Updated Episode ${payload.episodeNumber}.`);
      } else {
        await api.createEpisode(payload);
        showNotice('success', `Published Episode ${payload.episodeNumber}.`);
      }

      const nextEpNum = payload.episodeNumber + 1;
      setEditingEpisodeId(null);
      setEpisodeForm((prev) => ({
        ...EMPTY_EPISODE_FORM,
        donghuaId: prev.donghuaId,
        episodeNumber: nextEpNum,
        title: `Episode ${nextEpNum}`,
        videoProvider: prev.videoProvider === 'direct' ? 'rumble' : prev.videoProvider,
      }));
      const list = await api.getAdminEpisodes(episodeForm.donghuaId);
      setEpisodesList(Array.isArray(list) ? list : []);
      refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save Episode');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditEpisode(ep) {
    setEditingEpisodeId(ep.id);
    setEpisodeForm({
      donghuaId: ep.donghuaId,
      episodeNumber: ep.episodeNumber,
      title: ep.title,
      duration: ep.duration || '24:00',
      thumbnail: ep.thumbnail || '',
      accessType: ep.accessType || 'free',
      videoProvider: ep.videoProvider || 'rumble',
      videoUrl: ep.videoUrl || '',
    });
  }

  async function handleDeleteEpisode(ep) {
    if (!window.confirm(`Delete Episode ${ep.episodeNumber}?`)) return;
    try {
      await api.deleteEpisode(ep.id);
      showNotice('success', `Deleted Episode ${ep.episodeNumber}.`);
      const list = await api.getAdminEpisodes(episodeForm.donghuaId);
      setEpisodesList(Array.isArray(list) ? list : []);
      refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete Episode');
    }
  }

  /* ---------- Movies CRUD ---------- */
  async function handleMovieSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const payload = {
        ...movieForm,
        releaseYear: Number(movieForm.releaseYear) || new Date().getFullYear(),
        rating: Number(movieForm.rating) || 8.0,
      };
      if (editingMovieId) {
        await api.updateMovie(editingMovieId, payload);
        showNotice('success', `Updated Donghua Movie "${payload.title}".`);
      } else {
        await api.createMovie(payload);
        showNotice('success', `Published Donghua Movie "${payload.title}".`);
      }
      setMovieForm(EMPTY_MOVIE_FORM);
      setEditingMovieId(null);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save Donghua Movie');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditMovie(movie) {
    setEditingMovieId(movie.slug);
    setMovieForm({
      title: movie.title || '',
      altTitle: movie.altTitle || '',
      description: movie.description || movie.synopsis || '',
      genres: Array.isArray(movie.genres) ? movie.genres.join(', ') : '',
      releaseYear: movie.releaseYear || new Date().getFullYear(),
      rating: movie.rating || '8.0',
      duration: movie.duration || '1h 45m',
      subDub: movie.subDub || 'SUB • DUB',
      languages: Array.isArray(movie.languages) ? movie.languages.join(', ') : 'Chinese, Tamil',
      poster: movie.poster || '',
      cover: movie.cover || '',
      banner: movie.banner || '',
      accessType: movie.accessType || 'free',
      videoProvider: movie.videoProvider || 'rumble',
      videoUrl: movie.videoUrl || '',
      featured: Boolean(movie.featured),
    });
    setTab('movies');
  }

  async function handleDeleteMovie(movie) {
    if (!window.confirm(`Delete Donghua Movie "${movie.title}"?`)) return;
    try {
      await api.deleteMovie(movie.slug);
      showNotice('success', `Deleted "${movie.title}".`);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete Donghua Movie');
    }
  }

  /* ---------- Media Library ---------- */
  async function handleSaveExternalMedia(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.saveExternalMedia(externalMediaForm);
      const savedKind = externalMediaForm.kind;
      setExternalMediaForm({ label: '', kind: 'poster', url: '' });
      showNotice('success', 'External image URL saved to Media Library.');
      await refreshCoreData();
      if (savedKind === 'logo') await refreshBranding();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save external image URL');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloudMediaTabUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitting(true);
    await handleCloudUploadHelper(
      file,
      cloudMediaForm.kind,
      cloudMediaForm.label || file.name
    );
    setCloudMediaForm((prev) => ({ ...prev, label: '' }));
    e.target.value = '';
    setSubmitting(false);
  }

  async function handleDeleteMedia(asset) {
    if (!window.confirm(`Remove "${asset.label}" from Media Library?`)) return;
    try {
      await api.deleteMediaAsset(asset.id);
      await refreshCoreData();
      if (asset.kind === 'logo') await refreshBranding();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete media asset');
    }
  }

  /* ---------- Users ---------- */
  async function handleToggleUserPremium(user) {
    try {
      await api.updateUserSubscription(user.id, {
        premiumStatus: !user.premiumStatus,
        days: 30,
      });
      showNotice(
        'success',
        `${user.displayName} is now ${!user.premiumStatus ? 'Premium' : 'Free Plan'}.`
      );
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to update user subscription');
    }
  }

  async function handleDeleteUser(user) {
    if (!window.confirm(`Delete user "${user.displayName}" (${user.mobileNumber})?`)) return;
    try {
      await api.deleteAdminUser(user.id);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete user');
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Admin Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B942]/15 px-3 py-1 text-xs font-bold text-[#F5B942]">
            <ShieldCheck className="h-3.5 w-3.5" />
            DONGHUA TAMIL ADMIN PANEL
          </span>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-white sm:text-3xl">
            Content &amp; Streaming Management
          </h1>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#050507] p-1">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  tab === item.id
                    ? 'bg-gradient-to-r from-[#F5B942] to-[#38BDF8] text-[#050507]'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice.text && (
        <div
          className={`mb-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice.text}
        </div>
      )}

      {/* TAB: DASHBOARD */}
      {tab === 'dashboard' && (
        <section className="space-y-8">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { label: 'Donghua Series', value: stats?.totalDonghua ?? 0, accent: 'text-[#F5B942]' },
              { label: 'Total Episodes', value: stats?.totalEpisodes ?? 0, accent: 'text-[#38BDF8]' },
              { label: 'Donghua Movies', value: stats?.totalMovies ?? 0, accent: 'text-[#F5B942]' },
              { label: 'Registered Users', value: stats?.totalUsers ?? 0, accent: 'text-[#38BDF8]' },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-5"
              >
                <p className="text-xs font-semibold text-slate-400">{card.label}</p>
                <p className={`mt-2 font-display text-3xl font-extrabold ${card.accent}`}>
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6">
              <h2 className="font-display text-lg font-bold text-white">Quick Actions</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTab('donghua')}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#050507] p-3 text-xs font-bold text-white hover:border-[#F5B942]"
                >
                  <PlusCircle className="h-4 w-4 text-[#F5B942]" />
                  Add Donghua
                </button>
                <button
                  type="button"
                  onClick={() => setTab('episodes')}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#050507] p-3 text-xs font-bold text-white hover:border-[#38BDF8]"
                >
                  <Video className="h-4 w-4 text-[#38BDF8]" />
                  Add Episode
                </button>
                <button
                  type="button"
                  onClick={() => setTab('movies')}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#050507] p-3 text-xs font-bold text-white hover:border-[#F5B942]"
                >
                  <Film className="h-4 w-4 text-[#F5B942]" />
                  Add Donghua Movie
                </button>
                <button
                  type="button"
                  onClick={() => setTab('media')}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#050507] p-3 text-xs font-bold text-white hover:border-[#38BDF8]"
                >
                  <ImagePlus className="h-4 w-4 text-[#38BDF8]" />
                  Manage Images
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Cloud className="h-5 w-5 text-[#38BDF8]" />
                Cloud Storage &amp; Providers
              </h2>
              <div className="mt-4 space-y-2.5 text-xs text-slate-300">
                <p className="flex items-center justify-between rounded-xl bg-[#050507] px-3.5 py-2.5">
                  <span>Cloudinary Image Upload</span>
                  <span
                    className={`font-bold ${
                      cloudinaryConfigured ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {cloudinaryConfigured ? 'Connected' : 'Use Env Vars or External URL'}
                  </span>
                </p>
                <p className="flex items-center justify-between rounded-xl bg-[#050507] px-3.5 py-2.5">
                  <span>Supported Video Providers</span>
                  <span className="font-bold text-[#F5B942]">Rumble &amp; YouTube</span>
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB: DONGHUA */}
      {tab === 'donghua' && (
        <section className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleDonghuaSubmit}
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {editingDonghuaId ? 'Edit Donghua' : 'Add Donghua Series'}
              </h2>
              {editingDonghuaId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDonghuaId(null);
                    setDonghuaForm(EMPTY_DONGHUA_FORM);
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Donghua Title *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={donghuaForm.title}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, title: e.target.value })}
                  placeholder="e.g. Renegade Immortal"
                  className="flex-1 rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:border-[#F5B942] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={fetchingDetails}
                  onClick={() => handleFetchDetails('donghua')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/15 px-3 py-2 text-xs font-bold text-[#F5B942] transition hover:bg-[#F5B942]/25"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {fetchingDetails ? 'Fetching...' : 'Fetch Details'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Original / Alt Title
                </label>
                <input
                  type="text"
                  value={donghuaForm.altTitle}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, altTitle: e.target.value })}
                  placeholder="仙逆"
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Status</label>
                <select
                  value={donghuaForm.status}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, status: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:border-[#38BDF8] focus:outline-none"
                >
                  <option value="Ongoing">Ongoing</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Description
              </label>
              <textarea
                rows={3}
                value={donghuaForm.description}
                onChange={(e) => setDonghuaForm({ ...donghuaForm, description: e.target.value })}
                placeholder="Synopsis / storyline..."
                className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:border-[#38BDF8] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Year</label>
                <input
                  type="number"
                  value={donghuaForm.releaseYear}
                  onChange={(e) =>
                    setDonghuaForm({ ...donghuaForm, releaseYear: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Total EP
                </label>
                <input
                  type="number"
                  value={donghuaForm.totalEpisodes}
                  onChange={(e) =>
                    setDonghuaForm({ ...donghuaForm, totalEpisodes: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Rating</label>
                <input
                  type="number"
                  step="0.1"
                  value={donghuaForm.rating}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, rating: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Genres</label>
                <input
                  type="text"
                  value={donghuaForm.genres}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, genres: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Languages
                </label>
                <input
                  type="text"
                  value={donghuaForm.languages}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, languages: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <ImageUrlField
              label="Poster Image URL"
              value={donghuaForm.poster}
              onChange={(val) => setDonghuaForm({ ...donghuaForm, poster: val })}
              kind="poster"
              onUploadFile={handleCloudUploadHelper}
            />
            <ImageUrlField
              label="Cover Image URL"
              value={donghuaForm.cover}
              onChange={(val) => setDonghuaForm({ ...donghuaForm, cover: val })}
              kind="cover"
              onUploadFile={handleCloudUploadHelper}
            />
            <ImageUrlField
              label="Banner Image URL"
              value={donghuaForm.banner}
              onChange={(val) => setDonghuaForm({ ...donghuaForm, banner: val })}
              kind="banner"
              onUploadFile={handleCloudUploadHelper}
            />

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-300">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={donghuaForm.featured}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, featured: e.target.checked })}
                  className="accent-[#F5B942]"
                />
                Featured Hero
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={donghuaForm.popular}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, popular: e.target.checked })}
                  className="accent-[#38BDF8]"
                />
                Popular Donghua
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-3 text-xs font-extrabold text-[#050507] shadow-goldGlow transition hover:brightness-110 disabled:opacity-50"
            >
              {editingDonghuaId ? 'Update Donghua' : 'Save Donghua Series'}
            </button>
          </form>

          {/* Existing Donghua List */}
          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-display text-lg font-bold text-white">
              Published Donghua ({donghuaList.length})
            </h2>
            {donghuaList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-10 text-center text-sm text-slate-400">
                No Donghua available yet. Create one using the form on the left.
              </div>
            ) : (
              donghuaList.map((item) => (
                <div
                  key={item.slug}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <img
                      src={item.poster || '/posters/placeholder.svg'}
                      alt={item.title}
                      onError={(e) => {
                        e.currentTarget.src = '/posters/placeholder.svg';
                      }}
                      className="h-16 w-12 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold text-white">
                        {item.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {item.status} • {item.episodeCount} EP • {item.releaseYear}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEpisodeForm((prev) => ({ ...prev, donghuaId: item._id }));
                        setTab('episodes');
                      }}
                      className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-1.5 text-xs font-semibold text-[#38BDF8]"
                    >
                      Episodes
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditDonghua(item)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-[#F5B942]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDonghua(item)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB: EPISODES */}
      {tab === 'episodes' && (
        <section className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleEpisodeSubmit}
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {editingEpisodeId ? 'Edit Episode' : 'Add Donghua Episode'}
              </h2>
              {editingEpisodeId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEpisodeId(null);
                    setEpisodeForm((prev) => ({ ...EMPTY_EPISODE_FORM, donghuaId: prev.donghuaId }));
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Select Donghua *
              </label>
              <select
                required
                value={episodeForm.donghuaId}
                onChange={(e) => setEpisodeForm({ ...episodeForm, donghuaId: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2.5 text-xs text-white focus:border-[#F5B942] focus:outline-none"
              >
                <option value="">Choose a Donghua series...</option>
                {donghuaList.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.title} ({d.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Episode #
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={episodeForm.episodeNumber}
                  onChange={(e) =>
                    setEpisodeForm({
                      ...episodeForm,
                      episodeNumber: e.target.value,
                      title: editingEpisodeId ? episodeForm.title : `Episode ${e.target.value}`,
                    })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Duration
                </label>
                <input
                  type="text"
                  value={episodeForm.duration}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, duration: e.target.value })}
                  placeholder="24:00"
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Episode Title
              </label>
              <input
                type="text"
                required
                value={episodeForm.title}
                onChange={(e) => setEpisodeForm({ ...episodeForm, title: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Access Type
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {['free', 'premium'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setEpisodeForm({ ...episodeForm, accessType: type })}
                    className={`rounded-xl border py-2 text-xs font-bold capitalize transition ${
                      episodeForm.accessType === type
                        ? type === 'premium'
                          ? 'border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]'
                          : 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/10 bg-[#050507] text-slate-400'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <ImageUrlField
              label="Episode Thumbnail URL (optional)"
              value={episodeForm.thumbnail}
              onChange={(val) => setEpisodeForm({ ...episodeForm, thumbnail: val })}
              kind="thumbnail"
              onUploadFile={handleCloudUploadHelper}
            />

            <VideoProviderField
              provider={episodeForm.videoProvider}
              onProviderChange={(val) =>
                setEpisodeForm({ ...episodeForm, videoProvider: val })
              }
              videoUrl={episodeForm.videoUrl}
              onUrlChange={(val) => setEpisodeForm({ ...episodeForm, videoUrl: val })}
            />

            <button
              type="submit"
              disabled={submitting || !episodeForm.donghuaId}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-3 text-xs font-extrabold text-[#050507] shadow-goldGlow transition hover:brightness-110 disabled:opacity-50"
            >
              {editingEpisodeId ? 'Update Episode' : 'Publish Episode'}
            </button>
          </form>

          {/* Episodes List */}
          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-display text-lg font-bold text-white">
              Episodes ({episodesList.length})
            </h2>
            {episodesList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-10 text-center text-sm text-slate-400">
                No episodes added for this Donghua yet.
              </div>
            ) : (
              episodesList.map((ep) => (
                <div
                  key={ep.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#F5B942]/15 px-2 py-0.5 text-xs font-bold text-[#F5B942]">
                        EP {ep.episodeNumber}
                      </span>
                      <span className="rounded bg-[#38BDF8]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#38BDF8]">
                        {ep.videoProvider || 'youtube'}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          ep.accessType === 'premium'
                            ? 'bg-[#F5B942] text-[#050507]'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {ep.accessType}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-sm font-bold text-white">{ep.title}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/watch/${ep.donghuaSlug}/${ep.episodeNumber}`}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-[#38BDF8]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => startEditEpisode(ep)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-[#F5B942]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEpisode(ep)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB: DONGHUA MOVIES */}
      {tab === 'movies' && (
        <section className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleMovieSubmit}
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {editingMovieId ? 'Edit Donghua Movie' : 'Add Donghua Movie'}
              </h2>
              {editingMovieId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingMovieId(null);
                    setMovieForm(EMPTY_MOVIE_FORM);
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Movie Title *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={movieForm.title}
                  onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })}
                  placeholder="e.g. Battle Through the Heavens Movie"
                  className="flex-1 rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:border-[#F5B942] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={fetchingDetails}
                  onClick={() => handleFetchDetails('movie')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#F5B942]/40 bg-[#F5B942]/15 px-3 py-2 text-xs font-bold text-[#F5B942]"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {fetchingDetails ? 'Fetching...' : 'Fetch Details'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Description
              </label>
              <textarea
                rows={3}
                value={movieForm.description}
                onChange={(e) => setMovieForm({ ...movieForm, description: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Year</label>
                <input
                  type="number"
                  value={movieForm.releaseYear}
                  onChange={(e) => setMovieForm({ ...movieForm, releaseYear: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Duration
                </label>
                <input
                  type="text"
                  value={movieForm.duration}
                  onChange={(e) => setMovieForm({ ...movieForm, duration: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Rating</label>
                <input
                  type="number"
                  step="0.1"
                  value={movieForm.rating}
                  onChange={(e) => setMovieForm({ ...movieForm, rating: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <ImageUrlField
              label="Poster Image URL"
              value={movieForm.poster}
              onChange={(val) => setMovieForm({ ...movieForm, poster: val })}
              kind="poster"
              onUploadFile={handleCloudUploadHelper}
            />
            <ImageUrlField
              label="Cover Image URL"
              value={movieForm.cover}
              onChange={(val) => setMovieForm({ ...movieForm, cover: val })}
              kind="cover"
              onUploadFile={handleCloudUploadHelper}
            />
            <ImageUrlField
              label="Banner Image URL"
              value={movieForm.banner}
              onChange={(val) => setMovieForm({ ...movieForm, banner: val })}
              kind="banner"
              onUploadFile={handleCloudUploadHelper}
            />

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Access Type
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {['free', 'premium'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setMovieForm({ ...movieForm, accessType: type })}
                    className={`rounded-xl border py-2 text-xs font-bold capitalize transition ${
                      movieForm.accessType === type
                        ? type === 'premium'
                          ? 'border-[#F5B942] bg-[#F5B942]/15 text-[#F5B942]'
                          : 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/10 bg-[#050507] text-slate-400'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <VideoProviderField
              provider={movieForm.videoProvider}
              onProviderChange={(val) => setMovieForm({ ...movieForm, videoProvider: val })}
              videoUrl={movieForm.videoUrl}
              onUrlChange={(val) => setMovieForm({ ...movieForm, videoUrl: val })}
            />

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-3 text-xs font-extrabold text-[#050507] shadow-goldGlow transition hover:brightness-110 disabled:opacity-50"
            >
              {editingMovieId ? 'Update Donghua Movie' : 'Publish Donghua Movie'}
            </button>
          </form>

          {/* Movies List */}
          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-display text-lg font-bold text-white">
              Donghua Movies ({moviesList.length})
            </h2>
            {moviesList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-10 text-center text-sm text-slate-400">
                No Donghua Movies available yet.
              </div>
            ) : (
              moviesList.map((movie) => (
                <div
                  key={movie.slug}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <img
                      src={movie.poster || '/posters/placeholder.svg'}
                      alt={movie.title}
                      onError={(e) => {
                        e.currentTarget.src = '/posters/placeholder.svg';
                      }}
                      className="h-16 w-12 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold text-white">
                        {movie.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {movie.videoProvider?.toUpperCase()} • {movie.accessType?.toUpperCase()} •{' '}
                        {movie.duration}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/watch/movie/${movie.slug}`}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-[#38BDF8]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => startEditMovie(movie)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-[#F5B942]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMovie(movie)}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB: MEDIA */}
      {tab === 'media' && (
        <section className="space-y-8">
          <div className="grid gap-6 md:grid-cols-2">
            {/* Upload Image to Cloud Storage */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Cloud className="h-5 w-5 text-[#38BDF8]" />
                Upload Image to Cloud Storage
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Status:{' '}
                <strong
                  className={cloudinaryConfigured ? 'text-emerald-400' : 'text-amber-400'}
                >
                  {cloudinaryConfigured
                    ? 'Cloudinary Configured & Ready'
                    : 'Set CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET on server'}
                </strong>
              </p>

              <div className="mt-4 space-y-3">
                <input
                  type="text"
                  value={cloudMediaForm.label}
                  onChange={(e) =>
                    setCloudMediaForm({ ...cloudMediaForm, label: e.target.value })
                  }
                  placeholder="Optional label (e.g. Renegade Immortal Banner)"
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:outline-none"
                />
                <select
                  value={cloudMediaForm.kind}
                  onChange={(e) =>
                    setCloudMediaForm({ ...cloudMediaForm, kind: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="poster">Poster</option>
                  <option value="cover">Cover</option>
                  <option value="banner">Banner</option>
                  <option value="thumbnail">Thumbnail</option>
                  <option value="logo">Logo</option>
                </select>

                <input
                  ref={cloudMediaFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleCloudMediaTabUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => cloudMediaFileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5B942] to-[#38BDF8] py-2.5 text-xs font-extrabold text-[#050507]"
                >
                  <Upload className="h-4 w-4" />
                  Select &amp; Upload Image
                </button>
              </div>
            </div>

            {/* Save External Image URL */}
            <form
              onSubmit={handleSaveExternalMedia}
              className="rounded-2xl border border-white/[0.08] bg-[#0E1016] p-6"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Link2 className="h-5 w-5 text-[#F5B942]" />
                Add External Image URL
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Save authorized external HTTPS image links (posters, banners, covers) without
                storing files on Vercel local disk.
              </p>

              <div className="mt-4 space-y-3">
                <input
                  type="text"
                  value={externalMediaForm.label}
                  onChange={(e) =>
                    setExternalMediaForm({ ...externalMediaForm, label: e.target.value })
                  }
                  placeholder="Label (e.g. Soul Land Cover or Brand Logo)"
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:outline-none"
                />
                <select
                  value={externalMediaForm.kind}
                  onChange={(e) =>
                    setExternalMediaForm({ ...externalMediaForm, kind: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="poster">Poster</option>
                  <option value="cover">Cover</option>
                  <option value="banner">Banner</option>
                  <option value="thumbnail">Thumbnail</option>
                  <option value="logo">Site &amp; Player Logo</option>
                </select>
                <input
                  type="url"
                  required
                  value={externalMediaForm.url}
                  onChange={(e) =>
                    setExternalMediaForm({ ...externalMediaForm, url: e.target.value })
                  }
                  placeholder="https://..."
                  className="w-full rounded-xl border border-white/10 bg-[#050507] px-3.5 py-2 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#F5B942]/50 bg-[#F5B942]/15 py-2.5 text-xs font-extrabold text-[#F5B942] hover:bg-[#F5B942]/25"
                >
                  Save External URL
                </button>
              </div>
            </form>
          </div>

          {/* Saved Media Grid */}
          <div>
            <h2 className="mb-4 font-display text-lg font-bold text-white">
              Saved Media Library ({mediaAssets.length})
            </h2>
            {mediaAssets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-10 text-center text-sm text-slate-400">
                No uploaded or external media assets yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {mediaAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E1016]"
                  >
                    <img
                      src={asset.url}
                      alt={asset.label}
                      onError={(e) => {
                        e.currentTarget.src = '/posters/placeholder.svg';
                      }}
                      className="aspect-[3/4] w-full object-cover"
                    />
                    <div className="p-3">
                      <p className="truncate text-xs font-bold text-white">{asset.label}</p>
                      <p className="mt-0.5 text-[10px] uppercase text-[#38BDF8]">
                        {asset.kind} • {asset.provider}
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(asset.url);
                            showNotice('success', 'Copied image URL to clipboard.');
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#050507] py-1.5 text-[11px] font-semibold text-slate-200 hover:border-[#F5B942]"
                        >
                          <Copy className="h-3 w-3" />
                          Copy URL
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMedia(asset)}
                          className="rounded-lg border border-white/10 bg-[#050507] px-2 py-1.5 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB: USERS */}
      {tab === 'users' && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold text-white">
            Registered Users ({usersList.length})
          </h2>
          {usersList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1016] p-10 text-center text-sm text-slate-400">
              No registered users yet.
            </div>
          ) : (
            <div className="grid gap-3">
              {usersList.map((user) => (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0E1016] p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {user.displayName}
                      </span>
                      {user.premiumStatus ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F5B942] px-2.5 py-0.5 text-[10px] font-extrabold text-[#050507]">
                          <Crown className="h-2.5 w-2.5" />
                          PREMIUM
                        </span>
                      ) : (
                        <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-slate-400">
                          FREE PLAN
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">Mobile: {user.mobileNumber}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleUserPremium(user)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                        user.premiumStatus
                          ? 'border border-white/15 bg-white/5 text-slate-200 hover:border-rose-400'
                          : 'bg-gradient-to-r from-[#F5B942] to-[#38BDF8] text-[#050507]'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {user.premiumStatus ? 'Revoke Premium' : 'Grant 30d Premium'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(user)}
                      className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

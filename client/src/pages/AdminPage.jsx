import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Sun, Moon, Monitor,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Coins,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  Film,
  ImagePlus,
  Link2,
  ListVideo,
  LogOut,
  Menu,
  PlusCircle,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Tv,
  Upload,
  Users,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import './admin.css';
import { useAuth } from '../context/AuthContext';
import AdminDashboardTab from '../components/AdminDashboardTab';
import AdminUserDetailView from '../components/AdminUserDetailView';
import AdminPaymentsTab from '../components/AdminPaymentsTab';
import AdminSecurityLogsTab from '../components/AdminSecurityLogsTab';
import AdminAnalyticsTopViewsTab from '../components/AdminAnalyticsTopViewsTab';
import AdminArtistsRbacTab from '../components/AdminArtistsRbacTab';
import AdminPerformanceTab from '../components/AdminPerformanceTab';
import AdminCoinPlansTab from '../components/AdminCoinPlansTab';
import AdminRewardProvidersTab from '../components/AdminRewardProvidersTab';
import GoogleDrivePlayer, { extractGoogleDriveFileId } from '../components/GoogleDrivePlayer';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3, group: 'Dashboard' },
  { id: 'analytics', label: 'Top Views & Analytics', icon: TrendingUp, group: 'Dashboard' },
  { id: 'performance', label: 'Server Performance', icon: TrendingUp, group: 'Dashboard' },
  { id: 'donghua', label: 'Donghua Series', icon: Tv, group: 'Content Management' },
  { id: 'episodes', label: 'Episodes', icon: ListVideo, group: 'Content Management' },
  { id: 'movies', label: 'Donghua Movies', icon: Film, group: 'Content Management' },
  { id: 'media', label: 'Media & Branding', icon: ImagePlus, group: 'Content Management' },
  { id: 'artists', label: 'Artists & Approval', icon: Sparkles, group: 'Users & Finance' },
  { id: 'users', label: 'Users & Wallets', icon: Users, group: 'Users & Finance' },
  { id: 'plans', label: 'Coin & Subscription Plans', icon: Coins, group: 'Users & Finance' },
  { id: 'rewards', label: 'Silver Coin Rewards', icon: Sparkles, group: 'Users & Finance' },
  { id: 'payments', label: 'Payments & Ads', icon: CreditCard, group: 'Users & Finance' },
  { id: 'staff', label: 'Staff & RBAC', icon: Shield, group: 'System & Security' },
  { id: 'security', label: 'Security Logs', icon: ShieldCheck, group: 'System & Security' },
];

const SIDEBAR_GROUPS = ['Dashboard', 'Content Management', 'Users & Finance', 'System & Security'];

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
  thumbnailImage: '',
  bannerImage: '',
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
  thumbnailImage: '',
  bannerImage: '',
  accessType: 'free',
  coinType: 'gold',
  coinPrice: 10,
  videoProvider: 'rumble',
  videoUrl: '',
  featured: false,
};

const EMPTY_MOVIE_PART_FORM = {
  movieId: '',
  partNumber: 1,
  title: 'Part 01',
  duration: '25m',
  accessType: 'free',
  coinType: 'gold',
  coinPrice: 10,
  videoProvider: 'rumble',
  videoUrl: '',
};

function createEmptyBulkPart(partNumber) {
  const num = Math.max(1, Math.floor(Number(partNumber) || 1));
  return {
    key: `${Date.now()}-${num}-${Math.random().toString(36).slice(2, 7)}`,
    partNumber: num,
    title: `Part ${String(num).padStart(2, '0')}`,
    duration: '',
    accessType: 'free',
    coinType: 'gold',
    coinPrice: 10,
    videoProvider: 'rumble',
    videoUrl: '',
    collapsed: false,
  };
}

function hasUnsavedBulkPartData(part) {
  if (!part) return false;
  return Boolean(
    String(part.videoUrl || '').trim() ||
      String(part.duration || '').trim() ||
      part.accessType === 'premium'
  );
}

const EMPTY_EPISODE_FORM = {
  donghuaId: '',
  episodeNumber: 1,
  title: 'Episode 1',
  duration: '24:00',
  thumbnail: '',
  accessType: 'free',
  coinType: 'gold',
  coinPrice: 10,
  videoProvider: 'rumble',
  videoUrl: '',
};

function detectVideoUrlInfo(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return { provider: null, videoId: '', valid: false };

  if (val.startsWith('/api/media/stream/')) {
    return { provider: 'direct', videoId: val.split('/').pop() || '', valid: true };
  }

  try {
    const parsed = new URL(val);
    const host = parsed.hostname.toLowerCase();

    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const hasId = Boolean(
        parsed.searchParams.get('id') || parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)
      );
      return { provider: 'direct', videoId: '', valid: hasId };
    }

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
  helperText = '',
  value,
  onChange,
  kind = 'thumbnail',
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
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-[#CBD5E8]">{label}</label>
        {helperText && <span className="text-[10px] text-[#8496B8]">{helperText}</span>}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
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
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 px-3 py-2 text-xs font-semibold text-[#6DA2FF] transition hover:bg-[#1558C9] hover:text-white"
        >
          <Upload className="h-3.5 w-3.5" />
          {uploading ? 'Uploading...' : value ? 'Replace' : 'Upload'}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Remove image"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {value && (
        <div className="overflow-hidden rounded-xl border border-[#1C2640] bg-[#030407] p-1.5">
          <img
            src={value}
            alt={label}
            className={
              kind === 'banner'
                ? 'h-24 w-full rounded-lg object-cover'
                : 'h-24 w-16 rounded-lg object-cover'
            }
          />
        </div>
      )}
    </div>
  );
}

function VideoProviderField({
  provider,
  onProviderChange,
  videoUrl,
  onUrlChange,
  uploadKind = 'video',
  onUploadVideo,
}) {
  const detected = useMemo(() => detectVideoUrlInfo(videoUrl), [videoUrl]);
  const videoFileRef = useRef(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showDrivePreview, setShowDrivePreview] = useState(false);
  const extractedDriveId = useMemo(() => extractGoogleDriveFileId(videoUrl), [videoUrl]);

  function handleUrlInput(nextUrl) {
    onUrlChange(nextUrl);
    const info = detectVideoUrlInfo(nextUrl);
    if (info.provider && info.provider !== provider) {
      onProviderChange(info.provider);
    }
  }

  async function handleVideoFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file || !onUploadVideo) return;
    setUploadingVideo(true);
    setUploadProgress(5);
    try {
      const uploadedUrl = await onUploadVideo(file, uploadKind, (pct) => setUploadProgress(pct));
      if (uploadedUrl) {
        onProviderChange('direct');
        onUrlChange(uploadedUrl);
      }
    } finally {
      setUploadingVideo(false);
      setUploadProgress(0);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-[#1558C9]/35 bg-[#111624] p-4">
      <div>
        <label className="mb-2 block text-xs font-semibold text-[#CBD5E8]">Video Provider</label>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'rumble', label: 'Rumble' },
            { id: 'youtube', label: 'YouTube' },
            { id: 'direct', label: 'Google Drive' },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onProviderChange(option.id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-xs font-bold transition ${
                provider === option.id
                  ? 'border-[#1558C9] bg-[#1558C9] text-white shadow-sm'
                  : 'border-[#1558C9]/35 bg-[#0B0E17] text-[#CBD5E8] hover:border-[#1558C9]'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full border ${
                  provider === option.id
                    ? 'border-white bg-white'
                    : 'border-slate-400 bg-transparent'
                }`}
              />
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {provider === 'direct' ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-[#CBD5E8]">
              Google Drive Video File or Stream URL *
            </label>
            {onUploadVideo && (
              <>
                <input
                  ref={videoFileRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-matroska,video/ogg"
                  onChange={handleVideoFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingVideo}
                  onClick={() => videoFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-3 py-1.5 text-[11px] font-extrabold text-[#030407] transition hover:brightness-95 disabled:opacity-60"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingVideo
                    ? `Uploading ${uploadProgress}%...`
                    : `Upload ${uploadKind === 'movie' ? 'Movie' : 'Video'} to Google Drive`}
                </button>
              </>
            )}
          </div>

          {uploadingVideo && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1C2640]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#1558C9] to-[#D4FF24] transition-all duration-300"
                style={{ width: `${Math.max(8, uploadProgress)}%` }}
              />
            </div>
          )}

          <input
            type="text"
            value={videoUrl}
            onChange={(e) => handleUrlInput(e.target.value)}
            placeholder="/api/media/stream/... or https://drive.google.com/file/d/.../view"
            className="w-full rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] px-3.5 py-2.5 text-xs text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none"
          />

          {videoUrl.trim() && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-emerald-400">
                  {extractedDriveId
                    ? `Drive File ID: ${extractedDriveId} (External & Connected Drive supported)`
                    : 'Google Drive video stream ready for playback & seeking.'}
                </p>
                {extractedDriveId && !videoUrl.startsWith('/api/media/stream/') && (
                  <button
                    type="button"
                    onClick={() => setShowDrivePreview((v) => !v)}
                    className="rounded-lg border border-[#1558C9] bg-[#1558C9]/20 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1558C9]/40"
                  >
                    {showDrivePreview ? 'Hide Preview' : 'Test Playback'}
                  </button>
                )}
              </div>
              {showDrivePreview && extractedDriveId && (
                <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#1C2640] bg-black">
                  <GoogleDrivePlayer videoId={extractedDriveId} videoUrl={videoUrl} title="Drive Test Preview" />
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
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
            className="w-full rounded-2xl border border-[#1558C9]/35 bg-[#0B0E17] px-3.5 py-2.5 text-xs text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:outline-none"
          />

          {videoUrl.trim() && (
            <div className="mt-2 text-[11px]">
              {detected.provider === 'youtube' && detected.valid && (
                <span className="font-medium text-emerald-400">
                  Detected YouTube Video ID: <strong>{detected.videoId}</strong>
                </span>
              )}
              {detected.provider === 'rumble' && detected.valid && (
                <span className="font-medium text-emerald-400">Valid Rumble video URL detected.</span>
              )}
              {!detected.valid && (
                <span className="font-medium text-[#D4FF24]">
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
  const { account, logout, refreshBranding } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const [menuQuery, setMenuQuery] = useState('');
  const menuItems = TABS.filter(item =>
    (item.label + ' ' + item.group).toLowerCase().includes(menuQuery.trim().toLowerCase())
  );
  const ThemeIcon = theme === 'system' ? Monitor : theme === 'light' ? Sun : Moon;
  useEffect(() => {
    window.scrollTo(0, 0);
    setMenuQuery('');
    setMobileMenuOpen(false);
  }, [tab]);
  const localVideo = useRef(null);
  const [donghuaList, setDonghuaList] = useState([]);
  const [moviesList, setMoviesList] = useState([]);
  const [episodesList, setEpisodesList] = useState([]);
  const [mediaAssets, setMediaAssets] = useState([]);
  const [googleDriveConfigured, setGoogleDriveConfigured] = useState(false);
  const [cloudinaryConfigured, setCloudinaryConfigured] = useState(false);
  const [usersList, setUsersList] = useState([]);

  const [donghuaForm, setDonghuaForm] = useState(EMPTY_DONGHUA_FORM);
  const [editingDonghuaId, setEditingDonghuaId] = useState(null);

  const [movieForm, setMovieForm] = useState(EMPTY_MOVIE_FORM);
  const [editingMovieId, setEditingMovieId] = useState(null);
  const [showPlaylistForm, setShowPlaylistForm] = useState(false);
  const [moviePartsList, setMoviePartsList] = useState([]);
  const [moviePartForm, setMoviePartForm] = useState(EMPTY_MOVIE_PART_FORM);
  const [editingPartId, setEditingPartId] = useState(null);
  const [showAddPartForm, setShowAddPartForm] = useState(false);
  const [totalPartsCount, setTotalPartsCount] = useState(1);
  const [bulkMovieParts, setBulkMovieParts] = useState(() => [createEmptyBulkPart(1)]);
  const [loadingMovieParts, setLoadingMovieParts] = useState(false);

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
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [loadingUserDetail, setLoadingUserDetail] = useState(false);
  const [adminCoinActivity, setAdminCoinActivity] = useState([]);
  const [notice, setNotice] = useState({ type: '', text: '' });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const showNotice = useCallback((type, text) => {
    setNotice({ type, text });
  }, []);

  const activeTab = useRef(tab);
  activeTab.current = tab;
  const refreshCoreData = useCallback(async () => {
    try {
      // Only request records displayed by this tab. The dashboard fetches its own summary.
      const [donghuas, movies, mediaRes, users, activity] = await Promise.all([
        ['donghua','episodes'].includes(tab) ? api.getAdminDonghua() : [],
        tab === 'movies' ? api.getAdminMovies() : [],
        tab === 'media' ? api.getAdminMedia() : null,
        tab === 'users' ? api.getAdminUsers() : [],
        tab === 'users' ? api.getAdminCoinActivity().catch(() => []) : [],
      ]);
      if (activeTab.current !== tab) return;
      setDonghuaList(Array.isArray(donghuas) ? donghuas : []);
      setMoviesList(Array.isArray(movies) ? movies : []);
      setMediaAssets(Array.isArray(mediaRes?.assets) ? mediaRes.assets : []);
      setGoogleDriveConfigured(Boolean(mediaRes?.googleDriveConfigured));
      setCloudinaryConfigured(Boolean(mediaRes?.cloudinaryConfigured));
      setUsersList(Array.isArray(users) ? users : []);
      setAdminCoinActivity(Array.isArray(activity) ? activity : []);

      setEpisodeForm((prev) => {
        if (prev.donghuaId || !Array.isArray(donghuas) || donghuas.length === 0) return prev;
        return { ...prev, donghuaId: donghuas[0]._id };
      });
    } catch (err) {
      showNotice('error', err.message || 'Failed to load admin data');
    }
  }, [showNotice, tab]);

  useEffect(() => {
    refreshCoreData();
  }, [refreshCoreData]);

  useEffect(() => {
    if (tab !== 'episodes' || !episodeForm.donghuaId) {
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
  }, [episodeForm.donghuaId, tab]);

  async function handleCloudUploadHelper(file, kind = 'poster', label = '') {
    try {
      const uploaded = await api.uploadCloudImage(file, { kind, label: label || file.name });
      showNotice('success', 'File uploaded to Google Drive storage.');
      refreshCoreData();
      if (kind === 'logo') refreshBranding({ force: true });
      return uploaded.url;
    } catch (err) {
      showNotice('error', err.message || 'Google Drive upload failed');
      return '';
    }
  }

  async function handleDriveVideoUpload(file, kind = 'video', onProgress) {
    try {
      const uploaded = await api.uploadDriveVideo(file, {
        kind,
        label: file.name,
        onProgress,
      });
      showNotice(
        'success',
        `${kind === 'movie' ? 'Donghua Movie' : 'Donghua Video'} uploaded to Google Drive.`
      );
      if (tab === 'episodes') localVideo.current = { url: uploaded.url, file };
      if (tab === 'media') refreshCoreData();
      return uploaded.url;
    } catch (err) {
      showNotice('error', err.message || 'Google Drive video upload failed');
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
      thumbnailImage: item.thumbnailImage || item.poster || item.cover || '',
      bannerImage: item.bannerImage || item.banner || '',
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

  const [conversion, setConversion] = useState('');
  const conversionRef = useRef(null);
  useEffect(() => {
    if (tab !== 'episodes' || localVideo.current?.url !== episodeForm.videoUrl) localVideo.current = null;
  }, [tab, episodeForm.videoUrl]);
  useEffect(() => () => conversionRef.current?.abort(), []);
  useEffect(() => {
    if (!conversion) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [Boolean(conversion)]);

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
        coinType: episodeForm.coinType === 'silver' ? 'silver' : 'gold',
        coinPrice:
          episodeForm.accessType === 'premium'
            ? Math.max(1, Math.floor(Number(episodeForm.coinPrice) || 10))
            : 0,
        videoProvider: episodeForm.videoProvider,
        videoUrl: episodeForm.videoUrl,
      };
      if (payload.videoProvider === 'direct' && extractGoogleDriveFileId(payload.videoUrl)) {
        payload.queueDrive = Boolean(episodeForm.queueDrive);
        if (editingEpisodeId) payload.expectedDriveSources = episodeForm.originalSources;
        payload.sources = [{ quality: 'Original', url: payload.videoUrl }];
        const existing = { ...episodeForm.variants };
        if (episodeForm.encodeHere && !payload.queueDrive) {
          const controller = new AbortController();
          conversionRef.current = controller;
          setConversion('Loading encoder…');
          const id = extractGoogleDriveFileId(payload.videoUrl);
          const key = new URL(payload.videoUrl, location.origin).searchParams.get('resourcekey');
          const {generate} = await import('../utils/driveEncode');
          await generate({
            localFile: localVideo.current?.url === payload.videoUrl ? localVideo.current.file : null,
            url: '/api/media/stream/' + id + (key ? '?resourcekey=' + encodeURIComponent(key) : ''),
            existing, report: setConversion, signal: controller.signal,
            save: async (quality, file) => {
              const report = n => setConversion('Uploading ' + quality + ' · ' + n + '%');
              report(0);
              const uploaded = await api.uploadDriveVideo(file, {
                kind:'video', label: payload.title + ' ' + quality, onProgress: report,
              });
              if (!extractGoogleDriveFileId(uploaded.url)) throw Error('Missing Drive upload URL');
              existing[quality] = uploaded.url;
              setEpisodeForm(prev => ({...prev, variants:{...existing}}));
            },
          });
          controller.signal.throwIfAborted();
          setConversion('Saving episode…');
        }
        for (const [quality, url] of Object.entries(existing)) {
          if (url.trim()) payload.sources.push({ quality, url: url.trim() });
        }
      }
      if (editingEpisodeId) {
        await api.updateEpisode(editingEpisodeId, payload);
        showNotice('success', `Updated Episode ${payload.episodeNumber}.`);
      } else {
        await api.createEpisode(payload);
        showNotice('success', `Published Episode ${payload.episodeNumber}.`);
      }

      localVideo.current = null;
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
      showNotice('error', conversionRef.current?.signal.aborted ? 'Conversion cancelled. Episode not saved.' :
        err.message || String(err || 'Failed to save Episode'));
    } finally {
      conversionRef.current = null;
      setConversion('');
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
      coinType: ep.coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: ep.coinPrice || 10,
      videoProvider: ep.videoProvider || 'rumble',
      videoUrl: ep.videoUrl || '',
      originalSources: ep.sources || [],

      variants: Object.fromEntries((ep.sources || []).filter(s =>
        ['360p','480p','720p','1080p'].includes(s.quality) &&
        extractGoogleDriveFileId(s.url) !== extractGoogleDriveFileId(ep.videoUrl)
      ).map(s => [s.quality, s.url])),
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

  async function handleMovieSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const payload = {
        ...movieForm,
        releaseYear: Number(movieForm.releaseYear) || new Date().getFullYear(),
        rating: Number(movieForm.rating) || 8.0,
        coinType: movieForm.coinType === 'silver' ? 'silver' : 'gold',
        coinPrice:
          movieForm.accessType === 'premium'
            ? Math.max(1, Math.floor(Number(movieForm.coinPrice) || 10))
            : 0,
      };
      if (editingMovieId) {
        await api.updateMovie(editingMovieId, payload);
        showNotice('success', `Updated Movie Playlist "${payload.title}".`);
      } else {
        const createdMovie = await api.createMovie(payload);
        showNotice('success', `Created Movie Playlist "${payload.title}".`);
        if (createdMovie?.slug) {
          loadMovieParts(createdMovie.slug);
        }
      }
      setMovieForm(EMPTY_MOVIE_FORM);
      setEditingMovieId(null);
      setShowPlaylistForm(false);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save Donghua Movie');
    } finally {
      setSubmitting(false);
    }
  }

  async function loadMovieParts(movieId) {
    if (!movieId) {
      setMoviePartsList([]);
      return;
    }
    setLoadingMovieParts(true);
    try {
      const list = await api.getAdminMovieParts(movieId);
      const parts = Array.isArray(list) ? list : [];
      setMoviePartsList(parts);
      const nextNum = parts.length > 0 ? Math.max(...parts.map((p) => p.partNumber || 0)) + 1 : 1;
      setMoviePartForm((prev) => ({
        ...prev,
        movieId,
        partNumber: nextNum,
        title: `Part ${String(nextNum).padStart(2, '0')}`,
      }));
      setTotalPartsCount(1);
      setBulkMovieParts([createEmptyBulkPart(nextNum)]);
    } catch (err) {
      showNotice('error', err.message || 'Failed to load movie parts');
    } finally {
      setLoadingMovieParts(false);
    }
  }

  function handleTotalPartsCountChange(rawValue) {
    const parsed = Math.floor(Number(rawValue));
    const nextCount = Math.max(1, Math.min(100, Number.isFinite(parsed) && parsed > 0 ? parsed : 1));
    if (nextCount === bulkMovieParts.length) {
      setTotalPartsCount(nextCount);
      return;
    }
    if (nextCount > bulkMovieParts.length) {
      const savedMax =
        moviePartsList.length > 0 ? Math.max(...moviePartsList.map((p) => p.partNumber || 0)) : 0;
      const bulkMax =
        bulkMovieParts.length > 0
          ? Math.max(...bulkMovieParts.map((p) => Number(p.partNumber) || 0))
          : 0;
      let nextNum = Math.max(savedMax, bulkMax) + 1;
      const additions = [];
      for (let i = bulkMovieParts.length; i < nextCount; i++) {
        additions.push(createEmptyBulkPart(nextNum));
        nextNum += 1;
      }
      setBulkMovieParts((prev) => [...prev, ...additions]);
      setTotalPartsCount(nextCount);
      return;
    }
    const removed = bulkMovieParts.slice(nextCount);
    if (
      removed.some(hasUnsavedBulkPartData) &&
      !window.confirm(
        `Removing ${removed.length} part section(s) will discard unsaved inputs. Continue?`
      )
    ) {
      return;
    }
    setBulkMovieParts((prev) => prev.slice(0, nextCount));
    setTotalPartsCount(nextCount);
  }

  function handleAddAnotherBulkPart() {
    const savedMax =
      moviePartsList.length > 0 ? Math.max(...moviePartsList.map((p) => p.partNumber || 0)) : 0;
    const bulkMax =
      bulkMovieParts.length > 0
        ? Math.max(...bulkMovieParts.map((p) => Number(p.partNumber) || 0))
        : 0;
    const nextNum = Math.max(savedMax, bulkMax) + 1;
    setBulkMovieParts((prev) => {
      const next = [...prev, createEmptyBulkPart(nextNum)];
      setTotalPartsCount(next.length);
      return next;
    });
  }

  function handleRemoveBulkPart(index) {
    if (bulkMovieParts.length <= 1) return;
    const target = bulkMovieParts[index];
    if (
      hasUnsavedBulkPartData(target) &&
      !window.confirm(
        `Remove ${target.title || `Part ${String(target.partNumber).padStart(2, '0')}`} with unsaved data?`
      )
    ) {
      return;
    }
    setBulkMovieParts((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      setTotalPartsCount(next.length);
      return next;
    });
  }

  function updateBulkPart(index, patch) {
    setBulkMovieParts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  async function handleBulkMoviePartsSubmit(e) {
    e.preventDefault();
    if (!moviePartForm.movieId) return;

    const existingNums = new Set(moviePartsList.map((p) => Number(p.partNumber)));
    const batchNums = new Set();
    const prepared = [];

    for (let i = 0; i < bulkMovieParts.length; i++) {
      const item = bulkMovieParts[i];
      const partNumber = Math.floor(Number(item.partNumber));
      if (!Number.isFinite(partNumber) || partNumber < 1) {
        showNotice('error', `Part section #${i + 1}: Part number must be at least 1.`);
        return;
      }
      const partLabel = `Part ${String(partNumber).padStart(2, '0')}`;
      if (batchNums.has(partNumber)) {
        showNotice('error', `Duplicate ${partLabel}. Each part must have a unique part number.`);
        return;
      }
      if (existingNums.has(partNumber)) {
        showNotice('error', `${partLabel} already exists in this movie playlist.`);
        return;
      }
      if (!String(item.videoUrl || '').trim()) {
        showNotice('error', `${partLabel}: Please enter a Video URL.`);
        return;
      }
      batchNums.add(partNumber);
      prepared.push({
        partNumber,
        title: String(item.title || partLabel).trim() || partLabel,
        duration: String(item.duration || '25m').trim() || '25m',
        accessType: item.accessType === 'premium' ? 'premium' : 'free',
        coinType: item.coinType === 'silver' ? 'silver' : 'gold',
        coinPrice:
          item.accessType === 'premium'
            ? Math.max(1, Math.floor(Number(item.coinPrice) || 10))
            : 0,
        videoProvider: item.videoProvider || 'rumble',
        videoUrl: String(item.videoUrl).trim(),
      });
    }

    setSubmitting(true);
    try {
      const res = await api.createAdminMoviePartsBulk({
        movieId: moviePartForm.movieId,
        parts: prepared,
      });
      const count = res?.createdCount || prepared.length;
      showNotice('success', `Saved ${count} movie part${count === 1 ? '' : 's'}.`);
      setShowAddPartForm(false);
      await loadMovieParts(moviePartForm.movieId);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save movie parts');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMoviePartSubmit(e) {
    e.preventDefault();
    if (!moviePartForm.movieId) return;
    setSubmitting(true);
    try {
      const payload = {
        ...moviePartForm,
        partNumber: Number(moviePartForm.partNumber) || 1,
        coinPrice:
          moviePartForm.accessType === 'premium'
            ? Math.max(1, Math.floor(Number(moviePartForm.coinPrice) || 10))
            : 0,
      };
      if (editingPartId) {
        await api.updateAdminMoviePart(editingPartId, payload);
        showNotice('success', `Updated Part ${String(payload.partNumber).padStart(2, '0')}.`);
      } else {
        await api.createAdminMoviePart(payload);
        showNotice('success', `Added Part ${String(payload.partNumber).padStart(2, '0')}.`);
      }
      setEditingPartId(null);
      setShowAddPartForm(false);
      setMoviePartForm({ ...EMPTY_MOVIE_PART_FORM, movieId: moviePartForm.movieId });
      await loadMovieParts(moviePartForm.movieId);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to save movie part');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditMoviePart(part) {
    setEditingPartId(part.id);
    setShowAddPartForm(true);
    setMoviePartForm({
      movieId: moviePartForm.movieId || part.movieSlug,
      partNumber: part.partNumber,
      title: part.title || `Part ${String(part.partNumber).padStart(2, '0')}`,
      duration: part.duration || '25m',
      accessType: part.accessType || 'free',
      coinType: part.coinType || 'gold',
      coinPrice: part.coinPrice || 10,
      videoProvider: part.videoProvider || 'rumble',
      videoUrl: part.videoUrl || '',
    });
  }

  async function handleDeleteMoviePart(part) {
    if (!window.confirm(`Delete ${part.title || `Part ${part.partNumber}`}?`)) return;
    try {
      await api.deleteAdminMoviePart(part.id);
      showNotice('success', `Deleted Part ${String(part.partNumber).padStart(2, '0')}.`);
      await loadMovieParts(moviePartForm.movieId);
      await refreshCoreData();
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete movie part');
    }
  }

  async function handleReorderMoviePart(part, direction) {
    const idx = moviePartsList.findIndex((p) => p.id === part.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= moviePartsList.length) return;
    const other = moviePartsList[swapIdx];
    const tempNum = 900000 + part.partNumber;
    try {
      await api.updateAdminMoviePart(part.id, { partNumber: tempNum });
      await api.updateAdminMoviePart(other.id, { partNumber: part.partNumber });
      await api.updateAdminMoviePart(part.id, { partNumber: other.partNumber });
      await loadMovieParts(moviePartForm.movieId);
    } catch (err) {
      showNotice('error', err.message || 'Failed to reorder parts');
    }
  }

  function startEditMovie(movie) {
    setEditingMovieId(movie.slug);
    setShowPlaylistForm(true);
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
      thumbnailImage: movie.thumbnailImage || movie.poster || movie.cover || '',
      bannerImage: movie.bannerImage || movie.banner || '',
      accessType: movie.accessType || 'free',
      coinType: movie.coinType === 'silver' ? 'silver' : 'gold',
      coinPrice: movie.coinPrice || 10,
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

  async function handleSaveExternalMedia(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.saveExternalMedia(externalMediaForm);
      const savedKind = externalMediaForm.kind;
      setExternalMediaForm({ label: '', kind: 'poster', url: '' });
      showNotice('success', 'External image URL saved to Media Library.');
      await refreshCoreData();
      if (savedKind === 'logo') await refreshBranding({ force: true });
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
      if (asset.kind === 'logo') await refreshBranding({ force: true });
    } catch (err) {
      showNotice('error', err.message || 'Failed to delete media asset');
    }
  }

  async function handleOpenUserDetail(userId) {
    setLoadingUserDetail(true);
    setNotice({ type: '', text: '' });
    try {
      const detail = await api.getAdminUserDetail(userId);
      setSelectedUserDetail(detail);
    } catch (err) {
      showNotice('error', err.message || 'Failed to load user profile details');
    } finally {
      setLoadingUserDetail(false);
    }
  }

  async function handleApplyCoinAdjustment(userId, payload) {
    const res = await api.grantAdminUserCoins(userId, payload);
    const label = payload.operation === 'deduct' ? 'Deducted' : 'Added';
    showNotice('success', `${label} ${payload.coins} Coins. New balance: ${res.coinBalance} Coins.`);
    const [detail] = await Promise.all([api.getAdminUserDetail(userId), refreshCoreData()]);
    setSelectedUserDetail(detail);
  }

  async function handleGrantAdFree(userId) {
    const result = await api.grantAdminAdFree(userId);
    // Update the current detail only; do not refetch every admin dataset.
    setSelectedUserDetail(prev => prev?.user?.id === userId ? { ...prev, user: result.user } : prev);
    setUsersList(prev => prev.map(user => user.id === userId ? { ...user, ...result.user } : user));
    showNotice('success', '30 days of Ad-Free access granted.');
  }

  async function handleUploadUserAvatar(userId, file) {
    const uploaded = await api.uploadCloudImage(file, {
      kind: 'profile',
      label: `profile-${userId}-${file.name}`,
    });
    await api.updateAdminUserAvatar(userId, uploaded.url);
    showNotice('success', 'Profile image uploaded to Google Drive and saved.');
    const [detail] = await Promise.all([api.getAdminUserDetail(userId), refreshCoreData()]);
    setSelectedUserDetail(detail);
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

  const activeTabMeta = TABS.find((t) => t.id === tab) || TABS[0];

  async function handleAdminLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="admin-shell min-h-screen bg-[#030407] text-white lg:flex" onKeyDown={e => { if (e.key === 'Escape') setMobileMenuOpen(false); }}>
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-[#1C2640] bg-[#0B0E17] transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full invisible lg:visible'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#1C2640] px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1558C9] text-[#D4FF24] shadow-blueGlow">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-sm font-extrabold tracking-wide text-white">
                DONGHUA TAMIL
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#D4FF24]">
                Admin Console
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-[#8496B8] hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="relative mx-4 mt-4">
          <Search className="absolute left-3 top-3 h-4 w-4 text-[#8496B8]" />
          <input type="search" aria-label="Search admin menu" placeholder="Search menu"
            value={menuQuery} onChange={e => setMenuQuery(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#1C2640] bg-[#030407] pl-9 pr-2 text-sm" />
        </label>
        <nav aria-label="Admin menu" className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {!menuItems.length && <p className="px-3 text-sm text-[#94A3C0]">No matching sections</p>}
          {SIDEBAR_GROUPS.filter(group => menuItems.some(item => item.group === group)).map((groupName) => (
            <div key={groupName}>
              <p className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-widest text-[#64748B]">
                {groupName}
              </p>
              <div className="space-y-1">
                {menuItems.filter((item) => item.group === groupName).map((item) => {
                  const Icon = item.icon;
                  const isActive = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      aria-current={isActive ? "page" : undefined}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                        isActive
                          ? 'bg-[#1558C9] text-white shadow-blueGlow'
                          : 'text-[#94A3C0] hover:bg-[#1558C9]/15 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${isActive ? 'text-[#D4FF24]' : 'text-[#8496B8]'}`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-[#1C2640] p-3">
          <button
            type="button"
            onClick={handleAdminLogout}
            className="flex w-full items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#1C2640] bg-[#0B0E17]/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open sidebar"
              className="rounded-xl border border-[#1C2640] bg-[#030407] p-2 text-[#94A3C0] hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="font-display text-sm font-extrabold text-white sm:text-lg">
                {activeTabMeta.label}
              </h1>
              <p className="text-[11px] text-[#8496B8]">
                {activeTabMeta.group === 'Dashboard' ? 'Donghua Tamil' : activeTabMeta.group}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="relative grid h-9 w-9 place-items-center rounded-xl border border-[#1C2640] bg-[#030407] focus-within:ring-2 focus-within:ring-blue-500">
              <ThemeIcon className="h-4 w-4" />
              <select aria-label="Appearance" className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                value={theme} onChange={e => setTheme(e.target.value)}>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => setTab('security')}
              title="Security & Audit Notifications"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#1C2640] bg-[#030407] text-[#94A3C0] transition hover:border-[#1558C9] hover:text-[#D4FF24]"
            >
              <Bell className="h-4 w-4" />
            </button>
            <Link
              to="/"
              aria-label="View site" className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-2.5 text-xs text-[#CBD5E8]"
            >
              <ExternalLink size={15} /><span className="hidden sm:inline">View Site</span>
            </Link>
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-[#1558C9]/40 bg-[#1558C9]/15 px-3 py-1.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1558C9] text-[11px] font-extrabold text-[#D4FF24]">
                {(account?.displayName || 'A').slice(0, 1).toUpperCase()}
              </span>
              <span className="max-w-32 truncate text-xs font-bold text-white">
                {account?.displayName || 'Admin'}
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {notice.text && (
            <div
              className={`mb-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
                notice.type === 'error'
                  ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                  : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {notice.text}
            </div>
          )}

          {/* TAB: DASHBOARD */}
          {tab === 'dashboard' && (
            <AdminDashboardTab
              adminName={account?.displayName || 'Admin'}
              onNavigateTab={setTab}
              onSelectUser={handleOpenUserDetail}
            />
          )}

      {/* TAB: DONGHUA */}
      {tab === 'donghua' && (
        <section className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleDonghuaSubmit}
            className="space-y-4 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-5"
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
                  className="text-xs font-semibold text-[#8496B8] hover:text-[#1558C9]"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Donghua Title *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={donghuaForm.title}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, title: e.target.value })}
                  placeholder="e.g. Renegade Immortal"
                  className="flex-1 rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={fetchingDetails}
                  onClick={() => handleFetchDetails('donghua')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 px-3 py-2 text-xs font-bold text-[#6DA2FF] transition hover:bg-[#1558C9] hover:text-white"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {fetchingDetails ? 'Fetching...' : 'Fetch Details'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                  Original / Alt Title
                </label>
                <input
                  type="text"
                  value={donghuaForm.altTitle}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, altTitle: e.target.value })}
                  placeholder="仙逆"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Status</label>
                <select
                  value={donghuaForm.status}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, status: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                >
                  <option value="Ongoing">Ongoing</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Description
              </label>
              <textarea
                rows={3}
                value={donghuaForm.description}
                onChange={(e) => setDonghuaForm({ ...donghuaForm, description: e.target.value })}
                placeholder="Synopsis / storyline..."
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Year</label>
                <input
                  type="number"
                  value={donghuaForm.releaseYear}
                  onChange={(e) =>
                    setDonghuaForm({ ...donghuaForm, releaseYear: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                  Total EP
                </label>
                <input
                  type="number"
                  value={donghuaForm.totalEpisodes}
                  onChange={(e) =>
                    setDonghuaForm({ ...donghuaForm, totalEpisodes: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Rating</label>
                <input
                  type="number"
                  step="0.1"
                  value={donghuaForm.rating}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, rating: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Genres</label>
                <input
                  type="text"
                  value={donghuaForm.genres}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, genres: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                  Languages
                </label>
                <input
                  type="text"
                  value={donghuaForm.languages}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, languages: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
            </div>

            <ImageUrlField
              label="Thumbnail Image"
              helperText="Cards, listings & search"
              value={donghuaForm.thumbnailImage}
              onChange={(val) => setDonghuaForm({ ...donghuaForm, thumbnailImage: val })}
              kind="thumbnail"
              onUploadFile={handleCloudUploadHelper}
            />
            <ImageUrlField
              label="Banner Image"
              helperText="Homepage hero slider only"
              value={donghuaForm.bannerImage}
              onChange={(val) => setDonghuaForm({ ...donghuaForm, bannerImage: val })}
              kind="banner"
              onUploadFile={handleCloudUploadHelper}
            />

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#CBD5E8]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={donghuaForm.featured}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, featured: e.target.checked })}
                  className="accent-[#1558C9]"
                />
                Featured Hero
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={donghuaForm.popular}
                  onChange={(e) => setDonghuaForm({ ...donghuaForm, popular: e.target.checked })}
                  className="accent-[#1558C9]"
                />
                Popular Donghua
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-xs font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-50"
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
              <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center text-sm text-[#8496B8]">
                No Donghua available yet. Create one using the form on the left.
              </div>
            ) : (
              <div className="catalogue">
              <header><span>Series · Status · Episodes</span><span>Actions</span></header>
              {donghuaList.map((item) => (
                <div
                  key={item.slug}
                  className="catalogue-row"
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
                      <p className="mt-0.5 text-xs text-[#8496B8]">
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
                      className="rounded-lg border border-[#1558C9]/35 bg-[#1558C9]/15 px-2.5 py-1.5 text-xs font-semibold text-[#6DA2FF] hover:bg-[#1558C9] hover:text-white"
                    >
                      Episodes
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${item.title}`} onClick={() => startEditDonghua(item)}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-[#1558C9]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`} onClick={() => handleDeleteDonghua(item)}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB: EPISODES */}
      {tab === 'episodes' && (
        <section className="grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleEpisodeSubmit}
            className="space-y-4 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-5"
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
                  className="text-xs font-semibold text-[#8496B8] hover:text-[#1558C9]"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Select Donghua *
              </label>
              <select
                required
                value={episodeForm.donghuaId}
                onChange={(e) => setEpisodeForm({ ...episodeForm, donghuaId: e.target.value })}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2.5 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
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
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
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
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                  Duration
                </label>
                <input
                  type="text"
                  value={episodeForm.duration}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, duration: e.target.value })}
                  placeholder="24:00"
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Episode Title
              </label>
              <input
                type="text"
                required
                value={episodeForm.title}
                onChange={(e) => setEpisodeForm({ ...episodeForm, title: e.target.value })}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Episode Access Type
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {['free', 'premium'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      setEpisodeForm((prev) => ({
                        ...prev,
                        accessType: type,
                        coinPrice: type === 'premium' ? prev.coinPrice || 10 : 0,
                      }))
                    }
                    className={`rounded-xl border py-2 text-xs font-bold capitalize transition ${
                      episodeForm.accessType === type
                        ? type === 'premium'
                          ? 'border-[#030407] bg-[#030407] text-white'
                          : 'border-[#1558C9] bg-[#1558C9] text-white'
                        : 'border-[#1558C9]/35 bg-[#111624] text-[#94A3C0]'
                    }`}
                  >
                    {type === 'free' ? 'Free Episode' : 'Premium Episode'}
                  </button>
                ))}
              </div>
            </div>

            {episodeForm.accessType === 'premium' && (
              <div className="space-y-3 rounded-xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-3.5">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#E8EEFF]">
                    Required Coin Type *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'gold', label: 'Gold Coins (Paid)' },
                      { id: 'silver', label: 'Silver Coins (Ads)' },
                    ].map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => setEpisodeForm({ ...episodeForm, coinType: ct.id })}
                        className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                          episodeForm.coinType === ct.id
                            ? ct.id === 'gold'
                              ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                              : 'border-slate-300 bg-slate-300/20 text-slate-100'
                            : 'border-[#1558C9]/35 bg-[#111624] text-[#94A3C0]'
                        }`}
                      >
                        {ct.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#E8EEFF]">
                    <Coins className="h-3.5 w-3.5 text-amber-500" />
                    Required Coin Price *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={episodeForm.coinPrice}
                    onChange={(e) =>
                      setEpisodeForm({ ...episodeForm, coinPrice: e.target.value })
                    }
                    placeholder="e.g. 10, 20, or 30"
                    className="w-full rounded-xl border border-[#D4FF24]/50 bg-[#111624] px-3 py-2 text-xs font-bold text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>
              </div>
            )}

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
                setEpisodeForm(prev => ({ ...prev, videoProvider: val }))
              }
              videoUrl={episodeForm.videoUrl}
              onUrlChange={(val) => setEpisodeForm(prev => ({ ...prev, videoUrl: val,
                variants: extractGoogleDriveFileId(val) === extractGoogleDriveFileId(prev.videoUrl)
                  ? prev.variants : {} }))}
              uploadKind="video"
              onUploadVideo={handleDriveVideoUpload}
            />

            {episodeForm.videoProvider === 'direct' && extractGoogleDriveFileId(episodeForm.videoUrl) && (
              <fieldset className="space-y-2 rounded-xl border border-slate-500/40 p-3">
                <legend className="px-1 text-sm font-bold">Drive quality options</legend>
                <label className="flex items-center gap-2 text-sm font-bold">
                  <input type="checkbox" checked={Boolean(episodeForm.encodeHere)}
                    onChange={e => setEpisodeForm({...episodeForm, encodeHere:e.target.checked, queueDrive:false})} />
                  Generate missing qualities with FFmpeg on save
                </label>
                <p className="text-xs">Use desktop Chrome and keep this tab open. Smaller versions (360p, 720p, 1080p when applicable) will use extra Drive space. Original stays unchanged.</p>
                {conversion && <dialog ref={el => { if (el && !el.open) el.showModal(); }}
                  onCancel={e => e.preventDefault()} className="m-auto rounded-xl bg-white p-6 text-slate-900 backdrop:bg-black/70">
                  <strong role="status">{conversion}</strong>
                  <p className="my-3 text-sm">Keep this tab open until the episode is saved.</p>
                  <button type="button" disabled={conversion.startsWith('Saving') || conversion.startsWith('Uploading')}
                    onClick={() => conversionRef.current?.abort()} className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-40">Cancel</button>
                </dialog>}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={Boolean(episodeForm.queueDrive)}
                    onChange={e => setEpisodeForm({ ...episodeForm, queueDrive: e.target.checked, encodeHere:false })} />
                  Queue missing versions on save (requires a separate FFmpeg worker)
                </label>
                <p className="text-xs">The main link is Original. Leave the links below empty for FFmpeg to generate them. Existing qualities are kept unless you change the original.</p>
                {['1080p', '720p', '480p', '360p'].map(q => (
                  <label key={q} className="flex items-center gap-2 text-xs font-bold">
                    <span className="w-12">{q}</span>
                    <input className="min-w-0 flex-1 rounded-lg border border-slate-400 bg-white p-2 text-slate-900"
                      placeholder="Optional Drive link" value={episodeForm.variants?.[q] || ''}
                      onChange={e => setEpisodeForm({ ...episodeForm,
                        variants: { ...episodeForm.variants, [q]: e.target.value } })} />
                  </label>
                ))}
              </fieldset>
            )}

            <button
              type="submit"
              disabled={submitting || !episodeForm.donghuaId}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-xs font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-50"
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
              <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center text-sm text-[#8496B8]">
                No episodes added for this Donghua yet.
              </div>
            ) : (
              episodesList.map((ep) => (
                <div
                  key={ep.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-xs font-bold text-[#6DA2FF]">
                        EP {ep.episodeNumber}
                      </span>
                      <span className="rounded border border-[#1558C9]/35 bg-[#1558C9]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#1558C9]">
                        {ep.videoProvider || 'youtube'}
                        {ep.driveJob && ep.driveJob !== "idle" ? " · " + ep.driveJob : ""}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          ep.accessType === 'premium'
                            ? ep.coinType === 'silver'
                              ? 'border border-slate-300/35 bg-slate-300/15 text-slate-200'
                              : 'border border-amber-400/35 bg-amber-400/15 text-amber-300'
                            : 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {ep.accessType === 'premium'
                          ? `${ep.coinPrice || 10} ${ep.coinType === 'silver' ? 'Silver Coins' : 'Gold Coins'}`
                          : 'FREE'}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-sm font-bold text-white">
                      {ep.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/watch/${ep.donghuaSlug}/${ep.episodeNumber}`}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-[#1558C9]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => startEditEpisode(ep)}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-[#1558C9]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEpisode(ep)}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-rose-400"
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
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Donghua Movie Playlists ({moviesList.length})
              </h2>
              <p className="text-xs text-[#8496B8]">
                Create a Movie Playlist first, then click &ldquo;Manage Parts&rdquo; to add multiple video parts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingMovieId(null);
                setMovieForm(EMPTY_MOVIE_FORM);
                setShowPlaylistForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-4 py-2.5 text-xs font-extrabold text-[#030407] shadow-sm transition hover:brightness-95"
            >
              <PlusCircle className="h-4 w-4" />
              {showPlaylistForm && !editingMovieId ? 'Close Form' : '+ Create Movie Playlist'}
            </button>
          </div>

          <div className="grid gap-8 lg:grid-cols-12">
          {showPlaylistForm && (
          <form
            onSubmit={handleMovieSubmit}
            className="space-y-4 rounded-2xl border border-[#1558C9]/45 bg-[#0B0E17] p-6 shadow-cardBlue lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {editingMovieId ? 'Edit Movie Playlist' : 'Create Movie Playlist'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingMovieId(null);
                  setMovieForm(EMPTY_MOVIE_FORM);
                  setShowPlaylistForm(false);
                }}
                className="text-xs font-semibold text-[#8496B8] hover:text-[#1558C9]"
              >
                Cancel
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Movie Name *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={movieForm.title}
                  onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })}
                  placeholder="e.g. Battle Through the Heavens Movie"
                  className="flex-1 rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={fetchingDetails}
                  onClick={() => handleFetchDetails('movie')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 px-3 py-2 text-xs font-bold text-[#6DA2FF] hover:bg-[#1558C9] hover:text-white"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {fetchingDetails ? 'Fetching...' : 'Fetch Details'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Description
              </label>
              <textarea
                rows={3}
                value={movieForm.description}
                onChange={(e) => setMovieForm({ ...movieForm, description: e.target.value })}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Year</label>
                <input
                  type="number"
                  value={movieForm.releaseYear}
                  onChange={(e) => setMovieForm({ ...movieForm, releaseYear: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                  Duration
                </label>
                <input
                  type="text"
                  value={movieForm.duration}
                  onChange={(e) => setMovieForm({ ...movieForm, duration: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">Rating</label>
                <input
                  type="number"
                  step="0.1"
                  value={movieForm.rating}
                  onChange={(e) => setMovieForm({ ...movieForm, rating: e.target.value })}
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
              </div>
            </div>

            <ImageUrlField
              label="Thumbnail Image"
              helperText="Movie card & listings"
              value={movieForm.thumbnailImage}
              onChange={(val) => setMovieForm({ ...movieForm, thumbnailImage: val })}
              kind="thumbnail"
              onUploadFile={handleCloudUploadHelper}
            />
            <ImageUrlField
              label="Banner Image"
              helperText="Homepage hero slider only"
              value={movieForm.bannerImage}
              onChange={(val) => setMovieForm({ ...movieForm, bannerImage: val })}
              kind="banner"
              onUploadFile={handleCloudUploadHelper}
            />

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E8]">
                Movie Access Type
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {['free', 'premium'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      setMovieForm((prev) => ({
                        ...prev,
                        accessType: type,
                        coinPrice: type === 'premium' ? prev.coinPrice || 10 : 0,
                      }))
                    }
                    className={`rounded-xl border py-2 text-xs font-bold capitalize transition ${
                      movieForm.accessType === type
                        ? type === 'premium'
                          ? 'border-[#030407] bg-[#030407] text-white'
                          : 'border-[#1558C9] bg-[#1558C9] text-white'
                        : 'border-[#1558C9]/35 bg-[#111624] text-[#94A3C0]'
                    }`}
                  >
                    {type === 'free' ? 'Free Movie' : 'Premium Movie'}
                  </button>
                ))}
              </div>
            </div>

            {movieForm.accessType === 'premium' && (
              <div className="space-y-3 rounded-xl border border-[#D4FF24]/35 bg-[#D4FF24]/10 p-3.5">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#E8EEFF]">
                    Required Coin Type *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'gold', label: 'Gold Coins (Paid)' },
                      { id: 'silver', label: 'Silver Coins (Ads)' },
                    ].map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => setMovieForm({ ...movieForm, coinType: ct.id })}
                        className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                          movieForm.coinType === ct.id
                            ? ct.id === 'gold'
                              ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                              : 'border-slate-300 bg-slate-300/20 text-slate-100'
                            : 'border-[#1558C9]/35 bg-[#111624] text-[#94A3C0]'
                        }`}
                      >
                        {ct.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#E8EEFF]">
                    <Coins className="h-3.5 w-3.5 text-amber-500" />
                    Required Coin Price *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={movieForm.coinPrice}
                    onChange={(e) => setMovieForm({ ...movieForm, coinPrice: e.target.value })}
                    placeholder="e.g. 20 or 30"
                    className="w-full rounded-xl border border-[#D4FF24]/50 bg-[#111624] px-3 py-2 text-xs font-bold text-white focus:border-[#1558C9] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1045A1] to-[#1558C9] py-3 text-xs font-extrabold text-white shadow-blueGlow transition hover:brightness-110 disabled:opacity-50"
            >
              {editingMovieId ? 'Update Playlist' : 'Create Playlist'}
            </button>
          </form>
          )}

          {/* Movies List & Playlist Parts Manager */}
          <div className={`space-y-5 ${showPlaylistForm ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
            <h2 className="font-display text-lg font-bold text-white">
              Movie Playlists ({moviesList.length})
            </h2>
            {moviesList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center text-sm text-[#8496B8]">
                No Movie Playlists created yet.
              </div>
            ) : (
              moviesList.map((movie) => (
                <div
                  key={movie.slug}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <img
                      src={movie.thumbnailImage || movie.poster || '/posters/placeholder.svg'}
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
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#8496B8]">
                        <span className="rounded bg-[#1558C9]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#6DA2FF]">
                          {movie.partCount || 0} Parts
                        </span>
                        <span>• {movie.duration}</span>
                        {movie.bannerImage && (
                          <span className="rounded bg-[#D4FF24]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#D4FF24]">
                            Banner Set
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => loadMovieParts(movie.slug)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                        moviePartForm.movieId === movie.slug
                          ? 'border-[#D4FF24] bg-[#D4FF24]/15 text-[#D4FF24]'
                          : 'border-[#1558C9]/40 bg-[#1558C9]/15 text-[#6DA2FF] hover:bg-[#1558C9] hover:text-white'
                      }`}
                    >
                      Manage Parts
                    </button>
                    <Link
                      to={`/movie/${movie.slug}`}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-[#1558C9]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => startEditMovie(movie)}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-[#1558C9]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMovie(movie)}
                      className="rounded-lg border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}

            {/* Movie Playlist Parts Manager */}
            {moviePartForm.movieId && (
              <div className="space-y-4 rounded-2xl border border-[#1558C9]/45 bg-[#0B0E17] p-5 shadow-cardBlue">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6DA2FF]">
                      Donghua Movies →{' '}
                      {moviesList.find((m) => m.slug === moviePartForm.movieId)?.title ||
                        moviePartForm.movieId}{' '}
                      → Manage Parts
                    </p>
                    <h3 className="font-display text-base font-bold text-white">
                      Playlist Parts ({moviePartsList.length})
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {editingPartId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPartId(null);
                          setShowAddPartForm(false);
                          setMoviePartForm({
                            ...EMPTY_MOVIE_PART_FORM,
                            movieId: moviePartForm.movieId,
                          });
                        }}
                        className="text-xs font-semibold text-[#8496B8] hover:text-white"
                      >
                        Cancel Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPartId(null);
                        const nextNum =
                          moviePartsList.length > 0
                            ? Math.max(...moviePartsList.map((p) => p.partNumber || 0)) + 1
                            : 1;
                        setMoviePartForm({
                          ...EMPTY_MOVIE_PART_FORM,
                          movieId: moviePartForm.movieId,
                          partNumber: nextNum,
                          title: `Part ${String(nextNum).padStart(2, '0')}`,
                        });
                        setTotalPartsCount(1);
                        setBulkMovieParts([createEmptyBulkPart(nextNum)]);
                        setShowAddPartForm((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-3.5 py-2 text-xs font-extrabold text-[#030407] hover:brightness-95"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      {showAddPartForm && !editingPartId ? 'Close Form' : '+ Add New Part'}
                    </button>
                  </div>
                </div>

                {showAddPartForm && editingPartId && (
                  <form
                    onSubmit={handleMoviePartSubmit}
                    className="space-y-3 rounded-xl border border-[#1558C9]/40 bg-[#030407] p-4"
                  >
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                        Movie Playlist
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={
                          moviesList.find((m) => m.slug === moviePartForm.movieId)?.title ||
                          moviePartForm.movieId
                        }
                        className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs font-bold text-[#D4FF24]"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                          Part Number *
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={moviePartForm.partNumber}
                          onChange={(e) =>
                            setMoviePartForm({
                              ...moviePartForm,
                              partNumber: e.target.value,
                            })
                          }
                          className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                          Part Title
                        </label>
                        <input
                          type="text"
                          value={moviePartForm.title}
                          onChange={(e) =>
                            setMoviePartForm({ ...moviePartForm, title: e.target.value })
                          }
                          placeholder="Part 01"
                          className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                          Duration
                        </label>
                        <input
                          type="text"
                          value={moviePartForm.duration}
                          onChange={(e) =>
                            setMoviePartForm({ ...moviePartForm, duration: e.target.value })
                          }
                          placeholder="Enter Duration"
                          className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {['free', 'premium'].map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() =>
                            setMoviePartForm((prev) => ({
                              ...prev,
                              accessType: type,
                              coinPrice: type === 'premium' ? prev.coinPrice || 10 : 0,
                            }))
                          }
                          className={`rounded-xl border py-1.5 text-xs font-bold capitalize ${
                            moviePartForm.accessType === type
                              ? 'border-[#1558C9] bg-[#1558C9] text-white'
                              : 'border-[#1C2640] bg-[#0B0E17] text-[#94A3C0]'
                          }`}
                        >
                          {type} Part
                        </button>
                      ))}
                    </div>

                    {moviePartForm.accessType === 'premium' && (
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={moviePartForm.coinType}
                          onChange={(e) =>
                            setMoviePartForm({ ...moviePartForm, coinType: e.target.value })
                          }
                          className="rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                        >
                          <option value="gold">Gold Coins</option>
                          <option value="silver">Silver Coins</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          required
                          value={moviePartForm.coinPrice}
                          onChange={(e) =>
                            setMoviePartForm({ ...moviePartForm, coinPrice: e.target.value })
                          }
                          placeholder="Coins"
                          className="rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                        />
                      </div>
                    )}

                    <VideoProviderField
                      provider={moviePartForm.videoProvider}
                      onProviderChange={(val) =>
                        setMoviePartForm({ ...moviePartForm, videoProvider: val })
                      }
                      videoUrl={moviePartForm.videoUrl}
                      onUrlChange={(val) =>
                        setMoviePartForm({ ...moviePartForm, videoUrl: val })
                      }
                      uploadKind="movie"
                      onUploadVideo={handleDriveVideoUpload}
                    />

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-xl bg-[#D4FF24] py-2.5 text-xs font-extrabold text-[#030407] hover:brightness-95 disabled:opacity-50"
                    >
                      Update Part
                    </button>
                  </form>
                )}

                {showAddPartForm && !editingPartId && (
                  <form
                    onSubmit={handleBulkMoviePartsSubmit}
                    className="space-y-4 rounded-xl border border-[#1558C9]/40 bg-[#030407] p-4"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                          Movie Playlist
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={
                            moviesList.find((m) => m.slug === moviePartForm.movieId)?.title ||
                            moviePartForm.movieId
                          }
                          className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs font-bold text-[#D4FF24]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                          Total Number of Parts *
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            required
                            value={totalPartsCount}
                            onChange={(e) => handleTotalPartsCountChange(e.target.value)}
                            className="w-24 rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs font-bold text-white"
                          />
                          {[1, 2, 5, 10, 20].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => handleTotalPartsCountChange(preset)}
                              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                                totalPartsCount === preset
                                  ? 'border-[#D4FF24] bg-[#D4FF24] text-[#030407]'
                                  : 'border-[#1C2640] bg-[#0B0E17] text-[#94A3C0] hover:border-[#1558C9] hover:text-white'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {bulkMovieParts.map((part, idx) => {
                        const partLabel = `Part ${String(part.partNumber || idx + 1).padStart(2, '0')}`;
                        const hasUrl = Boolean(String(part.videoUrl || '').trim());
                        return (
                          <div
                            key={part.key}
                            className="overflow-hidden rounded-xl border border-[#1C2640] bg-[#0B0E17]"
                          >
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                updateBulkPart(idx, { collapsed: !part.collapsed })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  updateBulkPart(idx, { collapsed: !part.collapsed });
                                }
                              }}
                              className="flex cursor-pointer flex-wrap items-center justify-between gap-2 border-b border-[#1C2640]/80 bg-[#111624] px-3.5 py-2.5"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    hasUrl ? 'bg-[#D4FF24]' : 'bg-amber-400'
                                  }`}
                                />
                                <span className="text-xs font-extrabold text-white">
                                  {part.title || partLabel}
                                </span>
                                <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-[#7AB1FF]">
                                  {part.videoProvider === 'direct'
                                    ? 'Google Drive'
                                    : part.videoProvider}
                                </span>
                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    part.accessType === 'premium'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-emerald-500/20 text-emerald-300'
                                  }`}
                                >
                                  {part.accessType}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {bulkMovieParts.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveBulkPart(idx);
                                    }}
                                    className="rounded border border-[#1C2640] p-1 text-[#8496B8] hover:text-rose-400"
                                    title={`Remove ${partLabel}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {part.collapsed ? (
                                  <ChevronDown className="h-4 w-4 text-[#8496B8]" />
                                ) : (
                                  <ChevronUp className="h-4 w-4 text-[#8496B8]" />
                                )}
                              </div>
                            </div>

                            {!part.collapsed && (
                              <div className="space-y-3 p-3.5">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                  <div>
                                    <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                                      Part Number *
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      required
                                      value={part.partNumber}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const expectedDefault = `Part ${String(part.partNumber || 1).padStart(2, '0')}`;
                                        const shouldUpdateTitle =
                                          !part.title || part.title === expectedDefault;
                                        updateBulkPart(idx, {
                                          partNumber: val,
                                          ...(shouldUpdateTitle
                                            ? {
                                                title: `Part ${String(val || 1).padStart(2, '0')}`,
                                              }
                                            : {}),
                                        });
                                      }}
                                      className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                                      Part Title
                                    </label>
                                    <input
                                      type="text"
                                      value={part.title}
                                      onChange={(e) =>
                                        updateBulkPart(idx, { title: e.target.value })
                                      }
                                      placeholder={partLabel}
                                      className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                                      Duration
                                    </label>
                                    <input
                                      type="text"
                                      value={part.duration}
                                      onChange={(e) =>
                                        updateBulkPart(idx, { duration: e.target.value })
                                      }
                                      placeholder="Enter Duration"
                                      className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {['free', 'premium'].map((type) => (
                                    <button
                                      key={type}
                                      type="button"
                                      onClick={() =>
                                        updateBulkPart(idx, {
                                          accessType: type,
                                          coinPrice:
                                            type === 'premium' ? part.coinPrice || 10 : 0,
                                        })
                                      }
                                      className={`rounded-xl border py-1.5 text-xs font-bold capitalize ${
                                        part.accessType === type
                                          ? 'border-[#1558C9] bg-[#1558C9] text-white'
                                          : 'border-[#1C2640] bg-[#030407] text-[#94A3C0]'
                                      }`}
                                    >
                                      {type}
                                    </button>
                                  ))}
                                </div>

                                {part.accessType === 'premium' && (
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={part.coinType}
                                      onChange={(e) =>
                                        updateBulkPart(idx, { coinType: e.target.value })
                                      }
                                      className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
                                    >
                                      <option value="gold">Gold Coins</option>
                                      <option value="silver">Silver Coins</option>
                                    </select>
                                    <input
                                      type="number"
                                      min={1}
                                      required
                                      value={part.coinPrice}
                                      onChange={(e) =>
                                        updateBulkPart(idx, { coinPrice: e.target.value })
                                      }
                                      placeholder="Coins"
                                      className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
                                    />
                                  </div>
                                )}

                                <VideoProviderField
                                  provider={part.videoProvider}
                                  onProviderChange={(val) =>
                                    updateBulkPart(idx, { videoProvider: val })
                                  }
                                  videoUrl={part.videoUrl}
                                  onUrlChange={(val) =>
                                    updateBulkPart(idx, { videoUrl: val })
                                  }
                                  uploadKind="movie"
                                  onUploadVideo={handleDriveVideoUpload}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-2.5 sm:flex-row">
                      <button
                        type="button"
                        onClick={handleAddAnotherBulkPart}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#1558C9] bg-[#0B0E17] py-2.5 text-xs font-extrabold text-white transition hover:bg-[#1558C9]/20"
                      >
                        <PlusCircle className="h-3.5 w-3.5 text-[#D4FF24]" />
                        + Add Another Part
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 rounded-xl bg-[#D4FF24] py-2.5 text-xs font-extrabold text-[#030407] hover:brightness-95 disabled:opacity-50"
                      >
                        {submitting
                          ? 'Saving Parts...'
                          : `Save All Parts (${bulkMovieParts.length})`}
                      </button>
                    </div>
                  </form>
                )}

                {loadingMovieParts ? (
                  <p className="text-xs text-[#8496B8]">Loading parts...</p>
                ) : moviePartsList.length === 0 ? (
                  <p className="text-xs text-[#8496B8]">
                    No parts added yet. Click &ldquo;+ Add New Part&rdquo; above to add Part 01.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#1C2640] bg-[#030407]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#1C2640] text-[11px] uppercase text-[#8496B8]">
                        <tr>
                          <th className="px-3 py-2.5">Part Number</th>
                          <th className="px-3 py-2.5">Part Title</th>
                          <th className="px-3 py-2.5">Video URL</th>
                          <th className="px-3 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1C2640]/60 text-[#CBD5E8]">
                        {moviePartsList.map((part, idx) => (
                          <tr key={part.id} className="hover:bg-[#1558C9]/10">
                            <td className="px-3 py-2.5 font-bold text-[#D4FF24]">
                              {String(part.partNumber).padStart(2, '0')}
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-white">{part.title}</td>
                            <td className="max-w-[240px] truncate px-3 py-2.5 text-[#8496B8]">
                              {part.videoUrl || part.embedUrl || '—'}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleReorderMoviePart(part, 'up')}
                                  className="rounded border border-[#1C2640] px-2 py-1 text-[10px] font-bold text-[#CBD5E8] disabled:opacity-30"
                                >
                                  Up
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === moviePartsList.length - 1}
                                  onClick={() => handleReorderMoviePart(part, 'down')}
                                  className="rounded border border-[#1C2640] px-2 py-1 text-[10px] font-bold text-[#CBD5E8] disabled:opacity-30"
                                >
                                  Down
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditMoviePart(part)}
                                  className="rounded border border-[#1C2640] p-1.5 text-[#8496B8] hover:text-[#1558C9]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMoviePart(part)}
                                  className="rounded border border-[#1C2640] p-1.5 text-[#8496B8] hover:text-rose-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        </section>
      )}

      {/* TAB: MEDIA */}
      {tab === 'media' && (
        <section className="space-y-8">
          <div className="grid gap-6 md:grid-cols-2">
            {/* Upload Image to Google Drive Cloud Storage */}
            <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Cloud className="h-5 w-5 text-[#1558C9]" />
                Upload Image to Google Drive
              </h2>
              <p className="mt-1 text-xs text-[#8496B8]">
                Status:{' '}
                <strong
                  className={
                    googleDriveConfigured || cloudinaryConfigured ? 'text-emerald-400' : 'text-[#D4FF24]'
                  }
                >
                  {googleDriveConfigured
                    ? 'Google Drive Configured & Ready (Auto-Organized Folders)'
                    : cloudinaryConfigured
                      ? 'Fallback Cloud Ready (Set Google Drive env vars to switch)'
                      : 'Set GOOGLE_DRIVE_CLIENT_EMAIL / PRIVATE_KEY (or OAuth) on server'}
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
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
                <select
                  value={cloudMediaForm.kind}
                  onChange={(e) =>
                    setCloudMediaForm({ ...cloudMediaForm, kind: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                >
                  <option value="poster">Poster (Posters Folder)</option>
                  <option value="cover">Cover Image (Cover Images Folder)</option>
                  <option value="banner">Banner (Cover Images Folder)</option>
                  <option value="thumbnail">Thumbnail (Thumbnails Folder)</option>
                  <option value="profile">Profile Image (Profile Images Folder)</option>
                  <option value="logo">Site &amp; Player Logo (Other Folder)</option>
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
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1558C9] py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1045A1]"
                >
                  <Upload className="h-4 w-4" />
                  Select &amp; Upload Image
                </button>
              </div>
            </div>

            {/* Save External Image URL */}
            <form
              onSubmit={handleSaveExternalMedia}
              className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Link2 className="h-5 w-5 text-[#1558C9]" />
                Add External Image URL
              </h2>
              <p className="mt-1 text-xs text-[#8496B8]">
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
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
                <select
                  value={externalMediaForm.kind}
                  onChange={(e) =>
                    setExternalMediaForm({ ...externalMediaForm, kind: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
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
                  className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3.5 py-2 text-xs text-white focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#1558C9]/35 bg-[#1558C9]/15 py-2.5 text-xs font-extrabold text-[#6DA2FF] hover:bg-[#1558C9] hover:text-white"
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
              <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center text-sm text-[#8496B8]">
                No uploaded or external media assets yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {mediaAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="overflow-hidden rounded-2xl border border-[#1C2640] bg-[#0B0E17] shadow-cardBlue"
                  >
                    {asset.kind === 'video' || asset.kind === 'movie' ? (
                      <div className="flex aspect-[3/4] w-full flex-col items-center justify-center bg-[#111624] p-4 text-center">
                        <Film className="h-10 w-10 text-[#D4FF24]" />
                        <span className="mt-2 text-[11px] font-bold uppercase text-[#6DA2FF]">
                          {asset.kind === 'movie' ? 'Donghua Movie' : 'Donghua Video'}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={asset.url}
                        alt={asset.label}
                        onError={(e) => {
                          e.currentTarget.src = '/posters/placeholder.svg';
                        }}
                        className="aspect-[3/4] w-full object-cover"
                      />
                    )}
                    <div className="p-3">
                      <p className="truncate text-xs font-bold text-white">{asset.label}</p>
                      <p className="mt-0.5 text-[10px] font-semibold uppercase text-[#1558C9]">
                        {asset.kind} • {asset.provider}
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(asset.url);
                            showNotice('success', 'Copied image URL to clipboard.');
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#1558C9]/35 bg-[#111624] py-1.5 text-[11px] font-semibold text-[#CBD5E8] hover:border-[#1558C9] hover:text-[#1558C9]"
                        >
                          <Copy className="h-3 w-3" />
                          Copy URL
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMedia(asset)}
                          className="rounded-lg border border-[#1C2640] bg-[#111624] px-2 py-1.5 text-[#8496B8] hover:text-rose-400"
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
        <section className="space-y-6">
          {selectedUserDetail || loadingUserDetail ? (
            <AdminUserDetailView
              detail={selectedUserDetail}
              loading={loadingUserDetail}
              onBack={() => setSelectedUserDetail(null)}
              onApplyCoinAdjustment={handleApplyCoinAdjustment}
              onGrantAdFree={account?.role === 'super_admin' || (account?.role === 'admin' && !account.permissions?.length) || account?.permissions?.includes('payments') ? handleGrantAdFree : undefined}
              onUploadUserAvatar={handleUploadUserAvatar}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-white">
                  Registered Users ({usersList.length})
                </h2>
                <span className="text-xs text-[#8496B8]">
                  Click any user to view full profile &amp; manage coins
                </span>
              </div>

              {usersList.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center text-sm text-[#8496B8]">
                  No registered users yet.
                </div>
              ) : (
                <div className="grid gap-3">
                  {usersList.map((user) => (
                    <div
                      key={user.id}
                      onClick={() => handleOpenUserDetail(user.id)}
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue transition hover:border-[#1558C9]"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-white">
                            {user.displayName}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#030407] px-2.5 py-0.5 text-[10px] font-extrabold text-[#D4FF24]">
                            <Coins className="h-2.5 w-2.5" />
                            {user.coinBalance ?? 0} Coins
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#8496B8]">
                          Mobile: {user.mobileNumber} • Purchased: {user.totalCoinsPurchased ?? 0}{' '}
                          • Spent: {user.totalCoinsSpent ?? 0} • Unlocked:{' '}
                          {user.unlockedCount ?? 0}
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenUserDetail(user.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1558C9] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#1045A1]"
                        >
                          <Coins className="h-3.5 w-3.5 text-[#D4FF24]" />
                          Profile &amp; Add Coins
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(user)}
                          className="rounded-xl border border-[#1C2640] bg-[#111624] p-2 text-[#8496B8] hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Admin Coin Activity History */}
              {adminCoinActivity.length > 0 && (
                <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
                  <h3 className="font-display text-base font-bold text-white">
                    Recent Admin Coin Activity ({adminCoinActivity.length})
                  </h3>
                  <div className="mt-3 divide-y divide-[#1C2640] rounded-xl border border-[#1C2640]">
                    {adminCoinActivity.slice(0, 12).map((act) => (
                      <div
                        key={act.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-white">{act.userName}</span>{' '}
                          <span className="text-[#8496B8]">({act.userMobile})</span>
                          <p className="text-[11px] text-[#8496B8]">
                            {act.description} • By {act.performedByName}
                          </p>
                        </div>
                        <div className="text-right">
                          <span
                            className={`font-extrabold ${
                              act.direction === 'credit' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {act.direction === 'credit' ? '+' : '-'}
                            {act.coins} Coins
                          </span>
                          <p className="text-[11px] text-[#8496B8]">
                            {new Date(act.createdAt).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'payments' && <AdminPaymentsTab onNotice={showNotice} />}

      {tab === 'analytics' && <AdminAnalyticsTopViewsTab />}
      {tab === 'performance' && <AdminPerformanceTab />}
      {tab === 'plans' && <AdminCoinPlansTab showNotice={showNotice} />}
      {tab === 'rewards' && <AdminRewardProvidersTab showNotice={showNotice} />}

      {tab === 'artists' && <AdminArtistsRbacTab mode="artists" />}

      {tab === 'staff' && <AdminArtistsRbacTab mode="staff" />}

      {tab === 'security' && <AdminSecurityLogsTab onNotice={showNotice} />}
        </main>
      </div>
    </div>
  );
}

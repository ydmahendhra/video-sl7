import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  Film,
  Heart,
  ListVideo,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';
import { api } from '../api/client';

function formatWatchTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function ApprovalBadge({ status }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 border border-emerald-500/30">
        <CheckCircle2 className="h-3 w-3" /> Approved
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-300 border border-rose-500/30">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 border border-amber-500/30">
      <Clock className="h-3 w-3" /> Pending Review
    </span>
  );
}

export default function ArtistDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');

  const [donghuaForm, setDonghuaForm] = useState({
    title: '',
    genres: 'Action, Fantasy, Cultivation',
    releaseYear: new Date().getFullYear(),
    status: 'Ongoing',
    poster: '',
    description: '',
  });
  const [episodeForm, setEpisodeForm] = useState({
    donghuaId: '',
    episodeNumber: 1,
    title: '',
    duration: '20 min',
    videoUrl: '',
    accessType: 'free',
    coinType: 'silver',
    coinPrice: 10,
  });
  const [movieForm, setMovieForm] = useState({
    title: '',
    genres: 'Action, Fantasy',
    releaseYear: new Date().getFullYear(),
    duration: '95 min',
    poster: '',
    videoUrl: '',
    description: '',
    accessType: 'free',
    coinType: 'gold',
    coinPrice: 20,
  });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await api.getArtistDashboard();
      setData(res);
      if (res?.donghuas?.length && !episodeForm.donghuaId) {
        setEpisodeForm((prev) => ({ ...prev, donghuaId: res.donghuas[0]._id }));
      }
    } catch (err) {
      setError(err.message || 'Unable to load Artist Dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateDonghua(e) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback('');
    try {
      await api.createArtistDonghua(donghuaForm);
      setDonghuaForm({
        title: '',
        genres: 'Action, Fantasy',
        releaseYear: new Date().getFullYear(),
        status: 'Ongoing',
        poster: '',
        description: '',
      });
      setFeedback('Donghua series submitted for admin approval!');
      await loadDashboard();
      setActiveTab('content');
    } catch (err) {
      setFeedback(err.message || 'Failed to submit Donghua');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateEpisode(e) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback('');
    try {
      await api.createArtistEpisode(episodeForm);
      setEpisodeForm((prev) => ({
        ...prev,
        episodeNumber: Number(prev.episodeNumber || 1) + 1,
        title: '',
        videoUrl: '',
      }));
      setFeedback('Episode uploaded successfully!');
      await loadDashboard();
    } catch (err) {
      setFeedback(err.message || 'Failed to upload episode');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateMovie(e) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback('');
    try {
      await api.createArtistMovie(movieForm);
      setMovieForm({
        title: '',
        genres: 'Action, Fantasy',
        releaseYear: new Date().getFullYear(),
        duration: '95 min',
        poster: '',
        videoUrl: '',
        description: '',
        accessType: 'free',
        coinType: 'gold',
        coinPrice: 20,
      });
      setFeedback('Movie submitted for admin approval!');
      await loadDashboard();
      setActiveTab('content');
    } catch (err) {
      setFeedback(err.message || 'Failed to submit movie');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteDonghua(id) {
    if (!window.confirm('Delete this Donghua series and its episodes?')) return;
    await api.deleteArtistDonghua(id);
    await loadDashboard();
  }

  async function handleDeleteEpisode(id) {
    if (!window.confirm('Delete this episode?')) return;
    await api.deleteArtistEpisode(id);
    await loadDashboard();
  }

  async function handleDeleteMovie(id) {
    if (!window.confirm('Delete this movie?')) return;
    await api.deleteArtistMovie(id);
    await loadDashboard();
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-64 rounded-2xl skeleton-shimmer" />
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-rose-500/30 bg-[#0B0E17] p-8">
          <p className="text-sm font-semibold text-rose-300">{error}</p>
          <Link
            to="/user"
            className="mt-4 inline-flex rounded-full bg-[#1558C9] px-5 py-2 text-xs font-bold text-white"
          >
            Back to Profile
          </Link>
        </div>
      </main>
    );
  }

  const totals = data?.totals || {};
  const donghuas = data?.donghuas || [];
  const movies = data?.movies || [];
  const episodes = data?.episodes || [];
  const comments = data?.recentComments || [];

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <section className="rounded-3xl border border-[#1558C9]/45 bg-gradient-to-br from-[#0F2A6B] via-[#0B1736] to-[#0B0E17] p-6 shadow-cardBlue">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4FF24]/40 bg-[#D4FF24]/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#D4FF24]">
              <Sparkles className="h-3.5 w-3.5" /> Verified Artist Studio
            </span>
            <h1 className="mt-2 font-display text-2xl font-extrabold text-white sm:text-3xl">
              {data?.artist?.artistName || 'Artist Dashboard'}
            </h1>
            <p className="mt-1 text-xs text-[#94A3C0] sm:text-sm">
              Upload your Donghua series, episodes &amp; movies, track viewer analytics, and monitor approval status.
            </p>
          </div>
          <Link
            to="/user"
            className="rounded-full border border-[#1C2640] bg-[#030407] px-4 py-2 text-xs font-bold text-[#CBD5E8] hover:border-[#1558C9] hover:text-white"
          >
            My Profile
          </Link>
        </div>
      </section>

      {feedback && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Analytics Overview' },
          { id: 'content', label: `My Content (${donghuas.length + movies.length})` },
          { id: 'upload', label: 'Upload New Content' },
          { id: 'comments', label: `Comments (${comments.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-full px-4 py-2 text-xs font-bold transition ${
              activeTab === tab.id
                ? 'bg-[#1558C9] text-white shadow-sm'
                : 'border border-[#1C2640] bg-[#0B0E17] text-[#8496B8] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {activeTab === 'overview' && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {[
            { label: 'Total Views', value: totals.totalViews || 0, icon: Eye, color: 'text-[#6DA2FF]' },
            { label: 'Unique Viewers', value: totals.totalUniqueViewers || 0, icon: Users, color: 'text-emerald-300' },
            { label: 'Watch Time', value: formatWatchTime(totals.totalWatchTimeSeconds), icon: Clock, color: 'text-[#D4FF24]' },
            { label: 'Completions', value: totals.totalCompleted || 0, icon: CheckCircle2, color: 'text-emerald-400' },
            { label: 'Likes', value: totals.totalLikes || 0, icon: Heart, color: 'text-rose-400' },
            { label: 'Bookmarks', value: totals.totalBookmarks || 0, icon: Bookmark, color: 'text-amber-300' },
            { label: 'My Episodes', value: totals.totalEpisodes || 0, icon: ListVideo, color: 'text-blue-300' },
            { label: 'Pending Review', value: totals.pendingCount || 0, icon: Tv, color: 'text-amber-400' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#8496B8]">{stat.label}</span>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold text-white">{stat.value}</p>
            </div>
          ))}
        </section>
      )}

      {/* My Content */}
      {activeTab === 'content' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
            <h2 className="font-display text-lg font-bold text-white">My Donghua Series</h2>
            {donghuas.length === 0 ? (
              <p className="mt-3 text-xs text-[#8496B8]">No Donghua series submitted yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {donghuas.map((d) => (
                  <div
                    key={d._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-white">{d.title}</span>
                        <ApprovalBadge status={d.approvalStatus} />
                      </div>
                      <p className="mt-1 text-xs text-[#8496B8]">
                        Views: {d.viewsCount || 0} • Unique: {d.uniqueViewersCount || 0} • Likes: {d.likesCount || 0} • Episodes: {d.episodeCount || 0}
                      </p>
                      {d.approvalNote && (
                        <p className="mt-1 text-xs text-amber-300">Admin Note: {d.approvalNote}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDonghua(d._id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
            <h2 className="font-display text-lg font-bold text-white">My Episodes</h2>
            {episodes.length === 0 ? (
              <p className="mt-3 text-xs text-[#8496B8]">No episodes uploaded yet.</p>
            ) : (
              <div className="mt-4 space-y-2">
                {episodes.map((ep) => (
                  <div
                    key={ep._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                  >
                    <div>
                      <span className="text-xs font-bold text-[#6DA2FF]">{ep.donghuaSlug} • EP {ep.episodeNumber}</span>
                      <p className="text-sm font-bold text-white">{ep.title}</p>
                      <p className="text-xs text-[#8496B8]">
                        Views: {ep.viewsCount || 0} • Completions: {ep.completedCount || 0}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteEpisode(ep._id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
            <h2 className="font-display text-lg font-bold text-white">My Donghua Movies</h2>
            {movies.length === 0 ? (
              <p className="mt-3 text-xs text-[#8496B8]">No movies submitted yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {movies.map((m) => (
                  <div
                    key={m._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-white">{m.title}</span>
                        <ApprovalBadge status={m.approvalStatus} />
                      </div>
                      <p className="mt-1 text-xs text-[#8496B8]">
                        Views: {m.viewsCount || 0} • Likes: {m.likesCount || 0}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteMovie(m._id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Upload Forms */}
      {activeTab === 'upload' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Submit Donghua Series */}
          <form
            onSubmit={handleCreateDonghua}
            className="space-y-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
              <Tv className="h-4 w-4 text-[#D4FF24]" /> Submit Donghua Series
            </h2>
            <input
              type="text"
              required
              placeholder="Series Title"
              value={donghuaForm.title}
              onChange={(e) => setDonghuaForm({ ...donghuaForm, title: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Genres (comma separated)"
              value={donghuaForm.genres}
              onChange={(e) => setDonghuaForm({ ...donghuaForm, genres: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="url"
              placeholder="Poster Image URL"
              value={donghuaForm.poster}
              onChange={(e) => setDonghuaForm({ ...donghuaForm, poster: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={3}
              placeholder="Synopsis / Description"
              value={donghuaForm.description}
              onChange={(e) => setDonghuaForm({ ...donghuaForm, description: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1558C9] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1045A1] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Submit Series
            </button>
          </form>

          {/* Upload Episode to Own Series */}
          <form
            onSubmit={handleCreateEpisode}
            className="space-y-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
              <ListVideo className="h-4 w-4 text-[#D4FF24]" /> Upload Episode to Your Series
            </h2>
            <select
              required
              value={episodeForm.donghuaId}
              onChange={(e) => setEpisodeForm({ ...episodeForm, donghuaId: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            >
              <option value="">Select Your Donghua Series</option>
              {donghuas.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.title}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                required
                placeholder="Episode #"
                value={episodeForm.episodeNumber}
                onChange={(e) => setEpisodeForm({ ...episodeForm, episodeNumber: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Duration (e.g. 20 min)"
                value={episodeForm.duration}
                onChange={(e) => setEpisodeForm({ ...episodeForm, duration: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <input
              type="text"
              placeholder="Episode Title"
              value={episodeForm.title}
              onChange={(e) => setEpisodeForm({ ...episodeForm, title: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="url"
              required
              placeholder="Rumble or YouTube Video URL"
              value={episodeForm.videoUrl}
              onChange={(e) => setEpisodeForm({ ...episodeForm, videoUrl: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={submitting || donghuas.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1558C9] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1045A1] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Upload Episode
            </button>
          </form>

          {/* Submit Movie */}
          <form
            onSubmit={handleCreateMovie}
            className="space-y-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 lg:col-span-2"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
              <Film className="h-4 w-4 text-[#D4FF24]" /> Submit Donghua Movie
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Movie Title"
                value={movieForm.title}
                onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
              <input
                type="url"
                required
                placeholder="Rumble or YouTube Video URL"
                value={movieForm.videoUrl}
                onChange={(e) => setMovieForm({ ...movieForm, videoUrl: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
              <input
                type="url"
                placeholder="Poster URL"
                value={movieForm.poster}
                onChange={(e) => setMovieForm({ ...movieForm, poster: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Duration (e.g. 95 min)"
                value={movieForm.duration}
                onChange={(e) => setMovieForm({ ...movieForm, duration: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1558C9] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1045A1] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Submit Movie
            </button>
          </form>
        </div>
      )}

      {/* Comments */}
      {activeTab === 'comments' && (
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
            <MessageSquare className="h-4 w-4 text-[#6DA2FF]" /> Comments on Your Content
          </h2>
          {comments.length === 0 ? (
            <p className="mt-3 text-xs text-[#8496B8]">No comments on your titles yet.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {comments.map((c) => (
                <div key={c._id} className="rounded-xl border border-[#1C2640] bg-[#030407] p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">{c.authorName}</span>
                    <span className="text-[#8496B8]">{c.targetId}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#CBD5E8]">{c.content}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AdminArtistsRbacTab({ mode = 'artists' }) {
  const { account } = useAuth();
  const canPromote = account?.role === 'super_admin' || (account?.role === 'admin' && !account.permissions?.length);
  const [artistsData, setArtistsData] = useState({
    applications: [],
    artists: [],
    pendingContent: [],
  });
  const [staffData, setStaffData] = useState({
    staff: [],
    roles: [],
    allPermissions: [],
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [promotionIdentifier, setPromotionIdentifier] = useState('');
  const [promotionCandidate, setPromotionCandidate] = useState(null);
  const [promotionRole, setPromotionRole] = useState('admin');
  const [promotionPermissions, setPromotionPermissions] = useState(['dashboard', 'donghua', 'episodes', 'analytics']);
  const [promotionBusy, setPromotionBusy] = useState(false);
  const [promotionError, setPromotionError] = useState('');

  const [newStaff, setNewStaff] = useState({
    mobileNumber: '',
    displayName: '',
    password: '',
    role: 'sub_admin',
    permissions: ['dashboard', 'donghua', 'episodes', 'analytics'],
  });

  const [showAddArtist, setShowAddArtist] = useState(false);
  const [editingArtistId, setEditingArtistId] = useState('');
  const [showArtistPw, setShowArtistPw] = useState(false);
  const [artistForm, setArtistForm] = useState({
    fullName: '',
    username: '',
    status: 'active',
    email: '',
    countryCode: '+91',
    mobileNumber: '',
    password: '',
    gender: '',
    dob: '',
    language: 'Tamil',
    bio: '',
    address: '',
    avatarUrl: '',
  });

  async function loadData() {
    setLoading(true);
    try {
      if (mode === 'artists') {
        const res = await api.getAdminArtists();
        setArtistsData({
          applications: res?.applications || [],
          artists: res?.artists || [],
          pendingContent: res?.pendingContent || [],
        });
      } else {
        const res = await api.getAdminStaff();
        setStaffData({
          staff: res?.staff || [],
          roles: res?.roles || [],
          allPermissions: res?.allPermissions || [],
        });
      }
    } catch (err) {
      setFeedback(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  async function handleReviewApplication(id, action) {
    const reviewNote =
      action === 'reject' ? window.prompt('Optional rejection reason:') || '' : '';
    try {
      await api.reviewArtistApplication(id, { action, reviewNote });
      setFeedback(`Application ${action}d successfully.`);
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Action failed');
    }
  }

  async function handleToggleArtistSuspend(userId, suspended) {
    try {
      await api.updateArtistStatus(userId, suspended);
      setFeedback(`Artist ${suspended ? 'suspended' : 'reactivated'}.`);
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to update artist status');
    }
  }

  async function handleReviewContent(contentType, id, approvalStatus) {
    const approvalNote =
      approvalStatus === 'rejected' ? window.prompt('Rejection note for artist:') || '' : '';
    try {
      await api.reviewContentApproval(contentType, id, { approvalStatus, approvalNote });
      setFeedback(`Content ${approvalStatus}.`);
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to review content');
    }
  }

  function toggleNewStaffPermission(perm) {
    setNewStaff((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  }

  async function handleCreateStaff(e) {
    e.preventDefault();
    setFeedback('');
    try {
      await api.createAdminStaff(newStaff);
      setNewStaff({
        mobileNumber: '',
        displayName: '',
        password: '',
        role: 'sub_admin',
        permissions: ['dashboard', 'donghua', 'episodes', 'analytics'],
      });
      setFeedback('Staff / Sub-Admin account created!');
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to create staff');
    }
  }

  async function handleLookupPromotion(e) {
    e.preventDefault();
    if (!promotionIdentifier.trim() || promotionBusy) return;
    setPromotionBusy(true);
    setPromotionCandidate(null);
    setPromotionError('');
    try {
      setPromotionCandidate(await api.findStaffPromotionCandidate(promotionIdentifier.trim()));
    } catch (err) {
      setPromotionError(err.message || 'Existing user not found.');
    } finally {
      setPromotionBusy(false);
    }
  }

  async function handlePromoteExisting() {
    const candidate = promotionCandidate?.candidate;
    if (promotionBusy || !promotionCandidate?.eligible || !candidate?.id) return;
    if (!window.confirm('Grant ' + promotionRole + ' access to ' + candidate.displayName + ' (' + candidate.mobileNumber + ')? They can sign in with their existing credentials.')) return;
    setPromotionBusy(true);
    setPromotionError('');
    try {
      await api.promoteExistingUser({
        userId: candidate.id, role: promotionRole,
        permissions: promotionRole === 'admin' ? [] : promotionPermissions,
      });
      setPromotionCandidate(null);
      setPromotionIdentifier('');
      setFeedback('Existing user promoted successfully. Ask them to sign out and sign in again.');
      await loadData();
    } catch (err) {
      setPromotionError(err.message || 'Unable to promote existing user.');
    } finally {
      setPromotionBusy(false);
    }
  }

  async function handleToggleStaffActive(staffMember) {
    try {
      await api.updateAdminStaff(staffMember.id, { active: !staffMember.active });
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to update staff');
    }
  }

  async function handleDeleteStaff(member) {
    if (!window.confirm(member.linkedUser ? 'Remove staff access? The original user account and data will be retained.' : 'Delete this staff account?')) return;
    const id = member.id;
    try {
      await api.deleteAdminStaff(id);
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to delete staff');
    }
  }

  async function handleSaveArtist(e) {
    e.preventDefault();
    setFeedback('');
    try {
      if (editingArtistId) {
        await api.updateAdminArtist(editingArtistId, artistForm);
        setFeedback('Artist account updated successfully.');
      } else {
        await api.createAdminArtist(artistForm);
        setFeedback('Artist account created successfully! They can now log in.');
      }
      setShowAddArtist(false);
      setEditingArtistId('');
      setArtistForm({
        fullName: '',
        username: '',
        status: 'active',
        email: '',
        countryCode: '+91',
        mobileNumber: '',
        password: '',
        gender: '',
        dob: '',
        language: 'Tamil',
        bio: '',
        address: '',
        avatarUrl: '',
      });
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to save artist account');
    }
  }

  function handleStartEditArtist(artist) {
    setEditingArtistId(artist.id);
    setShowAddArtist(true);
    setArtistForm({
      fullName: artist.artistProfile?.artistName || artist.displayName || '',
      username: artist.username || '',
      status: artist.artistSuspended ? 'inactive' : 'active',
      email: artist.email || '',
      countryCode: artist.countryCode || '+91',
      mobileNumber: artist.mobileNumber || '',
      password: '',
      gender: artist.gender || '',
      dob: artist.dob || '',
      language: artist.preferredLanguage || 'Tamil',
      bio: artist.bio || artist.artistProfile?.bio || '',
      address: artist.address || '',
      avatarUrl: artist.avatarUrl || '',
    });
  }

  async function handleDeleteArtist(id) {
    if (!window.confirm('Delete this Artist account permanently?')) return;
    try {
      await api.deleteAdminArtist(id);
      setFeedback('Artist account deleted.');
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to delete artist');
    }
  }

  if (loading) {
    return <div className="h-64 rounded-2xl skeleton-shimmer" />;
  }

  if (mode === 'artists') {
    return (
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300">
            {feedback}
          </div>
        )}

        {/* Pending Artist Content Approval */}
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <Sparkles className="h-4 w-4 text-[#D4FF24]" /> Pending Artist Content Approval (
            {artistsData.pendingContent.length})
          </h2>
          {artistsData.pendingContent.length === 0 ? (
            <p className="mt-3 text-xs text-[#8496B8]">No pending artist submissions.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {artistsData.pendingContent.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                >
                  <div>
                    <span className="rounded bg-[#1558C9]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-[#6DA2FF]">
                      {item.contentType}
                    </span>
                    <p className="mt-1 font-display text-sm font-bold text-white">{item.title}</p>
                    <p className="text-xs text-[#8496B8]">By Artist: {item.artistName || 'Artist'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReviewContent(item.contentType, item.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewContent(item.contentType, item.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Artist Applications */}
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <UserCheck className="h-4 w-4 text-[#6DA2FF]" /> Artist Applications (
            {artistsData.applications.length})
          </h2>
          {artistsData.applications.length === 0 ? (
            <p className="mt-3 text-xs text-[#8496B8]">No artist applications yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {artistsData.applications.map((app) => (
                <div
                  key={app._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {app.artistName}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          app.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : app.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {app.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#8496B8]">
                      Mobile: {app.mobileNumber} {app.portfolioUrl ? `• ${app.portfolioUrl}` : ''}
                    </p>
                    {app.bio && <p className="mt-1 text-xs text-[#CBD5E8]">{app.bio}</p>}
                  </div>
                  {app.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewApplication(app._id, 'approve')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                      >
                        Approve Artist
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewApplication(app._id, 'reject')}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Approved Artists Directory & Add Artist */}
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Artists ({artistsData.artists.length})
              </h2>
              <p className="text-xs text-[#8496B8]">
                Create, edit, suspend, or reset passwords for Artist accounts with Studio access.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingArtistId('');
                setShowAddArtist((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1558C9] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1045A1]"
            >
              <UserPlus className="h-4 w-4" />
              {showAddArtist && !editingArtistId ? 'Close Form' : 'Add Artist'}
            </button>
          </div>

          {showAddArtist && (
            <form
              onSubmit={handleSaveArtist}
              className="space-y-4 rounded-2xl border border-[#1558C9]/40 bg-[#030407] p-4 sm:p-5"
            >
              <h3 className="font-display text-sm font-bold text-[#D4FF24]">
                {editingArtistId ? 'Edit Artist Account' : 'Add Artist — Personal Info'}
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Full Name Here..."
                    value={artistForm.fullName}
                    onChange={(e) => setArtistForm({ ...artistForm, fullName: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    User Name (Auto generated if empty)
                  </label>
                  <input
                    type="text"
                    placeholder="Auto generated if empty"
                    value={artistForm.username}
                    onChange={(e) => setArtistForm({ ...artistForm, username: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    Status *
                  </label>
                  <select
                    value={artistForm.status}
                    onChange={(e) => setArtistForm({ ...artistForm, status: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="Email Here..."
                    value={artistForm.email}
                    onChange={(e) => setArtistForm({ ...artistForm, email: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">Code</label>
                    <input
                      type="text"
                      value={artistForm.countryCode}
                      onChange={(e) => setArtistForm({ ...artistForm, countryCode: e.target.value })}
                      className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                      Mobile Number *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Mobile Number Here..."
                      value={artistForm.mobileNumber}
                      onChange={(e) =>
                        setArtistForm({ ...artistForm, mobileNumber: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    {editingArtistId ? 'New Password (optional)' : 'Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showArtistPw ? 'text' : 'password'}
                      required={!editingArtistId}
                      minLength={6}
                      placeholder="Password Here..."
                      value={artistForm.password}
                      onChange={(e) => setArtistForm({ ...artistForm, password: e.target.value })}
                      className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 pr-9 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowArtistPw((v) => !v)}
                      className="absolute right-2.5 top-2 text-[#8496B8] hover:text-white"
                    >
                      {showArtistPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">Gender</label>
                  <select
                    value={artistForm.gender}
                    onChange={(e) => setArtistForm({ ...artistForm, gender: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={artistForm.dob}
                    onChange={(e) => setArtistForm({ ...artistForm, dob: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">Language</label>
                  <select
                    value={artistForm.language}
                    onChange={(e) => setArtistForm({ ...artistForm, language: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  >
                    <option value="Tamil">Tamil</option>
                    <option value="English">English</option>
                    <option value="Chinese">Chinese</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">
                    Profile Image URL (optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={artistForm.avatarUrl}
                    onChange={(e) => setArtistForm({ ...artistForm, avatarUrl: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">Bio</label>
                  <textarea
                    rows={2}
                    placeholder="Bio Here..."
                    value={artistForm.bio}
                    onChange={(e) => setArtistForm({ ...artistForm, bio: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#94A3C0]">Address</label>
                  <textarea
                    rows={2}
                    placeholder="Address Here..."
                    value={artistForm.address}
                    onChange={(e) => setArtistForm({ ...artistForm, address: e.target.value })}
                    className="w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddArtist(false);
                    setEditingArtistId('');
                  }}
                  className="rounded-xl border border-[#1C2640] bg-[#0B0E17] px-4 py-2 text-xs font-bold text-[#CBD5E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4FF24] px-5 py-2 text-xs font-extrabold text-[#030407] hover:brightness-95"
                >
                  {editingArtistId ? 'Update Artist' : 'Create Artist Account'}
                </button>
              </div>
            </form>
          )}

          {artistsData.artists.length === 0 ? (
            <p className="mt-3 text-xs text-[#8496B8]">No artists yet. Click &ldquo;Add Artist&rdquo; to create one.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {artistsData.artists.map((artist) => (
                <div
                  key={artist.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-sm font-bold text-white">
                        {artist.artistProfile?.artistName || artist.displayName}
                      </p>
                      {artist.username && (
                        <span className="text-[11px] font-semibold text-[#6DA2FF]">
                          @{artist.username}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          artist.artistSuspended
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {artist.artistSuspended ? 'Inactive' : 'Active'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#8496B8]">
                      {artist.mobileNumber} {artist.email ? `• ${artist.email}` : ''} • Titles:{' '}
                      {artist.contentCount} • Views: {artist.totalViews}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartEditArtist(artist)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#1C2640] bg-[#0B0E17] px-3 py-1.5 text-xs font-bold text-[#CBD5E8] hover:border-[#1558C9]"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleArtistSuspend(artist.id, !artist.artistSuspended)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        artist.artistSuspended
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      {artist.artistSuspended ? 'Activate' : 'Deactivate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteArtist(artist.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300">
          {feedback}
        </div>
      )}

      {canPromote && (
        <section className="space-y-4 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <UserCheck className="h-4 w-4 text-[#D4FF24]" /> Promote Existing User to Admin / Staff
          </h2>
          <p className="text-xs text-[#8496B8]">Find an existing account by its mobile number, email or username. Its wallet, purchases and watch history are preserved.</p>
          <form onSubmit={handleLookupPromotion} className="flex flex-wrap gap-2">
            <input required type="text" maxLength={254} aria-label="Existing user mobile, email or username"
              placeholder="Mobile / Email / Username" value={promotionIdentifier} disabled={promotionBusy}
              onChange={e => { setPromotionIdentifier(e.target.value); setPromotionCandidate(null); setPromotionError(''); }}
              className="min-w-[180px] flex-1 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white" />
            <button type="submit" disabled={promotionBusy || !promotionIdentifier.trim()}
              className="rounded-xl bg-[#1558C9] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              {promotionBusy ? 'Working…' : 'Find Existing User'}
            </button>
          </form>
          {promotionError && <p role="alert" className="text-xs text-rose-300">{promotionError}</p>}
          {promotionCandidate?.candidate && (
            <div className="space-y-3 rounded-xl border border-[#1C2640] bg-[#030407] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-white">{promotionCandidate.candidate.displayName}</p>
                  <p className="text-xs text-[#8496B8]">{promotionCandidate.candidate.mobileNumber}{promotionCandidate.candidate.email ? ' • ' + promotionCandidate.candidate.email : ''}</p>
                </div>
                <span className="rounded bg-[#1558C9]/25 px-2 py-1 text-[10px] font-bold uppercase text-[#6DA2FF]">{promotionCandidate.candidate.role}</span>
              </div>
              {!promotionCandidate.eligible ? <p className="text-xs text-amber-300">{promotionCandidate.reason}</p> : (
                <>
                  <label className="block text-xs font-semibold text-[#8496B8]">New staff role
                    <select value={promotionRole} disabled={promotionBusy} onChange={e => setPromotionRole(e.target.value)}
                      className="mt-1 block w-full rounded-xl border border-[#1C2640] bg-[#0B0E17] px-3 py-2 text-xs text-white sm:w-auto">
                      {staffData.roles.filter(role => role !== 'super_admin').map(role => <option key={role} value={role}>{role === 'admin' ? 'Admin (Full Access)' : role.replaceAll('_', ' ')}</option>)}
                    </select>
                  </label>
                  {promotionRole !== 'admin' && <div className="flex flex-wrap gap-2">
                    {staffData.allPermissions.map(perm => (
                      <button key={perm} type="button" disabled={promotionBusy} aria-pressed={promotionPermissions.includes(perm)}
                        onClick={() => setPromotionPermissions(prev => prev.includes(perm) ? prev.filter(p => p !== perm) : [...prev, perm])}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${promotionPermissions.includes(perm) ? 'border-[#D4FF24] bg-[#D4FF24]/15 text-[#D4FF24]' : 'border-[#1C2640] text-[#8496B8]'}`}>
                        {perm}
                      </button>
                    ))}
                  </div>}
                  <p className="text-xs text-[#8496B8]">After promotion, sign out and sign in again. Staff credentials are initially the same; future public user password resets do not reset admin credentials.</p>
                  <button type="button" onClick={handlePromoteExisting} disabled={promotionBusy}
                    className="rounded-xl bg-[#D4FF24] px-4 py-2 text-xs font-extrabold text-[#030407] disabled:opacity-50">
                    Promote Existing User
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Create Sub-Admin / Staff */}
      <form
        onSubmit={handleCreateStaff}
        className="space-y-4 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue"
      >
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <UserPlus className="h-4 w-4 text-[#D4FF24]" /> Create Sub-Admin / Staff Account
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Mobile / Login ID"
            value={newStaff.mobileNumber}
            onChange={(e) => setNewStaff({ ...newStaff, mobileNumber: e.target.value })}
            className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            required
            placeholder="Display Name"
            value={newStaff.displayName}
            onChange={(e) => setNewStaff({ ...newStaff, displayName: e.target.value })}
            className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6)"
            value={newStaff.password}
            onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
            className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <select
            value={newStaff.role}
            onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
            className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
          >
            {(staffData.roles || ['sub_admin', 'content_manager', 'moderator', 'support_staff']).map(
              (r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              )
            )}
          </select>
        </div>

        <div>
          <p className="mb-2 text-xs font-bold text-[#8496B8]">Granular Permissions:</p>
          <div className="flex flex-wrap gap-2">
            {(staffData.allPermissions || []).map((perm) => {
              const checked = newStaff.permissions.includes(perm);
              return (
                <button
                  key={perm}
                  type="button"
                  onClick={() => toggleNewStaffPermission(perm)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    checked
                      ? 'border-[#D4FF24] bg-[#D4FF24]/15 text-[#D4FF24]'
                      : 'border-[#1C2640] bg-[#030407] text-[#8496B8]'
                  }`}
                >
                  {perm}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          className="rounded-xl bg-[#1558C9] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#1045A1]"
        >
          Create Staff Account
        </button>
      </form>

      {/* Staff List */}
      <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <Shield className="h-4 w-4 text-[#6DA2FF]" /> Admin &amp; Staff Accounts (
          {staffData.staff.length})
        </h2>
        <div className="mt-4 space-y-3">
          {staffData.staff.map((member) => (
            <div
              key={member.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-white">
                    {member.displayName}
                  </span>
                  <span className="rounded bg-[#1558C9]/25 px-2 py-0.5 text-[10px] font-bold uppercase text-[#6DA2FF]">
                    {member.role}
                  </span>
                  {member.linkedUser && <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">Linked User</span>}
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      member.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {member.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#8496B8]">
                  ID: {member.mobileNumber} • Permissions:{' '}
                  {member.role === 'super_admin' || (member.role === 'admin' && !member.permissions?.length)
                    ? 'Full Access'
                    : (member.permissions || []).join(', ') || 'None'}
                </p>
              </div>

              {member.role !== 'super_admin' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleStaffActive(member)}
                    className="rounded-lg border border-[#1C2640] bg-[#0B0E17] px-3 py-1.5 text-xs font-bold text-[#CBD5E8] hover:border-[#1558C9]"
                  >
                    {member.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteStaff(member)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {member.linkedUser ? 'Remove Staff Access' : 'Remove'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

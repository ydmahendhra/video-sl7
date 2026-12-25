import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';

export default function AdminArtistsRbacTab({ mode = 'artists' }) {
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

  const [newStaff, setNewStaff] = useState({
    mobileNumber: '',
    displayName: '',
    password: '',
    role: 'sub_admin',
    permissions: ['dashboard', 'donghua', 'episodes', 'analytics'],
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

  async function handleToggleStaffActive(staffMember) {
    try {
      await api.updateAdminStaff(staffMember.id, { active: !staffMember.active });
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to update staff');
    }
  }

  async function handleDeleteStaff(id) {
    if (!window.confirm('Delete this staff account?')) return;
    try {
      await api.deleteAdminStaff(id);
      await loadData();
    } catch (err) {
      setFeedback(err.message || 'Failed to delete staff');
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

        {/* Approved Artists Directory */}
        <section className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
          <h2 className="font-display text-base font-bold text-white">
            Approved Artists ({artistsData.artists.length})
          </h2>
          {artistsData.artists.length === 0 ? (
            <p className="mt-3 text-xs text-[#8496B8]">No approved artists yet.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {artistsData.artists.map((artist) => (
                <div
                  key={artist.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407] p-3"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-white">
                      {artist.artistProfile?.artistName || artist.displayName}
                    </p>
                    <p className="text-xs text-[#8496B8]">
                      {artist.mobileNumber} • Titles: {artist.contentCount} • Views: {artist.totalViews}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleArtistSuspend(artist.id, !artist.artistSuspended)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      artist.artistSuspended
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'border border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                    }`}
                  >
                    {artist.artistSuspended ? 'Reactivate Artist' : 'Suspend Artist'}
                  </button>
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
                    onClick={() => handleDeleteStaff(member.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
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

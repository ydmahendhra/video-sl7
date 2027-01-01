import { useCallback, useEffect, useState } from 'react';
import { Clock, Coins, Edit3, PlusCircle, Save, Trash2 } from 'lucide-react';
import { api } from '../api/client';

const EMPTY_PROVIDER = {
  name: '',
  shortUrl: '',
  apiKey: '',
  apiEndpoint: '',
  legacyReturnUrl: '',
  launchMode: 'direct',
  silverReward: 5,
  active: true,
};

export default function AdminRewardProvidersTab({ showNotice }) {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_PROVIDER);
  const [saving, setSaving] = useState(false);
  const [resetHours, setResetHours] = useState({});
  const [savingTimings, setSavingTimings] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.getAdminRewardProviders();
      const entries = Array.isArray(list) ? list : [];
      setProviders(entries);
      setResetHours(Object.fromEntries(entries.map(p => [p.id, String(Number(p.cooldownMinutes) / 60)])));
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to load reward providers');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmedUrl = String(form.shortUrl || '').trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      showNotice?.('error', 'Redirect URL must start with http:// or https://');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name,
        shortUrl: trimmedUrl,
        silverReward: Number(form.silverReward),
        active: Boolean(form.active),
        launchMode: form.launchMode,
        apiEndpoint: String(form.apiEndpoint || '').trim(),
        ...(form.launchMode === 'direct' ? { legacyReturnUrl: String(form.legacyReturnUrl || '').trim() } : {}),
        ...(String(form.apiKey || '').trim() ? { apiKey: String(form.apiKey).trim() } : {}),
      };
      if (editingId) {
        await api.updateAdminRewardProvider(editingId, payload);
        showNotice?.('success', `Saved changes for "${form.name}".`);
      } else {
        await api.createAdminRewardProvider(payload);
        showNotice?.('success', `Added reward provider "${form.name}".`);
      }
      setEditingId(null);
      setForm(EMPTY_PROVIDER);
      await loadData();
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to save reward provider');
    } finally {
      setSaving(false);
    }
  }

  async function saveResetTimings(e) {
    e.preventDefault();
    const changes = providers.filter(p => Math.round(Number(resetHours[p.id]) * 60) !== Number(p.cooldownMinutes));
    if (!changes.length) {
      showNotice?.('success', 'Reset timings are already saved.');
      return;
    }
    if (changes.some(p => resetHours[p.id] === '' || !Number.isFinite(Number(resetHours[p.id])) || Number(resetHours[p.id]) < 0 || Number(resetHours[p.id]) > 168)) {
      showNotice?.('error', 'Enter a reset duration between 0 and 168 hours for each ad.');
      return;
    }
    setSavingTimings(true);
    try {
      // Save only the timings. Never overwrite advertisement URLs, keys,
      // coin amounts, activation state or settings from the other form.
      const results = await Promise.allSettled(changes.map(p =>
        api.updateAdminRewardProvider(p.id, { cooldownMinutes: Math.round(Number(resetHours[p.id]) * 60) })
      ));
      const failures = results.filter(r => r.status === 'rejected').length;
      showNotice?.(failures ? 'error' : 'success', failures
        ? `${changes.length - failures} timing(s) saved; ${failures} failed. Please retry those ads.`
        : 'Ad reset timings saved successfully.');
      await loadData();
    } finally { setSavingTimings(false); }
  }

  const previewReward = Number.isFinite(Number(form.silverReward))
    ? Math.max(0, Math.round(Number(form.silverReward) * 100) / 100)
    : 0;

  return (
    <section className="space-y-6">
      {/* Per-slot timing control is independent of link/coin editing. */}
      <div className="rounded-2xl border border-[#243252] bg-[#0B0E17] p-5 shadow-cardBlue" id="ad-reset-timings">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-white">
              <Clock className="h-5 w-5 text-[#6DA2FF]" /> Ad Reset Timings
            </h2>
            <p className="mt-1 text-xs text-[#8496B8]">Each user’s countdown begins after a successful Silver Coin claim. Existing countdowns stay intact; new claims use the saved timing.</p>
          </div>
          <button type="button" disabled={loading || savingTimings}
            onClick={() => setResetHours(Object.fromEntries(providers.map(p => [p.id, String(Number(p.defaultCooldownMinutes) / 60)])))}
            className="rounded-lg border border-[#243252] px-3 py-1.5 text-xs font-semibold text-[#CBD5E8] hover:border-[#6DA2FF] disabled:opacity-50">Use Default Timings</button>
        </div>
        {loading ? <p className="mt-4 text-xs text-[#8496B8]">Loading reset timings...</p> : providers.length === 0 ? (
          <p className="mt-4 text-xs text-[#8496B8]">Add a reward advertisement below to configure its reset time.</p>
        ) : (
          <form onSubmit={saveResetTimings} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {providers.map((p, idx) => (
                <div key={p.id} className="rounded-xl border border-[#243252] bg-[#080C15] p-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-extrabold text-white text-xs">Ad {p.slot || idx + 1}</span>
                    <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold text-blue-300">{Number(p.cooldownMinutes) / 60}h saved</span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[#8496B8]" title={p.name}>{p.name}</p>
                  <label className="mt-3 block text-[11px] font-semibold text-slate-300">Reset after (hours)
                    <input type="number" min="0" max="168" step="any" required
                      aria-label={`Ad ${p.slot || idx + 1} reset hours`}
                      value={resetHours[p.id] ?? ''}
                      onChange={e => setResetHours(prev => ({ ...prev, [p.id]: e.target.value }))}
                      className="mt-1 w-full rounded-lg border border-[#1C2640] bg-[#030407] p-2 text-sm font-bold text-white focus:border-[#6DA2FF] focus:outline-none"/>
                  </label>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={savingTimings}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D4FF24] px-4 py-2.5 text-xs font-extrabold text-[#030407] hover:brightness-95 disabled:opacity-60">
                <Save className="h-4 w-4" /> {savingTimings ? 'Saving...' : 'Save Reset Timings'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Add / Edit Reward Provider */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-extrabold text-white">
              {editingId ? `Edit Provider — ${form.name}` : 'Add New Reward Advertisement'}
            </h2>
            <p className="text-xs text-[#8496B8]">
              Each ad slot has its own URL. The same provider name can be used in multiple slots; choose Direct URL to open exactly the saved link.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY_PROVIDER);
              }}
              className="text-xs font-semibold text-[#8496B8] hover:text-white"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Provider Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. VPLink"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Advertisement Redirect URL
              </label>
              <input
                type="url"
                placeholder="https://..."
                value={form.shortUrl}
                onChange={(e) => setForm({ ...form, shortUrl: e.target.value, legacyReturnUrl: '' })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white focus:border-[#1558C9] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Provider API Key {editingId ? '(leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder={editingId ? '•••••••• (unchanged if blank)' : 'Paste provider API key'}
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 font-mono text-xs text-white focus:border-[#1558C9] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Coins className="h-3.5 w-3.5 text-slate-300" />
                Silver Coins Per Successful Completion
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g. 1.5, 3.5, 5"
                value={form.silverReward}
                onChange={(e) => setForm({ ...form, silverReward: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs font-bold text-[#D4FF24] focus:border-[#1558C9] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="text-xs font-bold text-slate-300">
              Redirect mode
              <select value={form.launchMode} onChange={(e) => setForm({ ...form, launchMode: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white">
                <option value="direct">Direct URL — use the saved short link</option>
                <option value="api">API-generated URL — generate a new short link</option>
              </select>
            </label>
            {form.launchMode === 'api' && (
              <label className="text-xs font-bold text-slate-300">
                Shortener API endpoint (optional)
                <input type="url" placeholder="https://provider.example/api" value={form.apiEndpoint}
                  onChange={(e) => setForm({ ...form, apiEndpoint: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white" />
              </label>
            )}
          </div>

          {form.launchMode === 'direct' && editingId && (
            <label className="block text-xs font-bold text-slate-300">
              Existing completion URL (optional provider verification)
              <input
                type="url" value={form.legacyReturnUrl || ''}
                onChange={e => setForm({ ...form, legacyReturnUrl: e.target.value })}
                placeholder="https://www.donghuatamil.site/watch-ad-complete/..."
                className="mt-1 w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-400">
                Optional: paste the provider's actual old Donghua Tamil completion URL if you want callback verification. Otherwise the website's timed-visit reward works automatically without the API, old URL or individual admin approval.
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1C2640] bg-[#030407]/70 px-3.5 py-2.5">
            <p className="text-xs text-[#CBD5E8]">
              <span className="font-semibold text-[#8496B8]">Reward Preview:</span> User will
              receive{' '}
              <span className="font-extrabold text-[#D4FF24]">{previewReward} Silver Coins</span>{' '}
              after a successful return or timed link visit. No individual admin approval.
            </p>
            <div className="flex items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-white">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#1558C9]"
                />
                {form.active ? 'Active' : 'Inactive'}
              </label>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-5 py-2 text-xs font-extrabold text-[#030407] hover:brightness-95 disabled:opacity-60"
              >
                {editingId ? <Save className="h-3.5 w-3.5" /> : <PlusCircle className="h-3.5 w-3.5" />}
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Provider'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Simple Provider Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-white">
            Silver Coin Reward Providers ({providers.length})
          </h3>
          <span className="text-[11px] text-[#8496B8]">
            Credits Silver Coin wallet exclusively
          </span>
        </div>

        {loading ? (
          <p className="text-xs text-[#8496B8]">Loading providers...</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {providers.map((p, idx) => (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-4 shadow-cardBlue"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-extrabold text-white">
                      {p.name} — Ad {String(p.slot || idx + 1).padStart(2, '0')}
                    </h4>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateAdminRewardProvider(p.id, { active: !p.active });
                        showNotice?.(
                          'success',
                          `${p.name} is now ${!p.active ? 'Active' : 'Inactive'}.`
                        );
                        await loadData();
                      }}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        p.active
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-slate-600/30 text-slate-300 border border-slate-500/30'
                      }`}
                    >
                      {p.active ? 'Active' : 'Inactive'}
                    </button>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-[#1C2640] bg-[#030407]/70 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#8496B8]">Silver Coin Reward</span>
                      <span className="inline-flex items-center gap-1 font-extrabold text-[#D4FF24]">
                        <Coins className="h-3.5 w-3.5 text-slate-300" />
                        {p.silverReward} Silver
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#8496B8]">API Connection</span>
                      <span
                        title={p.envVarName ? `Vercel Env: ${p.envVarName}` : ''}
                        className={`font-bold ${
                          p.apiKeyConfigured ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {p.launchMode === 'direct' ? 'Direct URL' : p.apiKeyConfigured ? 'Connected' : 'API Not Configured'}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-white/5">
                      <span className="block text-[10px] uppercase tracking-wider text-[#8496B8]">
                        Redirect URL
                      </span>
                      <p className="mt-0.5 break-all text-[11px] text-[#CBD5E8]">
                        {p.shortUrl || 'Not configured yet'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(p.id);
                      setForm({
                        name: p.name,
                        shortUrl: p.shortUrl || '',
                        apiKey: '',
                        apiEndpoint: p.apiEndpoint || '',
                        legacyReturnUrl: p.legacyReturnUrl || '',
                        launchMode: p.launchMode || 'direct',
                        silverReward: p.silverReward,
                        active: p.active,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1C2640] bg-[#111624] px-3 py-1.5 text-xs font-bold text-white hover:border-[#1558C9]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Delete ${p.name}?`)) return;
                      await api.deleteAdminRewardProvider(p.id);
                      showNotice?.('success', `Deleted provider "${p.name}".`);
                      await loadData();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

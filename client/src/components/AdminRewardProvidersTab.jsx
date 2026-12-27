import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, PlusCircle, Shield, Trash2 } from 'lucide-react';
import { api } from '../api/client';

const EMPTY_PROVIDER = {
  name: '',
  shortUrl: '',
  apiEndpoint: '',
  apiKey: '',
  silverReward: 5,
  verificationMethod: 'redirect_return',
  verificationDurationSec: 15,
  cooldownMinutes: 720,
  dailyClaimLimit: 1,
  displayOrder: 1,
  active: false,
};

export default function AdminRewardProvidersTab({ showNotice }) {
  const [providers, setProviders] = useState([]);
  const [adSettings, setAdSettings] = useState({
    bannersDisabled: true,
    socialBarEnabled: false,
    popunderEnabled: true,
    popunderIntervalHours: 24,
    nativeBannerBelowPlayer: true,
  });
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_PROVIDER);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [list, cfg] = await Promise.all([
        api.getAdminRewardProviders(),
        api.getAdminPaymentConfig().catch(() => null),
      ]);
      setProviders(Array.isArray(list) ? list : []);
      if (cfg) {
        setAdSettings({
          bannersDisabled: cfg.bannersDisabled ?? true,
          socialBarEnabled: cfg.socialBarEnabled ?? false,
          popunderEnabled: cfg.popunderEnabled ?? true,
          popunderIntervalHours: cfg.popunderIntervalHours ?? 24,
          nativeBannerBelowPlayer: cfg.nativeBannerBelowPlayer ?? true,
        });
      }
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
    setSaving(true);
    try {
      if (editingId) {
        await api.updateAdminRewardProvider(editingId, form);
        showNotice?.('success', `Updated reward provider "${form.name}".`);
      } else {
        await api.createAdminRewardProvider(form);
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

  async function handleTest(prov) {
    try {
      const res = await api.testAdminRewardProvider(prov.id);
      showNotice?.(res.ok ? 'success' : 'error', res.message);
    } catch (err) {
      showNotice?.('error', err.message || 'Test failed');
    }
  }

  async function handleSaveAdSettings() {
    try {
      await api.updateAdminAdSettings(adSettings);
      showNotice?.('success', 'Saved website-wide Advertisement Optimization settings.');
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to save ad settings');
    }
  }

  return (
    <section className="space-y-6">
      {/* Ad Optimization Panel */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
        <div className="mb-3 flex items-center gap-2">
          <Shield className="h-5 w-5 text-[#D4FF24]" />
          <h2 className="font-display text-lg font-extrabold text-white">
            Advertisement Revenue &amp; Frequency Optimization (Non-Subscribed Users)
          </h2>
        </div>
        <p className="mb-4 text-xs text-[#8496B8]">
          Ad-Free subscribers (₹69 Base Combo &amp; ₹99 Plus Combo) automatically have all general ads disabled.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={adSettings.bannersDisabled}
              onChange={(e) => setAdSettings({ ...adSettings, bannersDisabled: e.target.checked })}
            />
            Disable Low-CPM Banners (320×50, 300×250, 728×90, 468×60, 160×600)
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={adSettings.socialBarEnabled}
              onChange={(e) => setAdSettings({ ...adSettings, socialBarEnabled: e.target.checked })}
            />
            Enable Social Bar (Disabled for 48h test)
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={adSettings.nativeBannerBelowPlayer}
              onChange={(e) =>
                setAdSettings({ ...adSettings, nativeBannerBelowPlayer: e.target.checked })
              }
            />
            Single Native Banner Below Video Player
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={adSettings.popunderEnabled}
              onChange={(e) => setAdSettings({ ...adSettings, popunderEnabled: e.target.checked })}
            />
            Enable Popunder (Capped per user)
          </label>
          <div className="flex items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white">
            <span>Popunder Interval (hrs):</span>
            <input
              type="number"
              min={1}
              max={168}
              value={adSettings.popunderIntervalHours}
              onChange={(e) =>
                setAdSettings({ ...adSettings, popunderIntervalHours: e.target.value })
              }
              className="w-16 rounded border border-[#1C2640] bg-[#0B0E17] px-2 py-1 text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={handleSaveAdSettings}
            className="rounded-xl bg-[#1558C9] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#1045A1]"
          >
            Save Ad Optimization Rules
          </button>
        </div>
      </div>

      {/* Add / Edit URL Shortener Provider */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">
              {editingId ? 'Edit Silver Coin URL Shortener' : 'Add Silver Coin URL Shortener'}
            </h2>
            <p className="text-xs text-[#8496B8]">
              Supports unlimited providers and decimal Silver Coin rewards (e.g. 1.5, 3.5, 5).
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

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Provider Name (e.g. VPLink)"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="url"
              placeholder="Shortener URL (https://...)"
              value={form.shortUrl}
              onChange={(e) => setForm({ ...form, shortUrl: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="Silver Coin Reward (e.g. 3.5)"
              value={form.silverReward}
              onChange={(e) => setForm({ ...form, silverReward: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="url"
              placeholder="API Endpoint (Optional)"
              value={form.apiEndpoint}
              onChange={(e) => setForm({ ...form, apiEndpoint: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              placeholder="API Key (Optional, stored server-side)"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              min={0}
              placeholder="Cooldown (minutes)"
              value={form.cooldownMinutes}
              onChange={(e) => setForm({ ...form, cooldownMinutes: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              min={1}
              placeholder="Daily Claim Limit"
              value={form.dailyClaimLimit}
              onChange={(e) => setForm({ ...form, dailyClaimLimit: e.target.value })}
              className="rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-white">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Active
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-5 py-2 text-xs font-extrabold text-[#030407] hover:brightness-95"
            >
              <PlusCircle className="h-4 w-4" />
              {saving ? 'Saving...' : editingId ? 'Update Provider' : 'Add Provider'}
            </button>
          </div>
        </form>
      </div>

      {/* Providers List */}
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
        <h3 className="mb-4 font-display text-base font-bold text-white">
          Configured URL Shortener Providers ({providers.length})
        </h3>
        {loading ? (
          <p className="text-xs text-[#8496B8]">Loading providers...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1C2640] text-[11px] uppercase text-[#8496B8]">
                <tr>
                  <th className="px-3 py-2">Provider</th>
                  <th className="px-3 py-2">Reward</th>
                  <th className="px-3 py-2">Cooldown</th>
                  <th className="px-3 py-2">Claims (OK / Fail)</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2640]/60 text-[#CBD5E8]">
                {providers.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2.5 font-bold text-white">
                      {p.name}
                      <div className="max-w-[200px] truncate text-[10px] font-normal text-[#8496B8]">
                        {p.shortUrl || 'Not configured yet'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-extrabold text-[#D4FF24]">
                      +{p.silverReward} Silver
                    </td>
                    <td className="px-3 py-2.5">{p.cooldownMinutes}m</td>
                    <td className="px-3 py-2.5">
                      {p.totalSuccessClaims} / {p.totalFailedClaims}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateAdminRewardProvider(p.id, { active: !p.active });
                          await loadData();
                        }}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          p.active
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-600/30 text-slate-300'
                        }`}
                      >
                        {p.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTest(p)}
                          className="rounded border border-[#1C2640] px-2 py-1 text-[10px] font-bold text-[#7AB1FF] hover:border-[#1558C9]"
                        >
                          <CheckCircle2 className="mr-1 inline h-3 w-3" />
                          Test
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(p.id);
                            setForm({
                              name: p.name,
                              shortUrl: p.shortUrl || '',
                              apiEndpoint: p.apiEndpoint || '',
                              apiKey: '',
                              silverReward: p.silverReward,
                              verificationMethod: p.verificationMethod || 'redirect_return',
                              verificationDurationSec: p.verificationDurationSec || 15,
                              cooldownMinutes: p.cooldownMinutes ?? 720,
                              dailyClaimLimit: p.dailyClaimLimit ?? 1,
                              displayOrder: p.displayOrder ?? 0,
                              active: p.active,
                            });
                          }}
                          className="rounded border border-[#1C2640] p-1 text-[#8496B8] hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Delete ${p.name}?`)) return;
                            await api.deleteAdminRewardProvider(p.id);
                            await loadData();
                          }}
                          className="rounded border border-[#1C2640] p-1 text-[#8496B8] hover:text-rose-400"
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
    </section>
  );
}

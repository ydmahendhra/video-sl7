import { useCallback, useEffect, useState } from 'react';
import { Edit3, PlusCircle, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../api/client';

const EMPTY_PLAN = {
  name: '',
  priceInr: 69,
  baseGoldCoins: 65,
  bonusGoldCoins: 0,
  baseSilverCoins: 150,
  bonusSilverCoins: 0,
  adFree: true,
  adFreeDays: 30,
  badge: '',
  description: '',
  sortOrder: 1,
  active: true,
};

export default function AdminCoinPlansTab({ showNotice }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_PLAN);
  const [saving, setSaving] = useState(false);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.getAdminPlans();
      setPlans(Array.isArray(list) ? list : []);
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to load plans');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const totalGold = Math.max(0, Math.floor(Number(form.baseGoldCoins) || 0)) + Math.max(0, Math.floor(Number(form.bonusGoldCoins) || 0));
  const totalSilver =
    Math.round(
      (Math.max(0, Number(form.baseSilverCoins) || 0) + Math.max(0, Number(form.bonusSilverCoins) || 0)) *
        100
    ) / 100;

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await api.updateAdminPlan(editingId, form);
        showNotice?.('success', `Updated plan "${form.name}".`);
      } else {
        await api.createAdminPlan(form);
        showNotice?.('success', `Created plan "${form.name}".`);
      }
      setEditingId(null);
      setForm(EMPTY_PLAN);
      await loadPlans();
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to save plan');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(plan) {
    try {
      await api.updateAdminPlan(plan.id, { active: !plan.active });
      await loadPlans();
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to update status');
    }
  }

  async function handleDelete(plan) {
    if (!window.confirm(`Delete plan "${plan.name}"? Historical purchases remain intact.`)) return;
    try {
      await api.deleteAdminPlan(plan.id);
      showNotice?.('success', `Deleted plan "${plan.name}".`);
      await loadPlans();
    } catch (err) {
      showNotice?.('error', err.message || 'Failed to delete plan');
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">
              {editingId ? 'Edit Coin & Subscription Plan' : 'Create Coin & Subscription Plan'}
            </h2>
            <p className="text-xs text-[#8496B8]">
              Configure Gold Coins, decimal Silver Coins, bonuses, and 30-day Ad-Free subscription access.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY_PLAN);
              }}
              className="text-xs font-semibold text-[#8496B8] hover:text-white"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Plan Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Base Combo"
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Plan Price (₹) *</label>
              <input
                type="number"
                min={1}
                required
                value={form.priceInr}
                onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Plan Badge</label>
              <input
                type="text"
                value={form.badge}
                onChange={(e) => setForm({ ...form, badge: e.target.value })}
                placeholder="TOP PICK / 30-DAY AD-FREE"
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Base Gold Coins</label>
              <input
                type="number"
                min={0}
                value={form.baseGoldCoins}
                onChange={(e) => setForm({ ...form, baseGoldCoins: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Bonus Gold Coins</label>
              <input
                type="number"
                min={0}
                value={form.bonusGoldCoins}
                onChange={(e) => setForm({ ...form, bonusGoldCoins: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Base Silver Coins</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.baseSilverCoins}
                onChange={(e) => setForm({ ...form, baseSilverCoins: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Bonus Silver Coins</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.bonusSilverCoins}
                onChange={(e) => setForm({ ...form, bonusSilverCoins: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#1C2640] bg-[#111624] px-3 py-2 text-xs">
              <span className="text-[#8496B8]">Total Gold: </span>
              <span className="font-extrabold text-amber-300">{totalGold}</span>
              <span className="mx-2 text-[#1C2640]">|</span>
              <span className="text-[#8496B8]">Total Silver: </span>
              <span className="font-extrabold text-white">{totalSilver}</span>
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs font-bold text-white">
              <input
                type="checkbox"
                checked={form.adFree}
                onChange={(e) => setForm({ ...form, adFree: e.target.checked })}
              />
              Enable Ad-Free Access
            </label>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Ad-Free Days</label>
              <input
                type="number"
                min={0}
                disabled={!form.adFree}
                value={form.adFreeDays}
                onChange={(e) => setForm({ ...form, adFreeDays: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white disabled:opacity-40"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Display Order</label>
              <input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CBD5E8]">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-[#1C2640] bg-[#030407] px-3 py-2 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4FF24] px-5 py-2.5 text-xs font-extrabold text-[#030407] hover:brightness-95 disabled:opacity-50"
          >
            <PlusCircle className="h-4 w-4" />
            {saving ? 'Saving...' : editingId ? 'Update Plan' : 'Add New Plan'}
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue">
        <h3 className="mb-4 font-display text-base font-bold text-white">
          Active &amp; Archived Plans ({plans.length})
        </h3>
        {loading ? (
          <p className="text-xs text-[#8496B8]">Loading plans...</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {plans.map((p) => (
              <div key={p.id} className="rounded-xl border border-[#1C2640] bg-[#030407] p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-display text-sm font-extrabold text-white">{p.name}</span>
                    {p.badge && (
                      <span className="ml-2 rounded bg-[#D4FF24] px-2 py-0.5 text-[10px] font-extrabold text-[#030407]">
                        {p.badge}
                      </span>
                    )}
                    <p className="mt-1 text-lg font-extrabold text-[#D4FF24]">₹{p.priceInr}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(p)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      p.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {p.active ? 'Active' : 'Inactive'}
                  </button>
                </div>
                <div className="mt-2 space-y-1 text-[#CBD5E8]">
                  <p>Gold: {p.goldCoins} ({p.baseGoldCoins} + {p.bonusGoldCoins})</p>
                  <p>Silver: {p.silverCoins} ({p.baseSilverCoins} + {p.bonusSilverCoins})</p>
                  <p className="flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Ad-Free: {p.adFree ? `${p.adFreeDays} Days` : 'No'}
                  </p>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(p.id);
                      setForm({
                        name: p.name,
                        priceInr: p.priceInr,
                        baseGoldCoins: p.baseGoldCoins,
                        bonusGoldCoins: p.bonusGoldCoins,
                        baseSilverCoins: p.baseSilverCoins,
                        bonusSilverCoins: p.bonusSilverCoins,
                        adFree: p.adFree,
                        adFreeDays: p.adFreeDays || 30,
                        badge: p.badge || '',
                        description: p.description || '',
                        sortOrder: p.sortOrder || 0,
                        active: p.active,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1C2640] px-2.5 py-1 text-[11px] font-bold text-white hover:border-[#1558C9]"
                  >
                    <Edit3 className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1C2640] px-2.5 py-1 text-[11px] font-bold text-rose-400 hover:border-rose-500/40"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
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

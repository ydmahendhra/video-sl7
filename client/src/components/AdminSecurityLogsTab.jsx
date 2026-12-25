import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import { api } from '../api/client';

const STATUS_FILTERS = [
  { id: '', label: 'All Events' },
  { id: 'success', label: 'Success' },
  { id: 'failed', label: 'Failed' },
  { id: 'blocked', label: 'Blocked' },
];

export default function AdminSecurityLogsTab({ onNotice }) {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  async function handleFreshStartReset(e) {
    e.preventDefault();
    setResetting(true);
    try {
      const res = await api.runAdminFreshStartReset({
        confirmPhrase: resetPhrase.trim(),
        password: resetPassword,
      });
      setResetPhrase('');
      setResetPassword('');
      onNotice?.(
        'success',
        `Fresh Start Reset complete! Preserved ${res.preservedUsers} user/artist account(s). All test payments, coin claims & analytics are now 0.`
      );
      await loadLogs();
    } catch (err) {
      onNotice?.('error', err.message || 'Fresh Start Reset failed');
    } finally {
      setResetting(false);
    }
  }

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminAuditLogs({ page, limit: 25, status: statusFilter });
      setLogs(Array.isArray(data?.logs) ? data.logs : []);
      setTotal(Number(data?.total) || 0);
    } catch (err) {
      onNotice?.('error', err.message || 'Failed to load security audit logs');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, onNotice]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      {/* Super Admin Fresh Start Reset */}
      <section className="rounded-2xl border border-amber-500/35 bg-[#0b1120] p-5 sm:p-6 shadow-sm">
        <h3 className="flex items-center gap-2 text-base font-extrabold text-amber-300">
          <ShieldAlert className="h-5 w-5" />
          Fresh Start Analytics &amp; Testing Data Reset (Super Admin)
        </h3>
        <p className="mt-1 text-xs text-slate-300">
          Preserves all existing User, Artist, Admin, Content, CoinPackage &amp; PaymentConfig records while resetting old testing coin balances, test payments, ad claims, watch history, comments, and analytics to 0.
        </p>
        <form onSubmit={handleFreshStartReset} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            placeholder="Type FRESH_START_RESET"
            value={resetPhrase}
            onChange={(e) => setResetPhrase(e.target.value)}
            className="rounded-xl border border-white/15 bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <input
            type="password"
            required
            placeholder="Super Admin Password"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            className="rounded-xl border border-white/15 bg-[#030407] px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            disabled={resetting || resetPhrase.trim() !== 'FRESH_START_RESET'}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#030407] hover:bg-amber-400 disabled:opacity-50"
          >
            {resetting ? 'Resetting...' : 'Run Fresh Start Reset'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#0b1120] p-5 sm:p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-white">
            <ShieldCheck className="h-5 w-5 text-[#D4FF24]" />
            Admin Security &amp; Activity Logs ({total})
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Audit trail of Admin logins, failed attempts, coin modifications, content updates, and Smart Link changes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id || 'all'}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(f.id);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === f.id
                  ? 'bg-[#1558C9] text-white'
                  : 'border border-white/10 bg-[#030407] text-slate-300 hover:bg-white/10'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#030407] px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading security logs...</div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#030407]/60 py-10 text-center text-sm text-slate-400">
          No security events recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">Time</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Action</th>
                <th className="py-2.5 pr-3">Actor</th>
                <th className="py-2.5 pr-3">Details</th>
                <th className="py-2.5">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-400">
                    {log.createdAt ? new Date(log.createdAt).toLocaleString() : '-'}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        log.status === 'success'
                          ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                          : log.status === 'blocked'
                            ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                            : 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {log.status === 'success' ? (
                        <ShieldCheck className="h-3 w-3" />
                      ) : log.status === 'blocked' ? (
                        <ShieldOff className="h-3 w-3" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      {log.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#6DA2FF]">{log.action}</td>
                  <td className="py-2.5 pr-3 text-slate-200">
                    {log.actorName || log.actorMobile || 'System'}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-300 max-w-xs truncate" title={log.details}>
                    {log.details || '-'}
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-400">{log.ip || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 25 && (
        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span>
            Page {page} of {Math.ceil(total / 25)}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-white/15 bg-[#030407] px-3 py-1.5 font-bold text-white disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page * 25 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-white/15 bg-[#030407] px-3 py-1.5 font-bold text-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
    </div>
  );
}

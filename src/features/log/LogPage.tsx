import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AuditAction, AuditEntry, AuditTarget } from '../../domain/audit';
import { useStore } from '../../state/store';
import { ACTION_LABELS, EntryDetails, formatTime } from './LogEntries';

const TARGET_LABELS: Record<AuditTarget, string> = { record: 'Data', dimension: 'Configuration', data: 'All data', user: 'Users' };
const PAGE = 100;

const searchable = (e: AuditEntry) =>
  [e.title, e.userName, e.dimensionLabel ?? '', ...e.notes, ...e.changes.flatMap((c) => [c.label, c.beforeText, c.afterText])].join(' ').toLowerCase();

/** Audit log of every change, newest first. */
export function LogPage() {
  const { log, data, lookup } = useStore();
  const [dimId, setDimId] = useState('');
  const [action, setAction] = useState<AuditAction | ''>('');
  const [target, setTarget] = useState<AuditTarget | ''>('');
  const [user, setUser] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const users = useMemo(() => [...new Set(log.map((e) => e.userName))].sort(), [log]);
  // dimensions that appear in the log (including deleted ones, by their logged label)
  const dims = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of log)
      if (e.dimensionId) m.set(e.dimensionId, data.dimensions.find((d) => d.id === e.dimensionId)?.label ?? e.dimensionLabel ?? e.dimensionId);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [log, data.dimensions]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return log.filter(
      (e) =>
        (!dimId || e.dimensionId === dimId) &&
        (!action || e.action === action) &&
        (!target || e.target === target) &&
        (!user || e.userName === user) &&
        (!needle || searchable(e).includes(needle)),
    );
  }, [log, dimId, action, target, user, q]);

  const recordLink = (e: AuditEntry) =>
    e.target === 'record' && e.action !== 'delete' && !!e.recordId && !!lookup.record(e.recordId) ? `/data/${e.dimensionId}?record=${e.recordId}` : null;

  return (
    <div className="page">
      <main className="content">
        <div className="toolbar">
          <div>
            <h1>Log</h1>
            <p className="muted">Every change to data and configuration, with who made it and when.</p>
          </div>
        </div>

        <section className="card log-filters">
          <label className="mini">
            Area
            <select value={target} onChange={(e) => setTarget(e.target.value as AuditTarget | '')}>
              <option value="">All</option>
              {(Object.keys(TARGET_LABELS) as AuditTarget[]).map((t) => (
                <option key={t} value={t}>
                  {TARGET_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="mini">
            Dimension
            <select value={dimId} onChange={(e) => setDimId(e.target.value)}>
              <option value="">All</option>
              {dims.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="mini">
            Action
            <select value={action} onChange={(e) => setAction(e.target.value as AuditAction | '')}>
              <option value="">All</option>
              {(Object.keys(ACTION_LABELS) as AuditAction[]).map((a) => (
                <option key={a} value={a}>
                  {ACTION_LABELS[a]}
                </option>
              ))}
            </select>
          </label>
          <label className="mini">
            User
            <select value={user} onChange={(e) => setUser(e.target.value)}>
              <option value="">All</option>
              {users.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>
          <label className="mini grow">
            Search
            <input type="search" placeholder="record, value, note…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </section>

        {log.length === 0 ? (
          <p className="empty">Nothing logged yet. Changes you make from now on will appear here.</p>
        ) : (
          <div className="table-wrap">
            <table className="grid log-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>What</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, limit).map((e) => {
                  const link = recordLink(e);
                  return (
                    <tr key={e.id} className="no-hover">
                      <td className="nowrap">{formatTime(e.at)}</td>
                      <td className="nowrap">{e.userName}</td>
                      <td className="nowrap">
                        <span className={`action ${e.action}`}>{ACTION_LABELS[e.action]}</span>
                      </td>
                      <td>
                        <div className="muted small">{e.target === 'record' ? e.dimensionLabel : TARGET_LABELS[e.target]}</div>
                        {link ? <Link to={link}>{e.title}</Link> : e.title}
                      </td>
                      <td>
                        <EntryDetails entry={e} />
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr className="no-hover">
                    <td colSpan={5} className="empty">
                      No entries match the filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">
          {filtered.length === log.length ? `${log.length} entries` : `${filtered.length} of ${log.length} entries`}
          {filtered.length > limit && (
            <>
              {' · '}
              <button className="link" onClick={() => setLimit((l) => l + PAGE)}>
                Show more
              </button>
            </>
          )}
        </p>
      </main>
    </div>
  );
}

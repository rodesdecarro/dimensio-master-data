import type { AuditAction, AuditEntry } from '../../domain/audit';

export const ACTION_LABELS: Record<AuditAction, string> = { create: 'Created', update: 'Updated', delete: 'Deleted', replace: 'Replaced all data' };

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
}

/** The details of one log entry: field changes (before → after) and notes. */
export function EntryDetails({ entry }: { entry: AuditEntry }) {
  const showBefore = entry.action === 'update';
  return (
    <>
      {entry.changes.length > 0 && (
        <ul className="changes">
          {entry.changes.map((c) => (
            <li key={c.attributeId}>
              <span className="change-field">{c.label}</span>
              {showBefore && (
                <>
                  <span className="change-before">{c.beforeText || <em>empty</em>}</span>
                  <span className="muted">→</span>
                </>
              )}
              <span className={entry.action === 'delete' ? 'change-before' : 'change-after'}>
                {(entry.action === 'delete' ? c.beforeText : c.afterText) || <em>empty</em>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {entry.notes.length > 0 && (
        <ul className="notes">
          {entry.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Compact history list (used in the record view). */
export function HistoryList({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <p className="muted small">No changes logged yet.</p>;
  return (
    <ol className="history">
      {entries.map((e) => (
        <li key={e.id}>
          <div className="history-head">
            <span className={`action ${e.action}`}>{ACTION_LABELS[e.action]}</span>
            <span>{e.userName}</span>
            <span className="muted small">{formatTime(e.at)}</span>
          </div>
          <EntryDetails entry={e} />
        </li>
      ))}
    </ol>
  );
}

import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { findRecordUsages } from '../../domain/integrity';
import { renderRecord } from '../../domain/template';
import { newId, type DataRecord, type Dimension, type Values } from '../../domain/types';
import { useStore } from '../../state/store';
import { formatTime } from '../../domain/format';
import { HistoryList } from '../log/LogEntries';
import { RecordForm } from './RecordForm';

export type DialogState = { mode: 'new' } | { mode: 'view' | 'edit'; record: DataRecord } | null;

type Store = ReturnType<typeof useStore>;

/** Deletes a record after checking nothing references it and asking for confirmation. Returns true if deleted. */
export async function deleteRecordChecked(store: Store, dimension: Dimension, rec: DataRecord): Promise<boolean> {
  const usages = findRecordUsages(rec.id, store.data);
  if (usages.length) {
    const list = usages
      .slice(0, 10)
      .map((u) => `• ${u.dimension.label}: ${renderRecord(u.dimension, u.record, store.lookup)} (${u.attribute.label})`)
      .join('\n');
    alert(`Can't delete: this record is used by ${usages.length} other record(s):\n\n${list}`);
    return false;
  }
  if (!confirm(`Delete "${renderRecord(dimension, rec, store.lookup)}"?`)) return false;
  await store.deleteRecord(rec.id);
  return true;
}

/**
 * The record dialog: view (with created/updated info and history), edit, create and delete.
 * Used by the maintenance grid and the hierarchy viewer.
 */
export function RecordDialog({ dimension, state, onChange }: { dimension: Dimension; state: DialogState; onChange(s: DialogState): void }) {
  const store = useStore();
  const [showHistory, setShowHistory] = useState(false);
  if (!state) return null;

  // show the latest stored version (e.g. after an edit elsewhere refreshed the store)
  const record = state.mode === 'new' ? undefined : (store.lookup.record(state.record.id) ?? state.record);
  const close = () => onChange(null);

  const save = async (values: Values, existing?: DataRecord) => {
    const now = new Date().toISOString(); // the repository sets the final timestamps and user
    const rec: DataRecord = existing ? { ...existing, values } : { id: newId('rec'), dimensionId: dimension.id, values, createdAt: now, updatedAt: now };
    const saved = await store.saveRecord(rec);
    onChange({ mode: 'view', record: saved });
  };
  const remove = async (rec: DataRecord) => {
    if (await deleteRecordChecked(store, dimension, rec)) close();
  };
  const history = record ? store.log.filter((e) => e.recordId === record.id) : [];
  const canEdit = store.can('editData');
  // a viewer can't edit: show the record instead of an edit / new form
  const mode = canEdit ? state.mode : record ? 'view' : null;
  if (!mode) return null;

  return (
    <Modal onClose={close} title={!record ? `New ${dimension.label}` : `${dimension.label} · ${renderRecord(dimension, record, store.lookup)}`}>
      {mode === 'new' && (
        <RecordForm
          key="new"
          dimension={dimension}
          onSave={(v) => save(v)}
          actions={
            <button type="button" onClick={close}>
              Cancel
            </button>
          }
        />
      )}
      {mode === 'edit' && record && (
        <RecordForm
          key={`edit-${record.id}`}
          dimension={dimension}
          recordId={record.id}
          initial={record.values}
          onSave={(v) => save(v, record)}
          actions={
            <button type="button" onClick={() => onChange({ mode: 'view', record })}>
              Cancel
            </button>
          }
        />
      )}
      {mode === 'view' && record && (
        <>
          <RecordForm
            key={`view-${record.id}-${record.updatedAt}`}
            dimension={dimension}
            recordId={record.id}
            initial={record.values}
            readOnly
            actions={
              <>
                {canEdit && (
                  <button type="button" className="danger" onClick={() => void remove(record)}>
                    Delete
                  </button>
                )}
                <span className="spacer" />
                <button type="button" onClick={close}>
                  Close
                </button>
                {canEdit && (
                  <button type="button" className="primary" onClick={() => onChange({ mode: 'edit', record })}>
                    Edit
                  </button>
                )}
              </>
            }
          />
          <div className="record-meta">
            <p className="muted small">
              Created {formatTime(record.createdAt)}
              {record.createdBy && ` by ${record.createdBy}`}
              {record.updatedAt !== record.createdAt && (
                <>
                  {' · '}Updated {formatTime(record.updatedAt)}
                  {record.updatedBy && ` by ${record.updatedBy}`}
                </>
              )}
            </p>
            {store.can('viewLog') && (
              <>
                <button type="button" className="link small" onClick={() => setShowHistory((s) => !s)}>
                  {showHistory ? '▾' : '▸'} History ({history.length})
                </button>
                {showHistory && <HistoryList entries={history} />}
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

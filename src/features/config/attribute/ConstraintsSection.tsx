import { displayTemplateOf } from '../../../domain/template';
import type { Attribute, Constraints, Dimension, ReferenceConfig } from '../../../domain/types';
import { useStore } from '../../../state/store';
import type { SetAttribute } from './shared';

/** Second row of the attribute card: the rules for its data type (lengths, ranges, dates) or what a reference points to. */
export function ConstraintsSection({ attr, set, draft }: { attr: Attribute; set: SetAttribute; draft: Dimension }) {
  const c = attr.constraints;
  // empty inputs remove the constraint instead of storing ""
  const setC = (patch: Partial<Constraints>) => {
    const next: Constraints = { ...c, ...patch };
    for (const k of Object.keys(next) as (keyof Constraints)[]) if (next[k] === undefined || next[k] === '') delete next[k];
    set({ constraints: next });
  };

  return (
    <div className="attr-constraints">
      {attr.dataType === 'string' && (
        <>
          <NumField label="Min length" value={c.minLength} onChange={(v) => setC({ minLength: v })} step={1} />
          <NumField label="Max length" value={c.maxLength} onChange={(v) => setC({ maxLength: v })} step={1} />
          <label className="mini grow">
            Pattern (regex)
            <input value={c.pattern ?? ''} placeholder="e.g. [A-Z]{2,5}" onChange={(e) => setC({ pattern: e.target.value || undefined })} />
          </label>
        </>
      )}
      {(attr.dataType === 'integer' || attr.dataType === 'decimal') && (
        <>
          <NumField label="Min" value={c.min} onChange={(v) => setC({ min: v })} />
          <NumField label="Max" value={c.max} onChange={(v) => setC({ max: v })} />
          {attr.dataType === 'decimal' && <NumField label="Decimal places" value={c.decimals} onChange={(v) => setC({ decimals: v })} step={1} />}
        </>
      )}
      {attr.dataType === 'date' && (
        <>
          <label className="mini">
            Min date
            <input type="date" value={c.minDate ?? ''} onChange={(e) => setC({ minDate: e.target.value || undefined })} />
          </label>
          <label className="mini">
            Max date
            <input type="date" value={c.maxDate ?? ''} onChange={(e) => setC({ maxDate: e.target.value || undefined })} />
          </label>
        </>
      )}
      {attr.dataType === 'boolean' && <span className="muted small">No constraints for Yes / No.</span>}
      {attr.dataType === 'list' && <span className="muted small grow-text">A small table stored on each record. Define its columns below.</span>}
      {attr.dataType === 'reference' && attr.reference && <ReferenceSettings reference={attr.reference} set={set} draft={draft} />}
    </div>
  );
}

/** Which dimension a reference points to, and for a reference to its own dimension whether loops are allowed. */
function ReferenceSettings({ reference, set, draft }: { reference: ReferenceConfig; set: SetAttribute; draft: Dimension }) {
  const { data } = useStore();
  const setRef = (patch: Partial<ReferenceConfig>) => set({ reference: { ...reference, ...patch } });
  // the draft stands in for its saved version, so a self-reference uses the current edits
  const targets = [...data.dimensions.filter((d) => d.id !== draft.id), draft];
  const targetDim = targets.find((d) => d.id === reference.targetDimensionId);

  return (
    <>
      <label className="mini">
        Points to
        <select value={reference.targetDimensionId} onChange={(e) => setRef({ targetDimensionId: e.target.value })}>
          <option value="">— choose dimension —</option>
          {targets.map((d) => (
            <option key={d.id} value={d.id}>
              {d.id === draft.id ? `${d.label || d.key || 'this dimension'} (self)` : d.label}
            </option>
          ))}
        </select>
      </label>
      {targetDim && (
        <span className="muted small grow-text">
          Shown with {targetDim.label || 'its'}'s display template: <code>{displayTemplateOf(targetDim) || '—'}</code>
        </span>
      )}
      {targetDim?.id === draft.id && (
        <label
          className="check allow-cycles"
          title="Off: a record can't refer to itself, directly or through other records (a tree). On: loops are valid data, e.g. a directed graph."
        >
          <input type="checkbox" checked={!!reference.allowCycles} onChange={(e) => setRef({ allowCycles: e.target.checked || undefined })} />
          Allow circular references
        </label>
      )}
    </>
  );
}

function NumField({ label, value, onChange, step }: { label: string; value?: number; onChange(v?: number): void; step?: number }) {
  return (
    <label className="mini">
      {label}
      <input type="number" step={step ?? 'any'} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
    </label>
  );
}

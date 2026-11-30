import { hierarchyId, hierarchyOptions } from '../../domain/hierarchy';
import { canInherit, INHERITABLE } from '../../domain/inheritance';
import { displayTemplateOf, renderListItemRich } from '../../domain/template';
import {
  blankAttribute,
  inGrid,
  DATA_TYPES,
  FIELD_WIDTHS,
  type FieldWidth,
  listFields,
  listItems,
  type Attribute,
  type Constraints,
  type DataType,
  type Dimension,
  type ListConfig,
  type ReferenceConfig,
} from '../../domain/types';
import { useStore } from '../../state/store';
import { TemplateInput } from './TemplateInput';

interface Props {
  attr: Attribute;
  index: number;
  total: number;
  /** key as currently saved (undefined for a new attribute), to flag renames */
  savedKey?: string;
  draft: Dimension; // the dimension being edited (for self-references)
  /** saved keys of all attributes and list item fields, by id */
  savedKeys: Map<string, string>;
  /** true when editing an item field of a list */
  nested?: boolean;
  onChange(a: Attribute): void;
  onMove(dir: -1 | 1): void;
  onRemove(): void;
}

const TYPE_LABELS: Record<DataType, string> = {
  string: 'Text',
  integer: 'Integer',
  decimal: 'Decimal',
  boolean: 'Yes / No',
  date: 'Date',
  reference: 'Reference →',
  list: 'List (table)',
};

const SORTABLE: DataType[] = ['integer', 'decimal', 'string', 'date'];

export function AttributeEditor({ attr, index, total, savedKey, draft, savedKeys, nested, onChange, onMove, onRemove }: Props) {
  const renamed = savedKey !== undefined && savedKey !== attr.key;
  const { data, lookup } = useStore();
  const set = (patch: Partial<Attribute>) => onChange({ ...attr, ...patch });
  const setRef = (patch: Partial<ReferenceConfig>) => set({ reference: { ...attr.reference!, ...patch } });
  const setList = (patch: Partial<ListConfig>) => set({ list: { ...(attr.list ?? { fields: [] }), ...patch } });
  const setC = (patch: Partial<Constraints>) => {
    const next: Constraints = { ...attr.constraints, ...patch };
    for (const k of Object.keys(next) as (keyof Constraints)[]) if (next[k] === undefined || next[k] === '') delete next[k];
    set({ constraints: next });
  };

  const noKey = (t: DataType) => t === 'boolean' || t === 'list';
  const changeType = (t: DataType) =>
    set({
      dataType: t,
      constraints: {},
      reference: t === 'reference' ? { targetDimensionId: '' } : undefined,
      list: t === 'list' ? { fields: [] } : undefined,
      unique: noKey(t) ? false : attr.unique,
      isKey: noKey(t) || nested ? false : attr.isKey,
      inherit: INHERITABLE.includes(t) ? attr.inherit : undefined,
    });

  const types = DATA_TYPES.filter((t) => !nested || t !== 'list');
  const isRef = attr.dataType === 'reference';
  const targets = [...data.dimensions.filter((d) => d.id !== draft.id), draft];
  const targetDim = attr.reference && targets.find((d) => d.id === attr.reference!.targetDimensionId);

  // ----- item fields (list only)
  const fields = listFields(attr);
  const setFields = (next: Attribute[]) => {
    const sortBy = attr.list?.sortBy && next.some((f) => f.id === attr.list!.sortBy) ? attr.list.sortBy : undefined;
    setList({ fields: next.map((f, i) => ({ ...f, order: i + 1 })), sortBy });
  };
  const moveField = (i: number, dir: -1 | 1) => {
    const next = [...fields];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setFields(next);
  };
  const formsHierarchy = fields.some((f) => f.dataType === 'reference' && f.reference?.targetDimensionId === draft.id);
  // hierarchies of this dimension the value can be inherited through (a List › Reference back to it)
  const hierarchies = nested ? [] : hierarchyOptions(draft);
  const inheritValue = attr.inherit ? `${attr.inherit.listId}.${attr.inherit.fieldId}` : '';
  const sampleItem =
    attr.dataType === 'list'
      ? lookup
          .recordsOf(draft.id)
          .map((r) => listItems(r.values[attr.id])[0])
          .find(Boolean)
      : undefined;

  return (
    <div className={nested ? 'attr-card nested' : 'attr-card'}>
      <div className="attr-row">
        <span className="order">{index + 1}</span>
        <label className="mini">
          {renamed ? <span className="renamed">Key (was {savedKey})</span> : 'Key'}
          <input
            value={attr.key}
            title={renamed ? `Renamed from "${savedKey}". Display templates that use {${savedKey}} are updated on save.` : undefined}
            placeholder={nested ? 'e.g. Order' : 'e.g. Short_Alias'}
            onChange={(e) => {
              const key = e.target.value;
              set({ key, label: attr.label === '' || attr.label === attr.key ? key : attr.label });
            }}
          />
        </label>
        <label className="mini">
          Label
          <input value={attr.label} onChange={(e) => set({ label: e.target.value })} />
        </label>
        <label className="mini">
          Type
          <select value={attr.dataType} onChange={(e) => changeType(e.target.value as DataType)}>
            {types.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <div className="flags">
          {!nested && (
            <label>
              <input
                type="checkbox"
                checked={attr.isKey}
                disabled={noKey(attr.dataType)}
                onChange={(e) => set({ isKey: e.target.checked, ...(e.target.checked ? { required: true, unique: true, inherit: undefined } : {}) })}
              />
              Key
            </label>
          )}
          <label title={attr.dataType === 'list' ? 'At least one item' : undefined}>
            <input type="checkbox" checked={attr.required || attr.isKey} disabled={attr.isKey} onChange={(e) => set({ required: e.target.checked })} />
            Required
          </label>
          <label title={nested ? 'No two items of the same list may have the same value' : undefined}>
            <input
              type="checkbox"
              checked={attr.unique || attr.isKey}
              disabled={attr.isKey || noKey(attr.dataType)}
              onChange={(e) => set({ unique: e.target.checked, ...(e.target.checked ? { inherit: undefined } : {}) })}
            />
            {nested ? 'Unique in list' : 'Unique'}
          </label>
        </div>
        <div className="row-actions">
          <button type="button" className="icon" title="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" className="icon" title="Move down" disabled={index === total - 1} onClick={() => onMove(1)}>
            ↓
          </button>
          <button type="button" className="icon danger" title="Remove attribute" onClick={onRemove}>
            🗑
          </button>
        </div>
      </div>

      <div className="attr-constraints">
        {attr.dataType === 'string' && (
          <>
            <NumField label="Min length" value={attr.constraints.minLength} onChange={(v) => setC({ minLength: v })} step={1} />
            <NumField label="Max length" value={attr.constraints.maxLength} onChange={(v) => setC({ maxLength: v })} step={1} />
            <label className="mini grow">
              Pattern (regex)
              <input value={attr.constraints.pattern ?? ''} placeholder="e.g. [A-Z]{2,5}" onChange={(e) => setC({ pattern: e.target.value || undefined })} />
            </label>
          </>
        )}
        {(attr.dataType === 'integer' || attr.dataType === 'decimal') && (
          <>
            <NumField label="Min" value={attr.constraints.min} onChange={(v) => setC({ min: v })} />
            <NumField label="Max" value={attr.constraints.max} onChange={(v) => setC({ max: v })} />
            {attr.dataType === 'decimal' && (
              <NumField label="Decimal places" value={attr.constraints.decimals} onChange={(v) => setC({ decimals: v })} step={1} />
            )}
          </>
        )}
        {attr.dataType === 'date' && (
          <>
            <label className="mini">
              Min date
              <input type="date" value={attr.constraints.minDate ?? ''} onChange={(e) => setC({ minDate: e.target.value || undefined })} />
            </label>
            <label className="mini">
              Max date
              <input type="date" value={attr.constraints.maxDate ?? ''} onChange={(e) => setC({ maxDate: e.target.value || undefined })} />
            </label>
          </>
        )}
        {attr.dataType === 'boolean' && <span className="muted small">No constraints for Yes / No.</span>}
        {attr.dataType === 'list' && <span className="muted small grow-text">A small table stored on each record. Define its columns below.</span>}
        {isRef && attr.reference && (
          <>
            <label className="mini">
              Points to
              <select value={attr.reference.targetDimensionId} onChange={(e) => setRef({ targetDimensionId: e.target.value })}>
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
                <input type="checkbox" checked={!!attr.reference.allowCycles} onChange={(e) => setRef({ allowCycles: e.target.checked || undefined })} />
                Allow circular references
              </label>
            )}
          </>
        )}
      </div>

      {hierarchies.length > 0 && INHERITABLE.includes(attr.dataType) && (
        <div className="attr-inherit">
          <label
            className="inline"
            title={
              canInherit(attr)
                ? 'A record without its own value takes the value of its parents in this hierarchy. Setting a value on a record overrides it. When parents disagree, nothing is picked: the record shows a conflict until a value is set on it.'
                : "Key and unique attributes can't inherit: children would repeat their parent's value."
            }
          >
            Inherit from
            <select
              value={inheritValue}
              disabled={!canInherit(attr) && !attr.inherit}
              onChange={(e) => {
                const h = hierarchies.find((x) => hierarchyId(x) === e.target.value);
                set({ inherit: h ? { listId: h.list.id, fieldId: h.field.id } : undefined });
              }}
            >
              <option value="">— no inheritance —</option>
              {hierarchies.map((h) => (
                <option key={hierarchyId(h)} value={hierarchyId(h)}>
                  {h.list.key || '(list)'}.{h.field.key || '(field)'} hierarchy
                </option>
              ))}
              {attr.inherit && !hierarchies.some((h) => hierarchyId(h) === inheritValue) && <option value={inheritValue}>⚠ hierarchy no longer exists</option>}
            </select>
          </label>
          {attr.inherit && (
            <span className="muted small grow-text">
              Records without their own value take it from their parents; a value set on a record overrides it. Parents that disagree are shown as a conflict.
            </span>
          )}
        </div>
      )}

      {attr.dataType === 'list' && (
        <div className="item-fields">
          <div className="item-fields-head">
            <strong>Item fields</strong>
            <span className="muted small">
              The columns of each item, e.g. a Reference to another record plus Order or Multiplier; or just an Email.
              {formsHierarchy &&
                (fields.some((f) => f.reference?.targetDimensionId === draft.id && f.reference.allowCycles)
                  ? ' A reference field points to this dimension and allows circular references, so the list can form a graph with loops.'
                  : " A reference field points to this dimension, so the list forms a hierarchy: a record can't contain itself, directly or indirectly.")}
            </span>
          </div>
          {fields.map((f, i) => (
            <AttributeEditor
              key={f.id}
              nested
              attr={f}
              index={i}
              total={fields.length}
              savedKey={savedKeys.get(f.id)}
              draft={draft}
              savedKeys={savedKeys}
              onChange={(next) => setFields(fields.map((x) => (x.id === next.id ? next : x)))}
              onMove={(dir) => moveField(i, dir)}
              onRemove={() => setFields(fields.filter((x) => x.id !== f.id))}
            />
          ))}
          <div className="item-fields-foot">
            <button type="button" className="add" onClick={() => setFields([...fields, blankAttribute(fields.length + 1)])}>
              + Add item field
            </button>
          </div>
          <div className="item-fields-display">
            <label className="mini">
              Order items by
              <select value={attr.list?.sortBy ?? ''} onChange={(e) => setList({ sortBy: e.target.value || undefined })}>
                <option value="">— as entered —</option>
                {fields
                  .filter((f) => SORTABLE.includes(f.dataType))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label || f.key || '(unnamed)'}
                    </option>
                  ))}
              </select>
            </label>
            <TemplateInput
              label="Display template (each item)"
              value={attr.list?.displayTemplate ?? ''}
              onChange={(v) => setList({ displayTemplate: v || undefined })}
              attrs={fields}
              placeholder={fields.length ? `e.g. {${fields[0].key || 'Field'}} — empty shows all fields` : ''}
              preview={sampleItem ? renderListItemRich(attr, sampleItem, lookup) : undefined}
            />
          </div>
        </div>
      )}

      {/* How the attribute is shown — no effect on the data or its validation. */}
      {!nested && (
        <div className="attr-display">
          <span className="section-tag" title="Presentation only: these settings don't change the data or how it is validated.">
            Display
          </span>
          <label
            className="inline"
            title="Share of the row this field takes in the record form. Fields sit side by side while they fit; on narrow screens they widen automatically."
          >
            Form width
            <select value={attr.width ?? ''} onChange={(e) => set({ width: (e.target.value || undefined) as FieldWidth | undefined })}>
              <option value="">Full</option>
              {FIELD_WIDTHS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>
          <label className="inline" title="Show as a column in the Maintenance grid (lists are hidden unless ticked). Search covers all attributes either way.">
            <input type="checkbox" checked={inGrid(attr)} onChange={(e) => set({ showInGrid: e.target.checked })} />
            Show in grid
          </label>
        </div>
      )}
    </div>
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

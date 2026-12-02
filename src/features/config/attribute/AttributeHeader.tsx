import { INHERITABLE } from '../../../domain/inheritance';
import { DATA_TYPES, type Attribute, type DataType } from '../../../domain/types';
import { noKey, TYPE_LABELS, type SetAttribute } from './shared';

interface Props {
  attr: Attribute;
  set: SetAttribute;
  index: number;
  total: number;
  /** key as currently saved (undefined for a new attribute), to flag renames */
  savedKey?: string;
  nested?: boolean;
  /** other attributes of the dimension are keys too: together they form the key */
  otherKeys?: boolean;
  onMove(dir: -1 | 1): void;
  onRemove(): void;
}

/** First row of the attribute card: key, label, type, flags (key / required / unique) and move / remove buttons. */
export function AttributeHeader({ attr, set, index, total, savedKey, nested, otherKeys, onMove, onRemove }: Props) {
  // the only key attribute is unique by definition; a part of a key with several attributes is unique only if ticked
  const soleKey = attr.isKey && !otherKeys;
  const renamed = savedKey !== undefined && savedKey !== attr.key;
  const types = DATA_TYPES.filter((t) => !nested || t !== 'list');

  // a new type starts without constraints and drops settings the type can't have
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

  return (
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
            // the label follows the key until it's edited on its own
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
          <label title="Identifies the record. With several key attributes (e.g. Currency + FX Type), only their combination must be unique.">
            <input
              type="checkbox"
              checked={attr.isKey}
              disabled={noKey(attr.dataType)}
              // a key is required and can't inherit; its uniqueness comes from the key as a whole
              onChange={(e) => set({ isKey: e.target.checked, ...(e.target.checked ? { required: true, inherit: undefined } : {}) })}
            />
            Key
          </label>
        )}
        <label title={attr.dataType === 'list' ? 'At least one item' : undefined}>
          <input type="checkbox" checked={attr.required || attr.isKey} disabled={attr.isKey} onChange={(e) => set({ required: e.target.checked })} />
          Required
        </label>
        <label
          title={
            nested
              ? 'No two items of the same list may have the same value'
              : attr.isKey && otherKeys
                ? 'Part of a key with several attributes: the combination is unique; tick to make this attribute unique on its own too'
                : undefined
          }
        >
          <input
            type="checkbox"
            checked={attr.unique || soleKey}
            disabled={soleKey || noKey(attr.dataType)}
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
  );
}

import type { Attribute, Value } from '../../../domain/types';
import { ReferenceSelect } from './ReferenceSelect';
import { ListEditor } from './ListEditor';

interface Props {
  attr: Attribute;
  value: Value | undefined;
  onChange(v: Value): void;
  readOnly?: boolean;
  invalid?: boolean;
  /** DOM id; defaults to f_<attribute id>. Needed when the same attribute appears several times (list rows). */
  id?: string;
  /** Record being edited, so a list can exclude it from its own items. */
  recordId?: string;
  /** Reference only: record ids that can't be chosen. */
  exclude?: Set<string>;
  /** Shown while empty, e.g. the inherited value. */
  placeholder?: string;
}

/** Maps an attribute's data type to an input component. Add new data types here. */
export function FieldInput({ attr, value, onChange, readOnly, invalid, id, recordId, exclude, placeholder }: Props) {
  const common = { id: id ?? `f_${attr.id}`, disabled: readOnly, 'aria-invalid': invalid || undefined, placeholder };

  switch (attr.dataType) {
    case 'string':
      return (
        <input
          {...common}
          type="text"
          value={(value as string) ?? ''}
          maxLength={attr.constraints.maxLength}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        />
      );
    case 'integer':
    case 'decimal':
      return (
        <input
          {...common}
          type="number"
          step={attr.dataType === 'integer' ? 1 : 'any'}
          min={attr.constraints.min}
          max={attr.constraints.max}
          value={value === null || value === undefined ? '' : String(value)}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      );
    case 'boolean':
      return <input {...common} type="checkbox" className="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
    case 'date':
      return (
        <input
          {...common}
          type="date"
          min={attr.constraints.minDate}
          max={attr.constraints.maxDate}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
    case 'reference':
      return <ReferenceSelect {...common} attr={attr} value={(value as string | null) ?? null} onChange={onChange} invalid={invalid} exclude={exclude} />;
    case 'list':
      return <ListEditor id={common.id} attr={attr} value={value} onChange={onChange} disabled={readOnly} invalid={invalid} recordId={recordId} />;
  }
}

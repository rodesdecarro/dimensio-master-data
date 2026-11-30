import { EMPTY, filterKind, type ColumnFilter } from '../../../domain/filter';
import { compareRecords, renderRecord } from '../../../domain/template';
import type { Attribute } from '../../../domain/types';
import { useStore } from '../../../state/store';

/** Filter control for one grid column; the control depends on the column's data type (see domain/filter.ts). */
export function FilterCell({ attr, filter, onChange }: { attr: Attribute; filter?: ColumnFilter; onChange(f: ColumnFilter): void }) {
  const { lookup } = useStore();
  const label = `Filter ${attr.label}`;

  switch (filterKind(attr)) {
    case 'text': {
      const q = filter?.kind === 'text' ? filter.q : '';
      return <input type="search" aria-label={label} placeholder="contains…" value={q} onChange={(e) => onChange({ kind: 'text', q: e.target.value })} />;
    }
    case 'list': {
      const f = filter?.kind === 'list' ? filter : { kind: 'list' as const, q: '', items: '' as const };
      return (
        <div className="filter-range">
          <select aria-label={`${label}: items`} value={f.items} onChange={(e) => onChange({ ...f, items: e.target.value as '' | 'some' | 'none' })}>
            <option value="">Any</option>
            <option value="some">Has items</option>
            <option value="none">Empty</option>
          </select>
          <input type="search" aria-label={label} placeholder="contains…" value={f.q} onChange={(e) => onChange({ ...f, q: e.target.value })} />
        </div>
      );
    }
    case 'range': {
      const f = filter?.kind === 'range' ? filter : { kind: 'range' as const };
      const type = attr.dataType === 'date' ? 'date' : 'number';
      return (
        <div className="filter-range">
          <input
            type={type}
            aria-label={`${label} from`}
            placeholder="from"
            value={f.min ?? ''}
            onChange={(e) => onChange({ ...f, min: e.target.value || undefined })}
          />
          <input
            type={type}
            aria-label={`${label} to`}
            placeholder="to"
            value={f.max ?? ''}
            onChange={(e) => onChange({ ...f, max: e.target.value || undefined })}
          />
        </div>
      );
    }
    case 'bool': {
      const value = filter?.kind === 'bool' ? filter.value : '';
      return (
        <select aria-label={label} value={value} onChange={(e) => onChange({ kind: 'bool', value: e.target.value as '' | 'yes' | 'no' })}>
          <option value="">Any</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    }
    case 'ref': {
      const value = filter?.kind === 'ref' ? filter.value : '';
      const target = attr.reference && lookup.dimension(attr.reference.targetDimensionId);
      const options = target
        ? [...lookup.recordsOf(target.id)].sort(compareRecords(target, lookup)).map((r) => ({ id: r.id, label: renderRecord(target, r, lookup) }))
        : [];
      return (
        <select aria-label={label} value={value} onChange={(e) => onChange({ kind: 'ref', value: e.target.value })}>
          <option value="">Any</option>
          <option value={EMPTY}>(empty)</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
  }
}

import { isEmpty, listItems, type Attribute, type Value } from './types';

/** Per-column filter of the maintenance grid. The kind follows the column's data type (see filterKind). */
export type ColumnFilter =
  | { kind: 'text'; q: string } // string: case-insensitive "contains" on the displayed text
  | { kind: 'list'; q: string; items: '' | 'some' | 'none' } // list: "contains" on the displayed items, and/or has items / is empty
  | { kind: 'range'; min?: string; max?: string } // integer, decimal, date: inclusive bounds (raw input text)
  | { kind: 'bool'; value: '' | 'yes' | 'no' }
  | { kind: 'ref'; value: string }; // record id, or EMPTY for "no value"

export type Filters = Record<string, ColumnFilter | undefined>; // attribute id -> filter

export const EMPTY = '__empty__';

export function filterKind(attr: Attribute): ColumnFilter['kind'] {
  switch (attr.dataType) {
    case 'integer':
    case 'decimal':
    case 'date':
      return 'range';
    case 'boolean':
      return 'bool';
    case 'reference':
      return 'ref';
    case 'list':
      return 'list';
    default:
      return 'text';
  }
}

export function isActive(f: ColumnFilter | undefined): f is ColumnFilter {
  if (!f) return false;
  switch (f.kind) {
    case 'text':
      return f.q.trim() !== '';
    case 'list':
      return f.q.trim() !== '' || f.items !== '';
    case 'range':
      return !!f.min || !!f.max;
    case 'bool':
    case 'ref':
      return f.value !== '';
  }
}

/** Does a record's value pass the filter? `display` is the value as shown in the grid. */
export function matchesFilter(attr: Attribute, value: Value | undefined, display: string, f: ColumnFilter | undefined): boolean {
  if (!isActive(f)) return true;
  switch (f.kind) {
    case 'text':
      return display.toLowerCase().includes(f.q.trim().toLowerCase());
    case 'list': {
      const n = listItems(value).length;
      if (f.items === 'some' && n === 0) return false;
      if (f.items === 'none' && n > 0) return false;
      return display.toLowerCase().includes(f.q.trim().toLowerCase());
    }
    case 'bool':
      return f.value === 'yes' ? value === true : value !== true;
    case 'ref':
      return f.value === EMPTY ? isEmpty(value) : value === f.value;
    case 'range': {
      if (isEmpty(value)) return false;
      if (attr.dataType === 'date') {
        const v = String(value);
        return (!f.min || v >= f.min) && (!f.max || v <= f.max);
      }
      if (typeof value !== 'number') return false;
      const min = f.min ? Number(f.min) : NaN;
      const max = f.max ? Number(f.max) : NaN;
      return (Number.isNaN(min) || value >= min) && (Number.isNaN(max) || value <= max);
    }
  }
}

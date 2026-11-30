import { useMemo } from 'react';
import { matchesFilter, type Filters } from '../../../domain/filter';
import { compareRecords, formatValue } from '../../../domain/template';
import { type Lookup } from '../../../domain/dataIndex';
import type { Attribute, DataRecord, Dimension, Values } from '../../../domain/types';

export interface GridRow {
  rec: DataRecord;
  /** effective values (stored + inherited) */
  values: Values;
  /** each attribute's value as displayed, by attribute id (also what search and text filters match) */
  cells: Record<string, string>;
}

export type GridSort = { attrId: string; dir: 1 | -1 } | null;

interface Options {
  dimension: Dimension;
  lookup: Lookup;
  /** every attribute, in order (search covers hidden ones too) */
  attributes: Attribute[];
  /** the attributes shown as columns (filters only apply to these) */
  columns: Attribute[];
  search: string;
  filters: Filters;
  sort: GridSort;
}

/**
 * The rows of the maintenance grid: search (all attributes, as displayed), column filters, then sort
 * (a clicked column, or the dimension's "Order by"). Works on effective values, so inherited values count.
 * Also returns the hidden attributes that are the only reason some rows match the search (shown as a hint).
 */
export function useGridRows({ dimension, lookup, attributes, columns, search, filters, sort }: Options) {
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result: GridRow[] = lookup
      .recordsOf(dimension.id)
      .map((rec) => {
        const values = lookup.values(rec);
        return { rec, values, cells: Object.fromEntries(attributes.map((a) => [a.id, formatValue(a, values[a.id], lookup)])) };
      })
      .filter((row) => !q || Object.values(row.cells).some((t) => t.toLowerCase().includes(q)))
      .filter((row) => columns.every((c) => matchesFilter(c, row.values[c.id], row.cells[c.id], filters[c.id])));
    if (sort) {
      result.sort((a, b) => {
        const va = a.values[sort.attrId];
        const vb = b.values[sort.attrId];
        const cmp =
          typeof va === 'number' && typeof vb === 'number' ? va - vb : a.cells[sort.attrId].localeCompare(b.cells[sort.attrId], undefined, { numeric: true });
        return cmp * sort.dir;
      });
    } else {
      const byDimensionOrder = compareRecords(dimension, lookup);
      result.sort((a, b) => byDimensionOrder(a.rec, b.rec));
    }
    return result;
  }, [dimension, attributes, columns, lookup, search, sort, filters]);

  const matchedHidden = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const hidden = attributes.filter((a) => !columns.includes(a));
    const has = (row: GridRow, a: Attribute) => row.cells[a.id].toLowerCase().includes(q);
    const onlyHidden = rows.filter((row) => !columns.some((c) => has(row, c)));
    return hidden.filter((a) => onlyHidden.some((row) => has(row, a))).map((a) => a.label);
  }, [rows, attributes, columns, search]);

  return { rows, matchedHidden };
}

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
  /** `cells` in lower case, for search */
  lower: Record<string, string>;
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
 * Also returns the hidden attributes that are the only reason some rows match the search (shown as a hint),
 * and the length of the longest displayed value of each attribute (for steady column widths).
 *
 * Cells are formatted and sorted once per data snapshot; typing in the search box only filters.
 */
export function useGridRows({ dimension, lookup, attributes, columns, search, filters, sort }: Options) {
  // every record, formatted, in the dimension's order
  const all = useMemo(() => {
    const byDimensionOrder = compareRecords(dimension, lookup);
    return [...lookup.recordsOf(dimension.id)].sort(byDimensionOrder).map((rec): GridRow => {
      const values = lookup.values(rec);
      const cells: Record<string, string> = {};
      const lower: Record<string, string> = {};
      for (const a of attributes) {
        cells[a.id] = formatValue(a, values[a.id], lookup);
        lower[a.id] = cells[a.id].toLowerCase();
      }
      return { rec, values, cells, lower };
    });
  }, [dimension, attributes, lookup]);

  const longest = useMemo(() => {
    const max: Record<string, number> = {};
    for (const a of attributes) max[a.id] = all.reduce((m, row) => Math.max(m, row.cells[a.id].length), 0);
    return max;
  }, [all, attributes]);

  // a clicked column; ties keep the dimension's order
  const sorted = useMemo(() => {
    if (!sort) return all;
    return [...all].sort((a, b) => {
      const va = a.values[sort.attrId];
      const vb = b.values[sort.attrId];
      const cmp =
        typeof va === 'number' && typeof vb === 'number' ? va - vb : a.cells[sort.attrId].localeCompare(b.cells[sort.attrId], undefined, { numeric: true });
      return cmp * sort.dir;
    });
  }, [all, sort]);

  const q = search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      sorted.filter(
        (row) =>
          (!q || attributes.some((a) => row.lower[a.id].includes(q))) &&
          columns.every((c) => matchesFilter(c, row.values[c.id], row.cells[c.id], filters[c.id])),
      ),
    [sorted, attributes, columns, q, filters],
  );

  const matchedHidden = useMemo(() => {
    if (!q) return [];
    const hidden = attributes.filter((a) => !columns.includes(a));
    const has = (row: GridRow, a: Attribute) => row.lower[a.id].includes(q);
    const onlyHidden = rows.filter((row) => !columns.some((c) => has(row, c)));
    return hidden.filter((a) => onlyHidden.some((row) => has(row, a))).map((a) => a.label);
  }, [rows, attributes, columns, q]);

  return { rows, matchedHidden, longest };
}

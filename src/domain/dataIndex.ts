import { buildInheritance, type Inheritance } from './inheritance';
import { hierarchyKey, listItems, type AppData, type DataRecord, type Dimension, type HierarchyRef, type ListItem, type Values } from './types';

/** Parent/child links of one hierarchy (a list attribute and its Reference field back to the same dimension). */
export interface HierarchyLinks {
  /** the record's list items that point to an existing record of the dimension, as stored (shared: copy before sorting) */
  childItems(recordId: string): readonly ListItem[];
  /** ids of the records whose list contains this record, each once, in record order */
  parents(recordId: string): readonly string[];
}

/**
 * Fast access to one data snapshot: dimensions and records by id, records per dimension, effective (inherited)
 * values and each dimension's inheritance rules. Built once per AppData object and reused (see makeLookup).
 *
 * Snapshots are treated as immutable: the app replaces AppData on every change instead of editing it, so an index
 * never goes stale. Code that edits a copy (the repository) must not reuse an index built before its edit.
 */
export interface Lookup {
  readonly data: AppData;
  dimension(id: string): Dimension | undefined;
  record(id: string): DataRecord | undefined;
  /** the dimension's records, as stored (shared: copy before sorting) */
  recordsOf(dimensionId: string): readonly DataRecord[];
  /** the record's effective values: stored values plus inherited ones (see inheritance.ts) */
  values(rec: DataRecord): Values;
  /** inheritance rules of a dimension; `dim` may be a draft that isn't saved yet (e.g. in Configuration) */
  inheritance(dim: Dimension): Inheritance;
  /** the links of a hierarchy of `dimensionId`, built once (used by trees, breadcrumbs, inheritance and loop checks) */
  links(dimensionId: string, ref: HierarchyRef): HierarchyLinks;
}

const NONE: readonly never[] = [];

function build(data: AppData): Lookup {
  const dims = new Map(data.dimensions.map((d) => [d.id, d]));
  const recs = new Map(data.records.map((r) => [r.id, r]));
  const byDim = new Map<string, DataRecord[]>();
  for (const r of data.records) {
    const list = byDim.get(r.dimensionId);
    if (list) list.push(r);
    else byDim.set(r.dimensionId, [r]);
  }
  const inheritances = new WeakMap<Dimension, Inheritance>();
  const linksCache = new Map<string, HierarchyLinks>();
  const effective = new WeakMap<DataRecord, Values>();

  const lookup: Lookup = {
    data,
    dimension: (id) => dims.get(id),
    record: (id) => recs.get(id),
    recordsOf: (id) => byDim.get(id) ?? NONE,
    inheritance: (dim) => {
      let inh = inheritances.get(dim);
      if (!inh) inheritances.set(dim, (inh = buildInheritance(lookup, dim)));
      return inh;
    },
    links: (dimensionId, ref) => {
      const key = `${dimensionId}:${hierarchyKey(ref)}`;
      let links = linksCache.get(key);
      if (!links) linksCache.set(key, (links = buildLinks(lookup.recordsOf(dimensionId), ref)));
      return links;
    },
    values: (rec) => {
      let v = effective.get(rec);
      if (!v) {
        const dim = dims.get(rec.dimensionId);
        v = dim ? lookup.inheritance(dim).effectiveValues(rec.values, rec.id) : rec.values;
        effective.set(rec, v);
      }
      return v;
    },
  };
  return lookup;
}

function buildLinks(records: readonly DataRecord[], { listId, fieldId }: HierarchyRef): HierarchyLinks {
  const ids = new Set(records.map((r) => r.id));
  const children = new Map<string, ListItem[]>();
  const parents = new Map<string, string[]>();
  for (const r of records) {
    const items = listItems(r.values[listId]).filter((item) => {
      const child = item[fieldId];
      return typeof child === 'string' && ids.has(child);
    });
    if (items.length) children.set(r.id, items);
    for (const item of items) {
      const ps = parents.get(item[fieldId] as string) ?? [];
      if (!ps.includes(r.id)) ps.push(r.id);
      parents.set(item[fieldId] as string, ps);
    }
  }
  return { childItems: (id) => children.get(id) ?? NONE, parents: (id) => parents.get(id) ?? NONE };
}

const cache = new WeakMap<AppData, { records: DataRecord[]; dimensions: Dimension[]; lookup: Lookup }>();

/** The index of a data snapshot (built on first use, then reused while its record and dimension lists are the same). */
export function makeLookup(data: AppData): Lookup {
  const hit = cache.get(data);
  if (hit && hit.records === data.records && hit.dimensions === data.dimensions) return hit.lookup;
  const lookup = build(data);
  cache.set(data, { records: data.records, dimensions: data.dimensions, lookup });
  return lookup;
}

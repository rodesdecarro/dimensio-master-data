import { makeLookup } from './dataIndex';
import { compareValues, listFields, listItems, type AppData, type Attribute, type DataRecord, type Dimension, type ListItem } from './types';

/** A hierarchy is defined by a list attribute and one of its Reference fields pointing back to the same dimension. */
export interface HierarchyDef {
  list: Attribute;
  field: Attribute;
}

export interface TreeNode {
  record: DataRecord;
  /** the list item that links this node to its parent (undefined for roots) */
  link?: ListItem;
  children: TreeNode[];
  /**
   * Set when this node closes a circular reference: the record ids of the loop, from the repeated
   * record down to it again (e.g. [EBIT, 6000, EBIT]). Such a node is shown but not expanded.
   */
  cycle?: string[];
}

/** All hierarchies available in a dimension, e.g. Entity › Children.Child_Entity. */
export function hierarchyOptions(dim: Dimension): HierarchyDef[] {
  return dim.attributes
    .filter((a) => a.dataType === 'list')
    .flatMap((list) =>
      listFields(list)
        .filter((f) => f.dataType === 'reference' && f.reference?.targetDimensionId === dim.id)
        .map((field) => ({ list, field })),
    );
}

export function hierarchyId(h: HierarchyDef): string {
  return `${h.list.id}.${h.field.id}`;
}

/**
 * Builds the tree for one hierarchy.
 * - Roots: records that are nobody's child, sorted with `compareRoots`.
 * - Children: in the order of the `orderFieldId` item field (ties keep the stored order), or as stored.
 * - A record with several parents appears under each of them.
 * - Circular references (blocked when saving, but possible in imported data) are flagged on the node that closes
 *   the loop, which is not expanded further. Records only reachable through a loop become roots.
 */
export function buildHierarchy(
  data: AppData,
  dimId: string,
  h: HierarchyDef,
  options: {
    orderFieldId?: string;
    compareRoots?: (a: DataRecord, b: DataRecord) => number;
    /** show only this record and everything below it */
    topId?: string;
  } = {},
): TreeNode[] {
  const records = makeLookup(data).recordsOf(dimId);
  const byId = new Map(records.map((r) => [r.id, r]));

  const links = (rec: DataRecord): ListItem[] => {
    const items = listItems(rec.values[h.list.id]).filter((i) => typeof i[h.field.id] === 'string' && byId.has(i[h.field.id] as string));
    const by = options.orderFieldId;
    return by
      ? items
          .map((item, pos) => ({ item, pos }))
          .sort((a, b) => compareValues(a.item[by], b.item[by]) || a.pos - b.pos)
          .map((x) => x.item)
      : items;
  };

  const childIds = new Set(records.flatMap((r) => links(r).map((i) => i[h.field.id] as string)));
  const visited = new Set<string>();
  const build = (rec: DataRecord, link: ListItem | undefined, ancestors: string[]): TreeNode => {
    visited.add(rec.id);
    const path = [...ancestors, rec.id];
    const children = links(rec).map((i): TreeNode => {
      const childId = i[h.field.id] as string;
      const at = path.indexOf(childId);
      if (at >= 0) return { record: byId.get(childId)!, link: i, children: [], cycle: [...path.slice(at), childId] }; // stop here
      return build(byId.get(childId)!, i, path);
    });
    return { record: rec, link, children };
  };

  if (options.topId) {
    const top = byId.get(options.topId);
    return top ? [build(top, undefined, [])] : [];
  }

  const sortRoots = (list: DataRecord[]) => (options.compareRoots ? [...list].sort(options.compareRoots) : list);
  const roots = sortRoots(records.filter((r) => !childIds.has(r.id))).map((r) => build(r, undefined, []));
  // records caught in a loop have no root above them: show them at the top level instead of hiding them
  for (const r of sortRoots(records.filter((x) => !visited.has(x.id)))) if (!visited.has(r.id)) roots.push(build(r, undefined, []));
  return roots;
}

/** The distinct loops flagged in a tree (the same loop reached from several places is reported once). */
export function findCycles(nodes: TreeNode[]): string[][] {
  const seen = new Map<string, string[]>();
  const walk = (list: TreeNode[]) => {
    for (const n of list) {
      if (n.cycle) {
        const key = [...new Set(n.cycle)].sort().join('|');
        if (!seen.has(key)) seen.set(key, n.cycle);
      }
      walk(n.children);
    }
  };
  walk(nodes);
  return [...seen.values()];
}

/**
 * Path from a top-level record down to (excluding) `recordId`, following the first parent found at each step.
 * Used for the breadcrumb; a record with several parents shows one of its paths.
 */
export function ancestorsOf(data: AppData, dimId: string, h: HierarchyDef, recordId: string): DataRecord[] {
  const records = makeLookup(data).recordsOf(dimId);
  const parentOf = new Map<string, DataRecord>();
  for (const r of records)
    for (const item of listItems(r.values[h.list.id])) {
      const child = item[h.field.id];
      if (typeof child === 'string' && !parentOf.has(child)) parentOf.set(child, r);
    }
  const path: DataRecord[] = [];
  const seen = new Set([recordId]);
  for (let p = parentOf.get(recordId); p && !seen.has(p.id); p = parentOf.get(p.id)) {
    seen.add(p.id);
    path.unshift(p);
  }
  return path;
}

/** Each record once, in tree order with its depth (first occurrence wins for shared children): for the top-node picker. */
export function flattenTree(nodes: TreeNode[], depth = 0, seen = new Set<string>()): { record: DataRecord; depth: number }[] {
  return nodes.flatMap((n) => {
    if (seen.has(n.record.id)) return [];
    seen.add(n.record.id);
    return [{ record: n.record, depth }, ...flattenTree(n.children, depth + 1, seen)];
  });
}

/** Number of nodes in a forest (a shared child counts once per parent). */
export function countNodes(nodes: TreeNode[]): number {
  return nodes.reduce((n, x) => n + 1 + countNodes(x.children), 0);
}

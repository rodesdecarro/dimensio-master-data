import { makeLookup } from './dataIndex';
import {
  compareValues,
  hierarchyKey,
  listFields,
  type AppData,
  type Attribute,
  type DataRecord,
  type Dimension,
  type HierarchyRef,
  type ListItem,
} from './types';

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

export const hierarchyRef = (h: HierarchyDef): HierarchyRef => ({ listId: h.list.id, fieldId: h.field.id });
export const hierarchyId = (h: HierarchyDef) => hierarchyKey(hierarchyRef(h));

/** The dimension's hierarchy a reference (e.g. an attribute's `inherit`) points to, if it still exists. */
export function findHierarchy(dim: Dimension, ref: HierarchyRef | undefined): HierarchyDef | undefined {
  return ref && hierarchyOptions(dim).find((h) => h.list.id === ref.listId && h.field.id === ref.fieldId);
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
  const lookup = makeLookup(data);
  const records = lookup.recordsOf(dimId);
  const index = lookup.links(dimId, hierarchyRef(h));
  const childId = (item: ListItem) => item[h.field.id] as string; // childItems only holds items pointing to a record

  const links = (rec: DataRecord): readonly ListItem[] => {
    const items = index.childItems(rec.id);
    const by = options.orderFieldId;
    return by
      ? items
          .map((item, pos) => ({ item, pos }))
          .sort((a, b) => compareValues(a.item[by], b.item[by]) || a.pos - b.pos)
          .map((x) => x.item)
      : items;
  };

  const visited = new Set<string>();
  const build = (rec: DataRecord, link: ListItem | undefined, ancestors: string[]): TreeNode => {
    visited.add(rec.id);
    const path = [...ancestors, rec.id];
    const children = links(rec).map((i): TreeNode => {
      const child = lookup.record(childId(i))!;
      const at = path.indexOf(child.id);
      if (at >= 0) return { record: child, link: i, children: [], cycle: [...path.slice(at), child.id] }; // stop here
      return build(child, i, path);
    });
    return { record: rec, link, children };
  };

  if (options.topId) {
    const top = lookup.record(options.topId);
    return top?.dimensionId === dimId ? [build(top, undefined, [])] : [];
  }

  const sortRoots = (list: DataRecord[]) => (options.compareRoots ? [...list].sort(options.compareRoots) : list);
  const roots = sortRoots(records.filter((r) => index.parents(r.id).length === 0)).map((r) => build(r, undefined, []));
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
  const lookup = makeLookup(data);
  const index = lookup.links(dimId, hierarchyRef(h));
  const firstParent = (id: string) => {
    const p = index.parents(id)[0];
    return p === undefined ? undefined : lookup.record(p);
  };
  const path: DataRecord[] = [];
  const seen = new Set([recordId]);
  for (let p = firstParent(recordId); p && !seen.has(p.id); p = firstParent(p.id)) {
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

/** One line of the tree view. `key` is the node's path of record ids, unique even when a record has several parents. */
export interface TreeRow {
  node: TreeNode;
  key: string;
  depth: number;
}

/**
 * The tree as the lines to show, in order: every node whose ancestors are all expanded. `collapsed` holds row keys.
 * The view renders only the rows on screen, so a big hierarchy (a record with several parents repeats its whole
 * subtree under each) stays fast.
 */
export function visibleRows(nodes: TreeNode[], collapsed: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (list: TreeNode[], prefix: string, depth: number) => {
    for (const node of list) {
      const key = `${prefix}/${node.record.id}`;
      rows.push({ node, key, depth });
      if (!collapsed.has(key)) walk(node.children, key, depth + 1);
    }
  };
  walk(nodes, '', 0);
  return rows;
}

/** Keys of the rows that have children (what "Collapse all" collapses). */
export function parentRowKeys(nodes: TreeNode[], prefix = ''): string[] {
  return nodes.flatMap((n) => {
    const key = `${prefix}/${n.record.id}`;
    return n.children.length ? [key, ...parentRowKeys(n.children, key)] : [];
  });
}

/** Number of nodes in a forest (a shared child counts once per parent). */
export function countNodes(nodes: TreeNode[]): number {
  return nodes.reduce((n, x) => n + 1 + countNodes(x.children), 0);
}

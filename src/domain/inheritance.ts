import { makeLookup } from './dataIndex';
import { hierarchyOptions } from './hierarchy';
import { isEmpty, listItems, type AppData, type Attribute, type DataRecord, type DataType, type Dimension, type Value, type Values } from './types';

/**
 * Inherited attributes: an attribute with `inherit` set takes its value from its parents in that hierarchy
 * when the record has no value of its own (e.g. Currency set on a country total flows down to everything below it).
 *
 * - A value stored on the record always wins (an override).
 * - Otherwise the record collects what its parents provide (their own or, in turn, inherited values; parents
 *   without a value are skipped). One distinct value → inherited. Several → a conflict: nothing is picked,
 *   the record shows the candidates until someone sets a value on it.
 * - Only overrides are stored; the effective value is computed. A backend must apply the same rules.
 */

/** Types that can be inherited. Yes/No is left out: "no" is a stored value, so it could never inherit. */
export const INHERITABLE: DataType[] = ['string', 'integer', 'decimal', 'date', 'reference'];

/** Can this attribute inherit at all? Keys and unique attributes can't (children would repeat the parent's value). */
export function canInherit(attr: Attribute): boolean {
  return INHERITABLE.includes(attr.dataType) && !attr.isKey && !attr.unique;
}

export interface Candidate {
  value: Value;
  /** records that set this value themselves (the origin, not necessarily the direct parent) */
  sources: string[];
}

export type Effective =
  { kind: 'own'; value: Value } | { kind: 'inherited'; value: Value; sources: string[] } | { kind: 'conflict'; candidates: Candidate[] } | { kind: 'none' };

export interface Inheritance {
  /** Inheriting attributes of the dimension (empty = nothing to do). */
  attributes: Attribute[];
  /** What the record's parents provide for the attribute, ignoring the record's own value. */
  fromParents(attrId: string, recordId: string | undefined): Candidate[];
  /** Effective value of an attribute, given the record's own value (e.g. a draft in the form). */
  resolve(attr: Attribute, own: Value | undefined, recordId: string | undefined): Effective;
  /** The record's values with inherited values filled in (conflicts and missing values stay empty). */
  effectiveValues(values: Values, recordId: string | undefined): Values;
}

const valueKey = (v: Value) => (typeof v === 'object' ? JSON.stringify(v) : `${typeof v}:${String(v)}`);

/** Effective value from candidates: one value → inherited; several → conflict; none → none. */
export function fromCandidates(candidates: Candidate[]): Effective {
  if (candidates.length === 0) return { kind: 'none' };
  if (candidates.length === 1) return { kind: 'inherited', value: candidates[0].value, sources: candidates[0].sources };
  return { kind: 'conflict', candidates };
}

/** Inheritance rules of `dim` over its records. Use Lookup.inheritance(dim), which builds this once per snapshot. */
export function buildInheritance(dimRecords: readonly DataRecord[], dim: Dimension): Inheritance {
  const hierarchies = hierarchyOptions(dim);
  const attributes = dim.attributes.filter(
    (a) => a.inherit && canInherit(a) && hierarchies.some((h) => h.list.id === a.inherit!.listId && h.field.id === a.inherit!.fieldId),
  );
  const records = new Map(dimRecords.map((r) => [r.id, r]));

  // child id -> parent ids, per hierarchy ("listId.fieldId")
  const parentMaps = new Map<string, Map<string, string[]>>();
  const parentsIn = (listId: string, fieldId: string) => {
    const key = `${listId}.${fieldId}`;
    let map = parentMaps.get(key);
    if (!map) {
      map = new Map();
      for (const r of records.values())
        for (const item of listItems(r.values[listId])) {
          const child = item[fieldId];
          if (typeof child !== 'string' || !records.has(child)) continue;
          const ps = map.get(child) ?? [];
          if (!ps.includes(r.id)) ps.push(r.id);
          map.set(child, ps);
        }
      parentMaps.set(key, map);
    }
    return map;
  };

  // Per attribute: record id -> what it passes down (its own value, or what it inherits).
  // `path` is the chain of records being resolved. Reaching a record already on it is a loop (only possible when the
  // hierarchy allows them): that branch adds nothing. A result is only complete, and cached, if every loop it hit
  // closes at the record itself or below; one that hit a record higher up is still missing what that record gets
  // from its other parents, so it's recomputed when asked for directly.
  const memo = new Map<string, Map<string, Candidate[]>>();
  /** candidates, plus the shallowest position on `path` a loop in this branch went back to (Infinity: none) */
  type Partial = { candidates: Candidate[]; loopsTo: number };
  const passedDown = (attr: Attribute, recordId: string, path: string[]): Partial => {
    const own = records.get(recordId)?.values[attr.id];
    if (!isEmpty(own)) return { candidates: [{ value: own!, sources: [recordId] }], loopsTo: Infinity };
    const cache = memo.get(attr.id) ?? new Map<string, Candidate[]>();
    memo.set(attr.id, cache);
    const hit = cache.get(recordId);
    if (hit) return { candidates: hit, loopsTo: Infinity };
    const onPath = path.indexOf(recordId);
    if (onPath >= 0) return { candidates: [], loopsTo: onPath };
    const depth = path.length;
    path.push(recordId);
    const result = collect(attr, recordId, path);
    path.pop();
    if (result.loopsTo >= depth) {
      cache.set(recordId, result.candidates);
      return { candidates: result.candidates, loopsTo: Infinity };
    }
    return result;
  };
  const collect = (attr: Attribute, recordId: string, path: string[]): Partial => {
    const parents = parentsIn(attr.inherit!.listId, attr.inherit!.fieldId).get(recordId) ?? [];
    const merged = new Map<string, Candidate>();
    let loopsTo = Infinity;
    for (const p of parents) {
      const part = passedDown(attr, p, path);
      loopsTo = Math.min(loopsTo, part.loopsTo);
      for (const c of part.candidates) {
        const k = valueKey(c.value);
        const m = merged.get(k);
        if (!m) merged.set(k, { value: c.value, sources: [...c.sources] });
        else for (const src of c.sources) if (!m.sources.includes(src)) m.sources.push(src);
      }
    }
    return { candidates: [...merged.values()], loopsTo };
  };

  const fromParents = (attrId: string, recordId: string | undefined): Candidate[] => {
    const attr = attributes.find((a) => a.id === attrId);
    if (!attr || !recordId) return [];
    return collect(attr, recordId, [recordId]).candidates;
  };

  const resolve = (attr: Attribute, own: Value | undefined, recordId: string | undefined): Effective => {
    if (!isEmpty(own)) return { kind: 'own', value: own! };
    return fromCandidates(fromParents(attr.id, recordId));
  };

  const effectiveValues = (values: Values, recordId: string | undefined): Values => {
    if (!attributes.length) return values;
    let out: Values | undefined;
    for (const a of attributes) {
      if (!isEmpty(values[a.id])) continue;
      const e = resolve(a, values[a.id], recordId);
      if (e.kind !== 'inherited') continue;
      out ??= { ...values };
      out[a.id] = e.value;
    }
    return out ?? values;
  };

  return { attributes, fromParents, resolve, effectiveValues };
}

/** Inheritance rules of a dimension over a data snapshot (shortcut for makeLookup(data).inheritance(dim)). */
export function inheritanceOf(data: AppData, dim: Dimension): Inheritance {
  return makeLookup(data).inheritance(dim);
}

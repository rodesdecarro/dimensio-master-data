import { recordName } from './template';
import { makeLookup } from './dataIndex';
import {
  isEmpty,
  listFields,
  listItems,
  type AppData,
  type Attribute,
  type DataRecord,
  type Dimension,
  type HierarchyRef,
  type ListItem,
  type Value,
  type Values,
} from './types';

/** attributeId -> error message */
export type FieldErrors = Record<string, string>;

/** Answers "does another record of the dimension already have this value, or this key?" for validateRecord. */
interface Taken {
  value(attr: Attribute, value: Value): boolean;
  key(keyValues: Value[]): boolean;
}

const keyAttributes = (dim: Dimension) => dim.attributes.filter((a) => a.isKey);
const keyString = (keyValues: (Value | undefined)[]) => JSON.stringify(keyValues);

/** For one record: scans the others (fine for a form; for all records at once see validateRecords). */
function scanOthers(dim: Dimension, others: readonly DataRecord[]): Taken {
  const keys = keyAttributes(dim);
  return {
    value: (attr, value) => others.some((r) => r.values[attr.id] === value),
    key: (keyValues) => others.some((r) => keys.every((k, i) => r.values[k.id] === keyValues[i])),
  };
}

/**
 * For every record of a dimension at once: each unique value and each key is counted once, so validating all
 * records stays linear. Every record checked must be one of `records`, with the values counted here.
 */
function countAll(dim: Dimension, records: readonly DataRecord[]): Taken {
  const keys = keyAttributes(dim);
  const byAttr = new Map<string, Map<Value | undefined, number>>();
  const byKey = new Map<string, number>();
  for (const attr of dim.attributes.filter((a) => a.unique)) {
    const counts = new Map<Value | undefined, number>();
    for (const r of records) counts.set(r.values[attr.id], (counts.get(r.values[attr.id]) ?? 0) + 1);
    byAttr.set(attr.id, counts);
  }
  if (keys.length)
    for (const r of records) {
      const k = keyString(keys.map((a) => r.values[a.id]));
      byKey.set(k, (byKey.get(k) ?? 0) + 1);
    }
  // the record itself is counted too: taken means a second one
  return {
    value: (attr, value) => (byAttr.get(attr.id)?.get(value) ?? 0) > 1,
    key: (keyValues) => (byKey.get(keyString(keyValues)) ?? 0) > 1,
  };
}

/**
 * Validates a record's values against its dimension's configuration.
 * Pure function (no UI), so it can later be reused on a backend.
 */
export function validateRecord(dim: Dimension, values: Values, data: AppData, recordId?: string): FieldErrors {
  const others = makeLookup(data)
    .recordsOf(dim.id)
    .filter((r) => r.id !== recordId);
  return check(dim, values, data, recordId, scanOthers(dim, others));
}

/**
 * Validates every stored record of a dimension (e.g. when its configuration changes): the same as validateRecord
 * for each, but in linear time. `dim` may be a draft. Returns the errors of each record that has any, by id.
 */
export function validateRecords(dim: Dimension, data: AppData): Map<string, FieldErrors> {
  const records = makeLookup(data).recordsOf(dim.id);
  const taken = countAll(dim, records);
  const out = new Map<string, FieldErrors>();
  for (const r of records) {
    const errors = check(dim, r.values, data, r.id, taken);
    if (Object.keys(errors).length) out.set(r.id, errors);
  }
  return out;
}

function check(dim: Dimension, values: Values, data: AppData, recordId: string | undefined, taken: Taken): FieldErrors {
  const errors: FieldErrors = {};
  const inheritance = makeLookup(data).inheritance(dim);

  for (const attr of dim.attributes) {
    const value = values[attr.id];
    if (isEmpty(value) && inheritance.attributes.includes(attr)) {
      // no own value: the parents' value counts; parents that disagree don't satisfy "required"
      const e = inheritance.resolve(attr, value, recordId);
      if (e.kind === 'inherited') continue;
      if (e.kind === 'conflict') {
        if (attr.required)
          errors[attr.id] = `Parents disagree (${e.candidates.map((c) => describe(attr, c.value, data)).join(' vs ')}): set a value to resolve`;
        continue;
      }
    }
    const error =
      attr.dataType === 'list'
        ? validateList(attr, value, data, recordId, dim.id).list
        : (validateValue(attr, value, data) ?? selfReferenceLoop(attr, value, data, dim.id, recordId));
    if (error) {
      errors[attr.id] = error;
      continue;
    }
    if (attr.unique && !isEmpty(value) && taken.value(attr, value!)) {
      errors[attr.id] = `Must be unique: "${value}" already exists`;
    }
  }
  keyClash(dim, values, taken, data, errors);
  return errors;
}

/**
 * The key attributes together identify a record: no other record of the dimension may have the same values for all
 * of them. With one key attribute that's "unique"; with several (e.g. Currency + FX Type) each part may repeat.
 */
function keyClash(dim: Dimension, values: Values, taken: Taken, data: AppData, errors: FieldErrors) {
  const keys = keyAttributes(dim);
  if (keys.length === 0 || keys.some((k) => isEmpty(values[k.id]) || errors[k.id])) return;
  if (!taken.key(keys.map((k) => values[k.id]!))) return;
  const message =
    keys.length === 1
      ? `Must be unique: "${values[keys[0].id]}" already exists`
      : `Key must be unique: ${keys.map((k) => k.label).join(' + ')} = ${keys.map((k) => describe(k, values[k.id], data, false)).join(' + ')} already exists`;
  for (const k of keys) errors[k.id] = message;
}

function validateValue(attr: Attribute, v: Value | undefined, data: AppData): string | null {
  if (isEmpty(v)) return attr.required || attr.isKey ? 'Required' : null;
  const c = attr.constraints;

  switch (attr.dataType) {
    case 'string': {
      if (typeof v !== 'string') return 'Must be text';
      if (c.minLength != null && v.length < c.minLength) return `At least ${c.minLength} characters`;
      if (c.maxLength != null && v.length > c.maxLength) return `At most ${c.maxLength} characters`;
      if (c.pattern) {
        try {
          if (!new RegExp(`^(?:${c.pattern})$`).test(v)) return `Must match pattern ${c.pattern}`;
        } catch {
          return 'Invalid pattern in configuration';
        }
      }
      return null;
    }
    case 'integer':
      if (typeof v !== 'number' || !Number.isInteger(v)) return 'Must be a whole number';
      return checkRange(v, c.min, c.max);
    case 'decimal': {
      if (typeof v !== 'number' || !Number.isFinite(v)) return 'Must be a number';
      const places = (String(v).split('.')[1] ?? '').length;
      if (c.decimals != null && places > c.decimals) return `At most ${c.decimals} decimal places`;
      return checkRange(v, c.min, c.max);
    }
    case 'boolean':
      return typeof v === 'boolean' ? null : 'Must be yes/no';
    case 'date': {
      if (typeof v !== 'string' || !isValidDate(v)) return 'Must be a valid date';
      if (c.minDate && v < c.minDate) return `On or after ${c.minDate}`;
      if (c.maxDate && v > c.maxDate) return `On or before ${c.maxDate}`;
      return null;
    }
    case 'reference': {
      const target = makeLookup(data).record(String(v));
      if (!target || target.dimensionId !== attr.reference?.targetDimensionId) return 'Referenced record does not exist';
      return null;
    }
    case 'list':
      return Array.isArray(v) ? null : 'Must be a list';
  }
}

export interface ListErrors {
  /** One message for the whole field (first problem found), or undefined when valid. */
  list?: string;
  /** Per item: field id (or '_row' for the row as a whole) -> message. */
  rows: Record<string, string>[];
}

/**
 * Validates a list value: each item's fields meet their rules ("unique" = unique within this list) and no row is empty.
 * Reference fields that point to the record's own dimension form a hierarchy: a record can't contain itself,
 * directly or indirectly. Pass recordId and dimensionId to enable those checks.
 */
export function validateList(attr: Attribute, value: Value | undefined, data: AppData, recordId?: string, dimensionId?: string): ListErrors {
  if (!isEmpty(value) && !Array.isArray(value)) return { list: 'Must be a list', rows: [] };
  const items = listItems(value);
  if (items.length === 0) return { list: attr.required ? 'Required' : undefined, rows: [] };

  const fields = listFields(attr);
  // reference fields pointing to the own dimension form a hierarchy; loops are errors unless the field allows them
  const hierarchy = fields.filter(
    (f) => f.dataType === 'reference' && dimensionId && f.reference?.targetDimensionId === dimensionId && !f.reference.allowCycles,
  );

  const rows = items.map((item, i) => {
    const errs: Record<string, string> = {};
    for (const f of fields) {
      const v = item[f.id];
      const e = validateValue(f, v, data);
      if (e) errs[f.id] = e;
      else if (f.unique && !isEmpty(v) && items.some((o, j) => j !== i && o[f.id] === v))
        errs[f.id] = `Must be unique in the list (${describe(f, v, data)} is used twice)`;
      else if (recordId && v === recordId && hierarchy.includes(f)) errs[f.id] = "A record can't contain itself";
    }
    if (Object.keys(errs).length === 0 && fields.every((f) => isEmpty(item[f.id]))) errs._row = 'Empty row';
    return errs;
  });

  const bad = rows.findIndex((r) => Object.keys(r).length > 0);
  if (bad >= 0) {
    const [k, msg] = Object.entries(rows[bad])[0];
    const name = k === '_row' ? '' : `${fields.find((f) => f.id === k)?.label ?? k}: `;
    return { list: `Row ${bad + 1}: ${name}${msg}`, rows };
  }

  if (recordId)
    for (const f of hierarchy) {
      const path = findCycle({ listId: attr.id, fieldId: f.id }, dimensionId!, recordId, items, data);
      if (path) return { list: `Circular hierarchy: ${path.map((id) => describe(f, id, data)).join(' → ')}`, rows };
    }
  return { rows };
}

/**
 * A plain (non-list) reference to the own dimension, e.g. Parent: following it from this record must not lead back
 * to the record itself, unless the attribute allows circular references.
 */
function selfReferenceLoop(attr: Attribute, value: Value | undefined, data: AppData, dimensionId: string, recordId?: string): string | null {
  if (
    attr.dataType !== 'reference' ||
    attr.reference?.targetDimensionId !== dimensionId ||
    attr.reference.allowCycles ||
    !recordId ||
    typeof value !== 'string'
  )
    return null;
  if (value === recordId) return "A record can't refer to itself";
  const { record } = makeLookup(data);
  const path = [recordId, value];
  for (let cur = record(value)?.values[attr.id]; typeof cur === 'string'; cur = record(cur)?.values[attr.id]) {
    path.push(cur);
    if (cur === recordId) return `Circular reference: ${path.map((id) => describe(attr, id, data)).join(' → ')}`;
    if (path.length > data.records.length + 1) break; // a loop that doesn't include this record
  }
  return null;
}

/** Readable value for messages: references show the record's name. */
function describe(f: Attribute, v: Value | undefined, data: AppData, quote = true): string {
  return f.dataType === 'reference' && f.reference ? recordName(String(v), makeLookup(data)) : quote ? `"${v}"` : String(v);
}

/**
 * Path start → … → start if following the hierarchy `ref` (using `items` for start itself, as it is being edited)
 * leads back to start.
 */
function findCycle(ref: HierarchyRef, dimensionId: string, start: string, items: ListItem[], data: AppData): string[] | null {
  const links = makeLookup(data).links(dimensionId, ref);
  const children = (id: string) =>
    (id === start ? items : links.childItems(id)).map((i) => i[ref.fieldId]).filter((c): c is string => typeof c === 'string' && c !== '');
  const visited = new Set<string>();
  const walk = (id: string, path: string[]): string[] | null => {
    for (const c of children(id)) {
      if (c === start) return [...path, c];
      if (visited.has(c)) continue;
      visited.add(c);
      const found = walk(c, [...path, c]);
      if (found) return found;
    }
    return null;
  };
  return walk(start, [start]);
}

/**
 * A real calendar date as YYYY-MM-DD. Date.parse alone isn't enough: it rolls days that don't exist into the next
 * month (2024-02-31 → 2 March), so the parts are checked against the date they produce.
 */
export function isValidDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function checkRange(v: number, min?: number, max?: number): string | null {
  if (min != null && v < min) return `Must be ≥ ${min}`;
  if (max != null && v > max) return `Must be ≤ ${max}`;
  return null;
}

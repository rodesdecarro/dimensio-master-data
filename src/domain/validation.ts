import { recordName } from './template';
import { makeLookup } from './dataIndex';
import {
  isEmpty,
  listFields,
  listItems,
  type AppData,
  type Attribute,
  type Dimension,
  type HierarchyRef,
  type ListItem,
  type Value,
  type Values,
} from './types';

/** attributeId -> error message */
export type FieldErrors = Record<string, string>;

/**
 * Validates a record's values against its dimension's configuration.
 * Pure function (no UI), so it can later be reused on a backend.
 */
export function validateRecord(dim: Dimension, values: Values, data: AppData, recordId?: string): FieldErrors {
  const errors: FieldErrors = {};
  const lookup = makeLookup(data);
  const siblings = lookup.recordsOf(dim.id).filter((r) => r.id !== recordId);
  const inheritance = lookup.inheritance(dim);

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
    if (attr.unique && !isEmpty(value) && siblings.some((r) => r.values[attr.id] === value)) {
      errors[attr.id] = `Must be unique: "${value}" already exists`;
    }
  }
  keyClash(dim, values, siblings, data, errors);
  return errors;
}

/**
 * The key attributes together identify a record: no other record of the dimension may have the same values for all
 * of them. With one key attribute that's "unique"; with several (e.g. Currency + FX Type) each part may repeat.
 */
function keyClash(dim: Dimension, values: Values, siblings: readonly { values: Values }[], data: AppData, errors: FieldErrors) {
  const keys = dim.attributes.filter((a) => a.isKey);
  if (keys.length === 0 || keys.some((k) => isEmpty(values[k.id]) || errors[k.id])) return;
  if (!siblings.some((r) => keys.every((k) => r.values[k.id] === values[k.id]))) return;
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

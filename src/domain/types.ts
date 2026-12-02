// ---------- Metadata (edited in the Configuration screen) ----------

export const DATA_TYPES = ['string', 'integer', 'decimal', 'boolean', 'date', 'reference', 'list'] as const;
export type DataType = (typeof DATA_TYPES)[number];

export interface Constraints {
  // string
  minLength?: number;
  maxLength?: number;
  pattern?: string; // regex, must match the whole value
  // integer / decimal
  min?: number;
  max?: number;
  decimals?: number; // max decimal places (decimal only)
  // date (YYYY-MM-DD)
  minDate?: string;
  maxDate?: string;
}

/** A reference shows the target record with the target dimension's display template. */
export interface ReferenceConfig {
  targetDimensionId: string;
  /**
   * Only meaningful when the reference points to its own dimension (e.g. Child_Entity, Parent):
   * true = loops are valid data (e.g. a directed graph); false/undefined = a record can't (indirectly) contain itself.
   */
  allowCycles?: boolean;
}

/**
 * A list is a small table stored on the record: each item (row) holds values for the item fields.
 * Pointing to other records is just a Reference field; a Reference to the own dimension forms a hierarchy.
 */
export interface ListConfig {
  /** columns of each item, e.g. Child_Entity (Reference) + Order (Integer); or just Email (Text) */
  fields: Attribute[];
  /** id of the field that orders the items */
  sortBy?: string;
  /**
   * How an item is shown (e.g. in the hierarchy viewer); placeholders are item field keys, and a Reference
   * field renders with its target dimension's template. E.g. "{Child_Entity}" or "{Multiplier} {Child_Account}".
   * Empty = all fields except the order field.
   */
  displayTemplate?: string;
}

export type FieldWidth = '1/2' | '1/3' | '1/4';
export const FIELD_WIDTHS: FieldWidth[] = ['1/2', '1/3', '1/4'];

export interface Attribute {
  id: string; // internal, immutable
  key: string; // technical name, used in display templates; renaming rewrites them (see renameKeysInTemplates)
  label: string; // display name, freely editable
  dataType: DataType;
  required: boolean; // for a list: at least one item
  unique: boolean; // for an item field: unique among the items of the same list
  /**
   * Part of the record's key: required. The key attributes together must be unique: one key attribute is unique on
   * its own; several (e.g. Currency + FX Type) only as a combination (see keyClash in validation.ts).
   */
  isKey: boolean;
  constraints: Constraints;
  order: number; // position in forms and grids
  /** Show as a column in the maintenance grid. Unset = default (yes, except lists); see inGrid. Not used on item fields. */
  showInGrid?: boolean;
  /** Share of the form row the field takes in the record form (unset = full width). Narrow forms widen it; see .record-form in styles.css. Not used on item fields. */
  width?: FieldWidth;
  /** Start a new row in the record form, even when the field would fit next to the previous one. Not used on item fields. */
  newLine?: boolean;
  reference?: ReferenceConfig; // only when dataType === 'reference'
  list?: ListConfig; // only when dataType === 'list'
  /**
   * Inherit the value down this hierarchy (a list of the same dimension and its Reference field back to it):
   * a record without its own value takes its parents' value; parents that disagree are a conflict. See inheritance.ts.
   * Not used on item fields.
   */
  inherit?: HierarchyRef;
}

/** Points to a hierarchy by ids: a list attribute and its Reference item field back to the same dimension. */
export interface HierarchyRef {
  listId: string;
  fieldId: string;
}

/** A hierarchy's id as a string, e.g. "att_ent_children.att_ent_ch_entity" (used in URLs and option values). */
export const hierarchyKey = (ref: HierarchyRef) => `${ref.listId}.${ref.fieldId}`;

export interface Dimension {
  id: string; // internal, immutable
  key: string; // technical name; not referenced internally (data is keyed by ids)
  label: string;
  description: string;
  attributes: Attribute[];
  /** How records are shown everywhere (references, hierarchy, titles), e.g. "{Alias} ({ID})". Empty = suggested. */
  displayTemplate: string;
  /** id of the attribute that orders records (pickers, grid default, hierarchy top level). Empty = by display text. */
  sortBy?: string;
}

// ---------- Records (edited in the Maintenance screen) ----------

export type Scalar = string | number | boolean | null;
/** Keyed by attribute id (not key), so renaming never breaks data. */
export interface Values {
  [attributeId: string]: Value | undefined;
}
/** One row of a list: item field id -> value. */
export type ListItem = Values;
export type Value = Scalar | ListItem[];

export interface DataRecord {
  id: string; // internal UUID
  dimensionId: string;
  values: Values;
  createdAt: string;
  updatedAt: string;
  createdBy?: string; // user name (set by the repository)
  updatedBy?: string;
}

export interface AppData {
  dimensions: Dimension[];
  records: DataRecord[];
}

// ---------- Helpers ----------

export const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Is the attribute a column of the maintenance grid? Unset means: everything except lists. */
export function inGrid(attr: Attribute): boolean {
  return attr.showInGrid ?? attr.dataType !== 'list';
}

export function sortedAttributes(dim: Dimension): Attribute[] {
  return [...dim.attributes].sort((a, b) => a.order - b.order);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * Structural equality of plain data (values, configuration): key order doesn't matter and a property set to
 * undefined counts as missing. Array order does matter.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => deepEqual(x, (b as unknown[])[i]));
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** The value a new record (or a new list row) starts with: Yes/No starts as No, a list as empty, the rest blank. */
export function emptyValue(attr: Attribute): Value {
  return attr.dataType === 'boolean' ? false : attr.dataType === 'list' ? [] : null;
}

export function isEmpty(v: Value | undefined): boolean {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

/**
 * Builds an attribute, filling in the defaults: label = key, a key attribute is required (its uniqueness comes from
 * the key rule, so that several attributes can form a key together), not unique on its own, no constraints. Used by the configuration editor, the demo data and the tests.
 */
export function attribute(a: Pick<Attribute, 'id' | 'key' | 'dataType' | 'order'> & Partial<Attribute>): Attribute {
  const isKey = a.isKey ?? false;
  return { label: a.key, required: isKey, unique: false, isKey, constraints: {}, ...a };
}

export function blankAttribute(order: number): Attribute {
  return attribute({ id: newId('att'), key: '', dataType: 'string', order });
}

/** Item fields of a list attribute, in configured order. */
export function listFields(attr: Attribute): Attribute[] {
  return [...(attr.list?.fields ?? [])].sort((a, b) => a.order - b.order);
}

export function listItems(v: Value | undefined): ListItem[] {
  return Array.isArray(v) ? v : [];
}

/** Items in the configured order (by the "sortBy" field); empty values last. Stable. */
export function sortListItems(attr: Attribute, items: ListItem[]): ListItem[] {
  const by = attr.list?.sortBy;
  if (!by) return items;
  return [...items].sort((a, b) => compareValues(a[by], b[by]));
}

/**
 * Text order with numbers in their numeric order ("Item 2" before "Item 10"). One shared collator: localeCompare
 * with options builds a new one on every call, which dominates sorting thousands of records.
 */
export const naturalOrder = new Intl.Collator(undefined, { numeric: true });

export function compareValues(a: Value | undefined, b: Value | undefined): number {
  const ea = isEmpty(a);
  const eb = isEmpty(b);
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return naturalOrder.compare(String(a), String(b));
}

/**
 * Drops values of attributes that no longer exist (also item fields of lists)
 * and puts list items in their configured order.
 */
export function normalizeValues(dim: Dimension, values: Values): Values {
  const out: Values = {};
  for (const attr of dim.attributes) {
    if (!(attr.id in values)) continue;
    const v = values[attr.id];
    if (attr.dataType === 'list' && Array.isArray(v)) {
      const known = new Set(listFields(attr).map((f) => f.id));
      const items = v.map((item) => Object.fromEntries(Object.entries(item).filter(([k]) => known.has(k))) as ListItem);
      out[attr.id] = sortListItems(attr, items);
    } else out[attr.id] = v;
  }
  return out;
}

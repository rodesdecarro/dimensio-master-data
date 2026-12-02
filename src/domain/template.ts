import type { Lookup } from './dataIndex';
import { plainText, renderTemplateNodes, type FieldResolver, type Rich, type XValue } from './templateLang';
import {
  compareValues,
  isEmpty,
  listFields,
  listItems,
  naturalOrder,
  sortedAttributes,
  sortListItems,
  type Attribute,
  type DataRecord,
  type Dimension,
  type ListItem,
  type Value,
  type Values,
} from './types';

export type { Rich, Segment } from './templateLang';
export { plainText } from './templateLang';

const MAX_DEPTH = 3; // protects against reference cycles (A -> B -> A ...)

/** Formula value of a field: numbers stay numbers, references bring their target's (formatted) display text. */
function fieldValue(attr: Attribute, value: Value | undefined, lookup: Lookup, depth: number): XValue {
  if (isEmpty(value)) return '';
  switch (attr.dataType) {
    case 'integer':
    case 'decimal':
      return typeof value === 'number' ? value : String(value);
    case 'boolean':
      return value === true;
    case 'reference':
    case 'list':
      return { rich: formatValueRich(attr, value, lookup, depth) };
    default:
      return String(value);
  }
}

/**
 * The attribute a field key or path names, starting from `attrs` (a dimension's attributes or a list's item fields):
 * "Currency" is an attribute; "Child_Entity.Currency.Code" goes through References (Child_Entity → Entity,
 * Currency → Currency) to Code. `step` is called for each reference passed, with its attribute. Returns the final
 * attribute, or why the path doesn't work.
 */
export function resolveFieldPath(
  path: string,
  attrs: Attribute[],
  dimension: (id: string) => Dimension | undefined,
  step?: (through: Attribute) => void,
): { attr: Attribute } | { error: string } {
  const parts = path.split('.');
  let fields = attrs;
  for (let i = 0; ; i++) {
    const attr = fields.find((a) => a.key === parts[i]);
    if (!attr) return { error: i === 0 ? `unknown field ${parts[0]}` : `${parts.slice(0, i).join('.')} has no attribute ${parts[i]}` };
    if (i === parts.length - 1) return { attr };
    const target = attr.dataType === 'reference' && attr.reference ? dimension(attr.reference.targetDimensionId) : undefined;
    if (!target) return { error: `${parts.slice(0, i + 1).join('.')} is not a Reference, so ".${parts[i + 1]}" can't follow it` };
    step?.(attr);
    fields = target.attributes;
  }
}

/** A FieldCheck (see analyzeTemplate) for templates over `attrs`, allowing paths through references. */
export function fieldPathChecker(attrs: Attribute[], dimension: (id: string) => Dimension | undefined) {
  return (path: string): string | null => {
    const r = resolveFieldPath(path, attrs, dimension);
    return 'error' in r ? r.error : null;
  };
}

/** Renders a template whose fields are `attrs`, against `values`, as styled segments. */
export function renderTemplateRich(template: string, attrs: Attribute[], values: Values, lookup: Lookup, depth = 0): Rich {
  const field: FieldResolver = (path) => {
    // follow the path through references, reading each record's effective (inherited) values; a gap is blank
    let current: Values | undefined = values;
    const r = resolveFieldPath(path, attrs, lookup.dimension, (through) => {
      const id = current?.[through.id];
      const rec = typeof id === 'string' ? lookup.record(id) : undefined;
      current = rec ? lookup.values(rec) : undefined;
    });
    if ('error' in r) return undefined;
    return current ? fieldValue(r.attr, current[r.attr.id], lookup, depth + 1) : '';
  };
  return renderTemplateNodes(template, field);
}

/** Same as renderTemplateRich, as plain text (for titles, options, search, the log). */
export function renderTemplate(template: string, attrs: Attribute[], values: Values, lookup: Lookup, depth = 0): string {
  return plainText(renderTemplateRich(template, attrs, values, lookup, depth));
}

/** Sensible default template for a dimension, e.g. "{Alias} ({ID})", or "{Currency} {FX_Type}" for a key of two parts. */
export function suggestTemplate(dim: Dimension): string {
  const attrs = sortedAttributes(dim);
  const key = attrs
    .filter((a) => a.isKey)
    .map((a) => `{${a.key}}`)
    .join(' ');
  const text = attrs.find((a) => a.dataType === 'string' && !a.isKey);
  if (key && text) return `{${text.key}} (${key})`;
  if (key) return key;
  const first = text ?? attrs[0];
  return first ? `{${first.key}}` : '';
}

/** The dimension's display template, or a suggested one while none is configured. */
export function displayTemplateOf(dim: Dimension): string {
  return dim.displayTemplate?.trim() || suggestTemplate(dim);
}

/** How a record is shown everywhere (references, hierarchy, titles): the dimension's display template. */
export function renderRecordRich(dim: Dimension, rec: DataRecord, lookup: Lookup, depth = 0): Rich {
  return renderTemplateRich(displayTemplateOf(dim), dim.attributes, lookup.values(rec), lookup, depth);
}
export function renderRecord(dim: Dimension, rec: DataRecord, lookup: Lookup, depth = 0): string {
  return plainText(renderRecordRich(dim, rec, lookup, depth));
}

/** A record's display text (its dimension's template), by id; the id itself if the record no longer exists. */
export function recordName(id: string, lookup: Lookup): string {
  const rec = lookup.record(id);
  const dim = rec && lookup.dimension(rec.dimensionId);
  return rec && dim ? renderRecord(dim, rec, lookup) : id;
}

/** Several records by name, e.g. "inherited from A, B"; `max` shortens long lists to "A, B, C +2 more". */
export function recordNames(ids: readonly string[], lookup: Lookup, max = Infinity): string {
  const names = ids.map((id) => recordName(id, lookup));
  return names.length > max ? `${names.slice(0, max).join(', ')} +${names.length - max} more` : names.join(', ');
}

/**
 * How one item of a list is shown: the list's display template over its item fields
 * (e.g. "{Multiplier} {Child_Account}"), or all fields except the order field joined by " · ".
 */
export function renderListItemRich(attr: Attribute, item: ListItem, lookup: Lookup, depth = 0): Rich {
  const fields = listFields(attr);
  const template = attr.list?.displayTemplate?.trim();
  if (template) return renderTemplateRich(template, fields, item, lookup, depth);
  const parts = fields
    .filter((f) => f.id !== attr.list?.sortBy)
    .map((f) => formatValueRich(f, item[f.id], lookup, depth + 1))
    .filter((r) => plainText(r));
  return parts.flatMap((r, i) => (i ? [{ text: ' · ' }, ...r] : r));
}
export function renderListItem(attr: Attribute, item: ListItem, lookup: Lookup, depth = 0): string {
  return plainText(renderListItemRich(attr, item, lookup, depth));
}

/** Human-readable value with formatting (references and lists render their templates). */
export function formatValueRich(attr: Attribute, value: Value | undefined, lookup: Lookup, depth = 0): Rich {
  if (isEmpty(value)) return [];
  switch (attr.dataType) {
    case 'reference': {
      const target = lookup.record(String(value));
      const targetDim = attr.reference && lookup.dimension(attr.reference.targetDimensionId);
      if (!target || !targetDim) return [{ text: `⚠ missing (${value})` }];
      if (depth > MAX_DEPTH) return [{ text: target.id }];
      return renderRecordRich(targetDim, target, lookup, depth);
    }
    case 'list':
      return sortListItems(attr, listItems(value))
        .map((item) => renderListItemRich(attr, item, lookup, depth))
        .flatMap((r, i) => (i ? [{ text: ', ' }, ...r] : r));
    case 'boolean':
      return [{ text: value ? 'Yes' : 'No' }];
    default:
      return [{ text: String(value) }];
  }
}

/** Human-readable value for grids, read-only views, search and the log (plain text). */
export function formatValue(attr: Attribute, value: Value | undefined, lookup: Lookup, depth = 0): string {
  return plainText(formatValueRich(attr, value, lookup, depth));
}

/**
 * The dimension's record order (its "Order by" attribute; numbers numerically, everything else by displayed text),
 * then by display text. Used for reference pickers, the grid's default order and hierarchy top-level nodes.
 */
export function compareRecords(dim: Dimension, lookup: Lookup): (a: DataRecord, b: DataRecord) => number {
  const by = dim.attributes.find((a) => a.id === dim.sortBy);
  // a sort compares each record many times: render its text (and its "Order by" value) once
  const texts = new Map<DataRecord, string>();
  const text = (r: DataRecord) => {
    let t = texts.get(r);
    if (t === undefined) texts.set(r, (t = renderRecord(dim, r, lookup)));
    return t;
  };
  const byText = (a: DataRecord, b: DataRecord) => naturalOrder.compare(text(a), text(b));
  if (!by) return byText;
  const keys = new Map<DataRecord, Value | undefined>();
  const key = (r: DataRecord): Value | undefined => {
    if (keys.has(r)) return keys.get(r);
    const v = lookup.values(r)[by.id];
    const k = typeof v === 'number' || isEmpty(v) ? v : formatValue(by, v, lookup);
    keys.set(r, k);
    return k;
  };
  return (a, b) => compareValues(key(a), key(b)) || byText(a, b);
}

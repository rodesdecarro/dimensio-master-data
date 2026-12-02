import type { Lookup } from './dataIndex';
import { plainText, renderTemplateNodes, toText, type FieldResolver, type Rich, type XValue } from './templateLang';
import {
  compareValues,
  isEmpty,
  listFields,
  listItems,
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

/**
 * Formula value of a field: numbers stay numbers; references bring their target's (formatted) display text, plus its
 * key for comparisons and calculations.
 */
function fieldValue(attr: Attribute, value: Value | undefined, lookup: Lookup, depth: number): XValue {
  if (isEmpty(value)) return '';
  switch (attr.dataType) {
    case 'integer':
    case 'decimal':
      return typeof value === 'number' ? value : String(value);
    case 'boolean':
      return value === true;
    case 'reference': {
      const key = referenceKey(String(value), lookup, depth);
      return key === undefined ? { rich: formatValueRich(attr, value, lookup, depth) } : { rich: formatValueRich(attr, value, lookup, depth), key };
    }
    case 'list':
      return { rich: formatValueRich(attr, value, lookup, depth) };
    default:
      return String(value);
  }
}

/**
 * The key of a referenced record, as a formula compares it: the key attribute's value, or for a key of several
 * attributes their values joined by " + " (e.g. "EUR + AVG"). A key that is itself a reference uses that record's key.
 * Undefined when the record is missing or its dimension has no key (then the display text is compared).
 */
function referenceKey(id: string, lookup: Lookup, depth: number): string | number | boolean | undefined {
  const rec = lookup.record(id);
  const dim = rec && lookup.dimension(rec.dimensionId);
  const keys = dim ? sortedAttributes(dim).filter((a) => a.isKey) : [];
  if (!rec || keys.length === 0 || depth > MAX_DEPTH) return undefined;
  const parts = keys.map((k) => {
    const v = rec.values[k.id];
    if (isEmpty(v)) return '';
    if (k.dataType === 'reference') return referenceKey(String(v), lookup, depth + 1) ?? '';
    return typeof v === 'number' || typeof v === 'boolean' ? v : String(v);
  });
  return parts.length === 1 ? parts[0] : parts.map((p) => toText(p)).join(' + ');
}

/** Renders a template whose fields are `attrs`, against `values`, as styled segments. */
export function renderTemplateRich(template: string, attrs: Attribute[], values: Values, lookup: Lookup, depth = 0): Rich {
  const field: FieldResolver = (key) => {
    const attr = attrs.find((a) => a.key === key);
    return attr ? fieldValue(attr, values[attr.id], lookup, depth + 1) : undefined;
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
  const text = (r: DataRecord) => renderRecord(dim, r, lookup);
  const byText = (a: DataRecord, b: DataRecord) => text(a).localeCompare(text(b), undefined, { numeric: true });
  if (!by) return byText;
  const key = (r: DataRecord): Value | undefined => {
    const v = lookup.values(r)[by.id];
    return typeof v === 'number' || isEmpty(v) ? v : formatValue(by, v, lookup);
  };
  return (a, b) => compareValues(key(a), key(b)) || byText(a, b);
}

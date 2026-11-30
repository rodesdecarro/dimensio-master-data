/**
 * Small builders for test scenarios: a dimension, a few records, and you have data to test a rule or reproduce a bug.
 *
 *   const node = dimension('Node', [text('Code', { isKey: true }), text('Currency'), children('Node')]);
 *   const data = dataset([node], [
 *     record(node, 'A', { Code: 'A', Currency: 'EUR', Children: items('B') }),
 *     record(node, 'B', { Code: 'B' }),
 *   ]);
 *
 * Attribute ids default to their keys, so values can be written by key (`{ Code: 'A' }`). Record ids are whatever
 * you pass, so references can use readable ids too. Orders follow the position in the list.
 * For bigger, realistic data use testFixture.ts; never the demo seed (it changes freely).
 */
import { attribute, type AppData, type Attribute, type DataRecord, type Dimension, type ListItem, type Values } from '../domain/types';

type Extra = Partial<Attribute>;

const make = (key: string, dataType: Attribute['dataType'], extra: Extra = {}) => attribute({ id: key, key, dataType, order: 0, ...extra });

export const text = (key: string, extra?: Extra) => make(key, 'string', extra);
export const int = (key: string, extra?: Extra) => make(key, 'integer', extra);
export const decimal = (key: string, extra?: Extra) => make(key, 'decimal', extra);
export const bool = (key: string, extra?: Extra) => make(key, 'boolean', extra);
export const date = (key: string, extra?: Extra) => make(key, 'date', extra);

/** A reference to another dimension (by its id, which `dimension()` sets to the key you give it). */
export const ref = (key: string, targetDimensionId: string, extra?: Extra) => make(key, 'reference', { reference: { targetDimensionId }, ...extra });

/** A list attribute; `options` sets its order field and item template (by item field id = key). */
export function list(key: string, fields: Attribute[], options: { sortBy?: string; displayTemplate?: string } & Extra = {}) {
  const { sortBy, displayTemplate, ...extra } = options;
  return make(key, 'list', { list: { fields: numbered(fields), sortBy, displayTemplate }, ...extra });
}

/**
 * The usual hierarchy: a "Children" list whose "Child" field points back to the dimension (required, unique in
 * the list). Fill it with `items(...)`. The hierarchy's ids are { listId: 'Children', fieldId: 'Child' }.
 */
export function children(dimensionId: string, options: { allowCycles?: boolean } = {}) {
  return list('Children', [
    ref('Child', dimensionId, { required: true, unique: true, reference: { targetDimensionId: dimensionId, allowCycles: options.allowCycles } }),
  ]);
}
export const HIERARCHY = { listId: 'Children', fieldId: 'Child' };

/** Items of a `children()` list: items('B', 'C') → [{ Child: 'B' }, { Child: 'C' }]. */
export const items = (...childIds: string[]): ListItem[] => childIds.map((Child) => ({ Child }));

/** A dimension; its id, key and label are `id` unless `extra` says otherwise. An empty template means "suggested". */
export function dimension(id: string, attributes: Attribute[], extra: Partial<Dimension> = {}): Dimension {
  return { id, key: id, label: id, description: '', displayTemplate: '', attributes: numbered(attributes), ...extra };
}

const ts = '2026-01-01T00:00:00.000Z';

/** A record of `dim` (a dimension or its id). */
export function record(dim: Dimension | string, id: string, values: Values): DataRecord {
  return { id, dimensionId: typeof dim === 'string' ? dim : dim.id, values, createdAt: ts, updatedAt: ts };
}

export const dataset = (dimensions: Dimension[], records: DataRecord[]): AppData => ({ dimensions, records });

/** The attribute of `dim` with this key (handy for calling domain functions that take an Attribute). */
export function attr(dim: Dimension, key: string): Attribute {
  const a = dim.attributes.find((x) => x.key === key);
  if (!a) throw new Error(`No attribute "${key}" in ${dim.key}`);
  return a;
}

function numbered(attributes: Attribute[]): Attribute[] {
  return attributes.map((a, i) => ({ ...a, order: i + 1 }));
}

import { describe, expect, it } from 'vitest';
import { describeDimensionChange } from './audit';
import { inheritanceOf } from './inheritance';
import { validateDimension } from './integrity';
import { makeLookup, renderRecord } from './template';
import { attribute, type AppData, type Attribute, type DataRecord, type Dimension, type Values } from './types';
import { validateRecord } from './validation';

const ts = '2026-11-30T00:00:00.000Z';
const field = (id: string, key: string, dataType: Attribute['dataType'], order: number, extra: Partial<Attribute> = {}): Attribute =>
  attribute({ id, key, dataType, order, ...extra });

/** Node: Code (key), Currency (inherits down Children), Children list → Node. */
function makeDim(currency: Partial<Attribute> = {}, allowCycles = false): Dimension {
  return {
    id: 'dim_n',
    key: 'Node',
    label: 'Node',
    description: '',
    displayTemplate: '{Code} {Currency}',
    attributes: [
      field('code', 'Code', 'string', 1, { isKey: true }),
      field('cur', 'Currency', 'string', 2, { required: true, inherit: { listId: 'ch', fieldId: 'ch_n' }, ...currency }),
      field('ch', 'Children', 'list', 3, {
        list: { fields: [field('ch_n', 'Child', 'reference', 1, { reference: { targetDimensionId: 'dim_n', allowCycles } })] },
      }),
    ],
  };
}
const node = (code: string, cur: string | null, children: string[] = []): DataRecord => ({
  id: code,
  dimensionId: 'dim_n',
  createdAt: ts,
  updatedAt: ts,
  values: { code, cur, ch: children.map((c) => ({ ch_n: c })) } as Values,
});

//   A (EUR) ─┬─ B ─┬─ D        D has two parents: B (EUR, from A) and C (GBP) → conflict
//            │     └─ E        E inherits EUR from A through B
//            └─ C (GBP) ─ D
//   F (no currency, no parent)
//   G (EUR) ─ H ; I (EUR) ─ H  H's parents agree → inherited, both sources
const dim = makeDim();
const data: AppData = {
  dimensions: [dim],
  records: [
    node('A', 'EUR', ['B', 'C']),
    node('B', null, ['D', 'E']),
    node('C', 'GBP', ['D']),
    node('D', null),
    node('E', null),
    node('F', null),
    node('G', 'EUR', ['H']),
    node('I', 'EUR', ['H']),
    node('H', null),
  ],
};
const cur = dim.attributes[1];
const inh = inheritanceOf(data, dim);
const resolve = (id: string, own: string | null = null) => inh.resolve(cur, own, id);

describe('inherited attributes', () => {
  it('a record without a value takes its parents value, through several levels', () => {
    expect(resolve('B')).toEqual({ kind: 'inherited', value: 'EUR', sources: ['A'] });
    expect(resolve('E')).toEqual({ kind: 'inherited', value: 'EUR', sources: ['A'] });
  });

  it('its own value wins (override)', () => {
    expect(resolve('C', 'GBP')).toEqual({ kind: 'own', value: 'GBP' });
    expect(resolve('E', 'USD')).toEqual({ kind: 'own', value: 'USD' });
  });

  it('parents that disagree are a conflict: no value is picked', () => {
    const e = resolve('D');
    expect(e.kind).toBe('conflict');
    if (e.kind !== 'conflict') return;
    expect(e.candidates.map((c) => [c.value, c.sources]).sort()).toEqual([
      ['EUR', ['A']],
      ['GBP', ['C']],
    ]);
    expect(inh.effectiveValues(data.records.find((r) => r.id === 'D')!.values, 'D').cur).toBeNull();
  });

  it('parents that agree merge their sources', () => {
    expect(resolve('H')).toEqual({ kind: 'inherited', value: 'EUR', sources: ['G', 'I'] });
  });

  it('nothing to inherit without parents', () => {
    expect(resolve('F')).toEqual({ kind: 'none' });
  });

  it('templates and lookups use the effective value', () => {
    const lookup = makeLookup(data);
    expect(
      renderRecord(
        dim,
        data.records.find((r) => r.id === 'E')!,
        lookup,
      ),
    ).toBe('E EUR');
    expect(
      renderRecord(
        dim,
        data.records.find((r) => r.id === 'D')!,
        lookup,
      ),
    ).toBe('D '); // conflict: empty
  });

  it('validation: an inherited value satisfies "required"; a conflict or nothing does not', () => {
    const v = (id: string) => validateRecord(dim, data.records.find((r) => r.id === id)!.values, data, id);
    expect(v('E')).toEqual({});
    expect(v('H')).toEqual({});
    expect(v('D').cur).toMatch(/^Parents disagree \("EUR" vs "GBP"\)/);
    expect(v('F').cur).toBe('Required');
    expect(validateRecord(dim, { code: 'D', cur: 'USD', ch: [] }, data, 'D')).toEqual({}); // an override settles it
  });

  it('a conflict is not an error when the attribute is optional', () => {
    const optional = makeDim({ required: false });
    const d2 = { ...data, dimensions: [optional] };
    expect(validateRecord(optional, d2.records.find((r) => r.id === 'D')!.values, d2, 'D')).toEqual({});
  });

  it('stops at loops in hierarchies that allow them', () => {
    const loopDim = makeDim({}, true);
    const loop: AppData = { dimensions: [loopDim], records: [node('X', null, ['Y']), node('Y', null, ['X']), node('Z', 'CHF', ['X'])] };
    const i = inheritanceOf(loop, loopDim);
    expect(i.resolve(loopDim.attributes[1], null, 'Y')).toEqual({ kind: 'inherited', value: 'CHF', sources: ['Z'] });
  });

  it('configuration: only non-key, non-unique attributes on an existing hierarchy can inherit', () => {
    const errs = (d: Dimension) => validateDimension(d, { dimensions: [], records: [] }).errors;
    expect(errs(dim)).toEqual([]);
    expect(errs(makeDim({ unique: true }))).toEqual([expect.stringContaining("can't inherit")]);
    expect(errs(makeDim({ inherit: { listId: 'ch', fieldId: 'nope' } }))).toEqual([expect.stringContaining('no longer exists')]);
  });

  it('the log notes inheritance changes', () => {
    expect(describeDimensionChange(makeDim({ inherit: undefined }), dim)).toContain('Currency inherits from Children.Child');
    expect(describeDimensionChange(dim, makeDim({ inherit: undefined }))).toContain('Currency no longer inherits');
  });
});

describe('data index (makeLookup)', () => {
  it('is built once per snapshot and indexes records by id and by dimension', () => {
    const lookup = makeLookup(data);
    expect(makeLookup(data)).toBe(lookup);
    expect(lookup.record('E')?.id).toBe('E');
    expect(lookup.recordsOf('dim_n').length).toBe(data.records.length);
    expect(lookup.recordsOf('nope')).toEqual([]);
    expect(lookup.inheritance(dim)).toBe(lookup.inheritance(dim));
  });

  it('is rebuilt when a copy gets new record or dimension lists', () => {
    const copy = { ...data, records: [...data.records] };
    const before = makeLookup(copy);
    copy.records = copy.records.filter((r) => r.id !== 'A'); // as the repository does when deleting
    const after = makeLookup(copy);
    expect(after).not.toBe(before);
    expect(after.record('A')).toBeUndefined();
    expect(after.inheritance(dim).resolve(cur, null, 'B')).toEqual({ kind: 'none' }); // A gave B its currency
  });
});

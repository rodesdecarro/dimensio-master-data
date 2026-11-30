import { describe, expect, it } from 'vitest';
import { describeDimensionChange } from './audit';
import { inheritanceOf } from './inheritance';
import { validateDimension } from './integrity';
import { recordName, recordNames, renderRecord } from './template';
import { makeLookup } from './dataIndex';
import { attr, children, dataset, dimension, HIERARCHY, items, record, text } from '../test/builders';
import type { Attribute, Dimension } from './types';
import { validateRecord } from './validation';

/** Node: Code (key), Currency (inherits down Children), Children list → Node. */
function makeDim(currency: Partial<Attribute> = {}, allowCycles = false): Dimension {
  return dimension(
    'Node',
    [text('Code', { isKey: true }), text('Currency', { required: true, inherit: HIERARCHY, ...currency }), children('Node', { allowCycles })],
    {
      displayTemplate: '{Code} {Currency}',
    },
  );
}
const node = (code: string, currency: string | null, kids: string[] = []) => record('Node', code, { Code: code, Currency: currency, Children: items(...kids) });

//   A (EUR) ─┬─ B ─┬─ D        D has two parents: B (EUR, from A) and C (GBP) → conflict
//            │     └─ E        E inherits EUR from A through B
//            └─ C (GBP) ─ D
//   F (no currency, no parent)
//   G (EUR) ─ H ; I (EUR) ─ H  H's parents agree → inherited, both sources
const dim = makeDim();
const data = dataset(
  [dim],
  [node('A', 'EUR', ['B', 'C']), node('B', null, ['D', 'E']), node('C', 'GBP', ['D']), node('D', null), node('E', null), node('F', null)].concat([
    node('G', 'EUR', ['H']),
    node('I', 'EUR', ['H']),
    node('H', null),
  ]),
);
const rec = (id: string) => data.records.find((r) => r.id === id)!;
const cur = attr(dim, 'Currency');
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
    expect(inh.effectiveValues(rec('D').values, 'D').Currency).toBeNull();
  });

  it('parents that agree merge their sources', () => {
    expect(resolve('H')).toEqual({ kind: 'inherited', value: 'EUR', sources: ['G', 'I'] });
  });

  it('nothing to inherit without parents', () => {
    expect(resolve('F')).toEqual({ kind: 'none' });
  });

  it('templates and lookups use the effective value', () => {
    const lookup = makeLookup(data);
    expect(renderRecord(dim, rec('E'), lookup)).toBe('E EUR');
    expect(renderRecord(dim, rec('D'), lookup)).toBe('D '); // conflict: empty
  });

  it('validation: an inherited value satisfies "required"; a conflict or nothing does not', () => {
    const v = (id: string) => validateRecord(dim, rec(id).values, data, id);
    expect(v('E')).toEqual({});
    expect(v('H')).toEqual({});
    expect(v('D').Currency).toMatch(/^Parents disagree \("EUR" vs "GBP"\)/);
    expect(v('F').Currency).toBe('Required');
    expect(validateRecord(dim, { Code: 'D', Currency: 'USD', Children: [] }, data, 'D')).toEqual({}); // an override settles it
  });

  it('a conflict is not an error when the attribute is optional', () => {
    const optional = makeDim({ required: false });
    const d2 = { ...data, dimensions: [optional] };
    expect(validateRecord(optional, rec('D').values, d2, 'D')).toEqual({});
  });

  it('stops at loops in hierarchies that allow them', () => {
    const loopDim = makeDim({}, true);
    const loop = dataset([loopDim], [node('X', null, ['Y']), node('Y', null, ['X']), node('Z', 'CHF', ['X'])]);
    const i = inheritanceOf(loop, loopDim);
    expect(i.resolve(attr(loopDim, 'Currency'), null, 'Y')).toEqual({ kind: 'inherited', value: 'CHF', sources: ['Z'] });
  });

  it('configuration: only non-key, non-unique attributes on an existing hierarchy can inherit', () => {
    const errs = (d: Dimension) => validateDimension(d, { dimensions: [], records: [] }).errors;
    expect(errs(dim)).toEqual([]);
    expect(errs(makeDim({ unique: true }))).toEqual([expect.stringContaining("can't inherit")]);
    expect(errs(makeDim({ inherit: { listId: 'Children', fieldId: 'nope' } }))).toEqual([expect.stringContaining('no longer exists')]);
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
    expect(lookup.recordsOf('Node').length).toBe(data.records.length);
    expect(lookup.recordsOf('nope')).toEqual([]);
    expect(lookup.inheritance(dim)).toBe(lookup.inheritance(dim));
  });

  it('indexes hierarchy links: children as stored, parents once each, in record order', () => {
    const links = makeLookup(data).links('Node', HIERARCHY);
    expect(links.childItems('A')).toEqual(items('B', 'C'));
    expect(links.parents('D')).toEqual(['B', 'C']);
    expect(links.parents('H')).toEqual(['G', 'I']);
    expect(links.parents('A')).toEqual([]);
    expect(links.childItems('F')).toEqual([]);
    expect(makeLookup(data).links('Node', HIERARCHY)).toBe(links); // built once
  });

  it('names records by their template; a missing record by its id; long lists are shortened', () => {
    const lookup = makeLookup(data);
    expect(recordName('E', lookup)).toBe('E EUR');
    expect(recordName('gone', lookup)).toBe('gone');
    expect(recordNames(['A', 'C'], lookup)).toBe('A EUR, C GBP');
    expect(recordNames(['A', 'B', 'C', 'D'], lookup, 2)).toBe('A EUR, B EUR +2 more');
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

describe('inheritance in hierarchies that allow loops', () => {
  // Z (CHF) → X ⇄ Y → W : W must inherit CHF whatever record is resolved first
  const loopDim = dimension('Node', [text('Code', { isKey: true }), text('Currency', { inherit: HIERARCHY }), children('Node', { allowCycles: true })]);
  const n = (code: string, currency: string | null, kids: string[] = []) => record('Node', code, { Code: code, Currency: currency, Children: items(...kids) });
  const loopData = () => dataset([loopDim], [n('X', null, ['Y']), n('Y', null, ['X', 'W']), n('Z', 'CHF', ['X']), n('W', null)]);
  const chf = { kind: 'inherited', value: 'CHF', sources: ['Z'] };

  it.each([
    ['X', 'Y', 'W'],
    ['Y', 'X', 'W'],
    ['W', 'X', 'Y'],
  ])('resolving %s, %s, %s in that order gives the same answers', (...order) => {
    const i = inheritanceOf(loopData(), loopDim);
    for (const id of order) expect(i.resolve(attr(loopDim, 'Currency'), null, id), id).toEqual(chf);
  });
});

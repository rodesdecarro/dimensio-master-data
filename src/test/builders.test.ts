import { describe, expect, it } from 'vitest';
import { buildHierarchy, hierarchyOptions } from '../domain/hierarchy';
import { validateDimension } from '../domain/integrity';
import { renderRecord } from '../domain/template';
import { makeLookup } from '../domain/dataIndex';
import { validateRecord } from '../domain/validation';
import { attr, children, dataset, decimal, dimension, int, items, list, record, ref, text } from './builders';

// a small scenario the way a bug-fix test would start
const currency = dimension('Currency', [text('Code', { isKey: true }), text('Name')], { displayTemplate: '{Code}' });
const account = dimension('Account', [
  text('Code', { isKey: true }),
  ref('Currency', 'Currency'),
  list('Splits', [int('Order', { required: true }), decimal('Share')], { sortBy: 'Order', displayTemplate: '{Share}' }),
  children('Account'),
]);
const data = dataset(
  [currency, account],
  [
    record(currency, 'EUR', { Code: 'EUR', Name: 'Euro' }),
    record(account, 'TOTAL', { Code: 'TOTAL', Currency: 'EUR', Children: items('A', 'B') }),
    record(account, 'A', {
      Code: 'A',
      Splits: [
        { Order: 2, Share: 0.4 },
        { Order: 1, Share: 0.6 },
      ],
    }),
    record(account, 'B', { Code: 'B' }),
  ],
);

describe('test builders', () => {
  it('build valid configuration and records', () => {
    for (const d of data.dimensions) expect(validateDimension(d, data).errors).toEqual([]);
    for (const r of data.records)
      expect(
        validateRecord(
          data.dimensions.find((d) => d.id === r.dimensionId)!,
          r.values,
          data,
          r.id,
        ),
      ).toEqual({});
  });

  it('number attributes by position and use keys as ids', () => {
    expect(account.attributes.map((a) => [a.id, a.order])).toEqual([
      ['Code', 1],
      ['Currency', 2],
      ['Splits', 3],
      ['Children', 4],
    ]);
    expect(attr(account, 'Splits').list?.fields.map((f) => f.order)).toEqual([1, 2]);
    expect(() => attr(account, 'Nope')).toThrow(/No attribute "Nope"/);
  });

  it('children() forms a hierarchy that the domain recognises', () => {
    const [h] = hierarchyOptions(account);
    expect([h.list.key, h.field.key]).toEqual(['Children', 'Child']);
    const tree = buildHierarchy(data, 'Account', h);
    expect(tree.map((n) => [n.record.id, n.children.map((c) => c.record.id)])).toEqual([['TOTAL', ['A', 'B']]]);
  });

  it('records render through the normal display code', () => {
    const lookup = makeLookup(data);
    expect(renderRecord(currency, lookup.record('EUR')!, lookup)).toBe('EUR');
  });
});

import { describe, expect, it } from 'vitest';
import { dataset, date, decimal, dimension, record, ref, text } from '../test/builders';
import { validateDimension } from './integrity';
import { suggestTemplate } from './template';
import { validateRecord, validateRecords } from './validation';

describe('dates', () => {
  const dim = dimension('Event', [date('When')]);
  const data = dataset([dim], []);
  const check = (When: string) => validateRecord(dim, { When }, data).When;

  it('accepts real dates, including 29 February in a leap year', () => {
    expect(check('2024-02-29')).toBeUndefined();
    expect(check('2026-12-31')).toBeUndefined();
  });

  it("rejects dates that don't exist instead of rolling them into the next month", () => {
    for (const d of ['2024-02-31', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-10']) expect(check(d), d).toBe('Must be a valid date');
  });

  it('rejects impossible min / max dates in the configuration', () => {
    const bad = dimension('Event', [date('When', { constraints: { minDate: '2026-02-30' } })]);
    expect(validateDimension(bad, dataset([bad], [record(bad, 'e1', {})])).errors).toEqual([expect.stringContaining('min date is not a valid date')]);
  });
});

describe('keys made of several attributes (e.g. Currency Rate: Currency + FX Type)', () => {
  const currency = dimension('Currency', [text('Code', { isKey: true })]);
  const fxType = dimension('FX_Type', [text('Code', { isKey: true })]);
  const rate = dimension('Rate', [ref('Currency', 'Currency', { isKey: true }), ref('FX_Type', 'FX_Type', { isKey: true }), decimal('Plan_Rate')]);
  const data = dataset(
    [currency, fxType, rate],
    [
      record(currency, 'EUR', { Code: 'EUR' }),
      record(currency, 'USD', { Code: 'USD' }),
      record(fxType, 'AVG', { Code: 'AVG' }),
      record(fxType, 'END', { Code: 'END' }),
      record(rate, 'r1', { Currency: 'EUR', FX_Type: 'AVG', Plan_Rate: 1.1 }),
    ],
  );
  const check = (values: Record<string, string>, id?: string) => validateRecord(rate, values, data, id);

  it('each part may repeat; only the combination must be unique', () => {
    expect(check({ Currency: 'EUR', FX_Type: 'END' })).toEqual({}); // same currency, other FX type
    expect(check({ Currency: 'USD', FX_Type: 'AVG' })).toEqual({}); // same FX type, other currency
    const dup = check({ Currency: 'EUR', FX_Type: 'AVG' });
    expect(dup.Currency).toBe('Key must be unique: Currency + FX_Type = EUR + AVG already exists');
    expect(dup.FX_Type).toBe(dup.Currency);
  });

  it('a record can be saved again with its own key', () => {
    expect(check({ Currency: 'EUR', FX_Type: 'AVG' }, 'r1')).toEqual({});
  });

  it('every part of the key is required', () => {
    expect(check({ Currency: 'EUR' }).FX_Type).toBe('Required');
  });

  it('the suggested display template shows every part of the key', () => {
    expect(suggestTemplate(rate)).toBe('{Currency} {FX_Type}');
  });

  it('a single key attribute is unique on its own, as before', () => {
    expect(validateRecord(currency, { Code: 'EUR' }, data).Code).toBe('Must be unique: "EUR" already exists');
  });

  it('changing the configuration to a combined key is checked against the existing records', () => {
    const byCurrencyOnly = { ...rate, attributes: rate.attributes.map((a) => (a.key === 'FX_Type' ? { ...a, isKey: false } : a)) };
    const twoEuroRates = dataset(data.dimensions, [...data.records, record(rate, 'r2', { Currency: 'EUR', FX_Type: 'END', Plan_Rate: 1.2 })]);
    expect(validateDimension(rate, twoEuroRates).errors).toEqual([]);
    expect(validateDimension(byCurrencyOnly, twoEuroRates).errors).toEqual([expect.stringContaining('Must be unique')]);
  });
});

describe('validating all records at once (configuration changes)', () => {
  // Code is unique, Currency + Type form the key; some records clash, some are empty
  const dim = dimension('Rate', [text('Code', { unique: true }), text('Currency', { isKey: true }), text('Type', { isKey: true }), decimal('Value')]);
  const data = dataset(
    [dim],
    [
      record(dim, 'r1', { Code: 'A', Currency: 'EUR', Type: 'AVG' }),
      record(dim, 'r2', { Code: 'A', Currency: 'EUR', Type: 'END' }), // Code repeats r1's
      record(dim, 'r3', { Code: 'B', Currency: 'EUR', Type: 'AVG' }), // key repeats r1's
      record(dim, 'r4', { Code: 'C', Currency: 'USD', Type: 'AVG' }),
      record(dim, 'r5', { Code: null, Currency: 'USD' }), // Type missing
    ],
  );

  it('gives each record the same errors as validating it on its own', () => {
    const all = validateRecords(dim, data);
    for (const r of data.records) expect(all.get(r.id) ?? {}, r.id).toEqual(validateRecord(dim, r.values, data, r.id));
    expect([...all.keys()].sort()).toEqual(['r1', 'r2', 'r3', 'r5']);
  });
});

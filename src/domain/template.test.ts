import { describe, expect, it } from 'vitest';
import { makeLookup } from './dataIndex';
import { plainText, renderRecordRich } from './template';
import { COLORS } from './templateLang';
import { dataset, dimension, int, record, ref, text } from '../test/builders';

// Entity › Category (key: a number) and Currency (key: a code); Rate has a key of two references
const category = dimension('Category', [int('ID', { isKey: true }), text('Alias')], { displayTemplate: '{Alias} ({ID})' });
const currency = dimension('Currency', [text('Code', { isKey: true }), text('Name')], { displayTemplate: '{Name}' });
const fxType = dimension('FX_Type', [text('Code', { isKey: true })]);
const rate = dimension('Rate', [ref('Currency', 'Currency', { isKey: true }), ref('FX_Type', 'FX_Type', { isKey: true })]);
const entity = dimension('Entity', [text('Name'), ref('Category', 'Category'), ref('Currency', 'Currency'), ref('Rate', 'Rate')]);
const data = dataset(
  [category, currency, fxType, rate, entity],
  [
    record(category, 'cat4', { ID: 4, Alias: 'OCG' }),
    record(currency, 'eur', { Code: 'EUR', Name: 'Euro' }),
    record(fxType, 'avg', { Code: 'AVG' }),
    record(rate, 'eur_avg', { Currency: 'eur', FX_Type: 'avg' }),
    record(entity, 'e1', { Name: 'Plant', Category: 'cat4', Currency: 'eur', Rate: 'eur_avg' }),
  ],
);
const lookup = makeLookup(data);
const show = (template: string) => renderRecordRich({ ...entity, displayTemplate: template }, lookup.record('e1')!, lookup);

describe('display templates: a reference compares by the key of the record it points to', () => {
  it('a numeric key compares as a number; the reference still shows its display text', () => {
    const rich = show('{Name} [color={IF(Category = 4, "teal", "gray")}]({Category})[/color]');
    expect(plainText(rich)).toBe('Plant (OCG (4))');
    expect(rich.find((s) => s.text.includes('OCG'))?.color).toBe(COLORS.teal);
  });

  it('the display text is no longer what a comparison sees', () => {
    expect(plainText(show('{IF(Category = "OCG (4)", "yes", "no")}'))).toBe('no');
  });

  it('a text key compares as text, ignoring case like other comparisons', () => {
    expect(plainText(show('{IF(Currency = "eur", "euro zone", "other")}'))).toBe('euro zone');
    expect(plainText(show('{Currency}'))).toBe('Euro');
  });

  it('a key of several attributes compares as its parts joined by " + " (references by their own keys)', () => {
    expect(plainText(show('{IF(Rate = "EUR + AVG", "yes", "no")}'))).toBe('yes');
  });

  it('an empty reference is blank', () => {
    const rich = renderRecordRich(entity, record(entity, 'e2', { Name: 'X' }), lookup);
    expect(plainText(rich)).toBe('X');
    expect(plainText(renderRecordRich({ ...entity, displayTemplate: '{IF(ISBLANK(Category), "none", "set")}' }, record(entity, 'e2', {}), lookup))).toBe(
      'none',
    );
  });
});

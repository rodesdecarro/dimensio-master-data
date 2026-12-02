import { describe, expect, it } from 'vitest';
import { makeLookup } from './dataIndex';
import { prepareDimensionSave, validateDimension } from './integrity';
import { fieldPathChecker, plainText, renderRecordRich } from './template';
import { analyzeTemplate, COLORS } from './templateLang';
import type { Dimension } from './types';
import { children, dataset, dimension, HIERARCHY, int, items, record, ref, text } from '../test/builders';

// Entity › Category (ID, Alias) and Currency (Code, Name); Rate points to a Currency; Entity inherits Currency down Children
const category = dimension('Category', [int('ID', { isKey: true }), text('Alias')], { displayTemplate: '{Alias} ({ID})' });
const currency = dimension('Currency', [text('Code', { isKey: true }), text('Name')], { displayTemplate: '{Name}' });
const rate = dimension('Rate', [text('Code', { isKey: true }), ref('Currency', 'Currency')], { displayTemplate: '{Code}' });
const entity = dimension('Entity', [
  text('Name'),
  ref('Category', 'Category'),
  ref('Currency', 'Currency', { inherit: HIERARCHY }),
  ref('Rate', 'Rate'),
  children('Entity'),
]);
const data = dataset(
  [category, currency, rate, entity],
  [
    record(category, 'cat4', { ID: 4, Alias: 'OCG' }),
    record(currency, 'eur', { Code: 'EUR', Name: 'Euro' }),
    record(rate, 'eur_avg', { Code: 'AVG', Currency: 'eur' }),
    record(entity, 'parent', { Name: 'Holding', Currency: 'eur', Children: items('e1') }),
    record(entity, 'e1', { Name: 'Plant', Category: 'cat4', Rate: 'eur_avg' }), // Currency inherited from Holding
    record(entity, 'e2', { Name: 'Empty' }),
  ],
);
const lookup = makeLookup(data);
const show = (template: string, id = 'e1') => renderRecordRich({ ...entity, displayTemplate: template }, lookup.record(id)!, lookup);
const showText = (template: string, id?: string) => plainText(show(template, id));

describe('display templates: paths through references', () => {
  it('a reference alone is the display text of the record it points to', () => {
    expect(showText('{Name} – {Category}')).toBe('Plant – OCG (4)');
    expect(showText('{IF(Category = "OCG (4)", "yes", "no")}')).toBe('yes'); // compares as text, too
  });

  it('a path reads an attribute of the referenced record, through several references', () => {
    expect(showText('{Category.Alias} / {Category.ID}')).toBe('OCG / 4');
    expect(showText('{Rate.Currency.Code}')).toBe('EUR');
    expect(showText('{Rate.Currency}')).toBe('Euro'); // a reference at the end shows its display text
  });

  it('a path uses effective values: a currency inherited from the parent counts', () => {
    expect(showText('{Currency.Code}')).toBe('EUR');
  });

  it('an empty reference along the way gives a blank, not an error', () => {
    expect(showText('[{Category.Alias}][{Rate.Currency.Code}]', 'e2')).toBe('[][]');
    expect(showText('{IF(ISBLANK(Category.ID), "none", "set")}', 'e2')).toBe('none');
  });

  it('SWITCH picks a colour by a numeric key, with a default', () => {
    const rich = show('{Name} [color={SWITCH(Category.ID, 1, "blue", 4, "teal", "gray")}]({Category.ID})[/color]');
    expect(rich.find((s) => s.text === '(4)')?.color).toBe(COLORS.teal);
    expect(showText('{SWITCH(Category.ID, 1, "one", "other")}')).toBe('other');
    expect(showText('{SWITCH(Category.ID, 1, "one")}')).toBe(''); // no match, no default: blank
    expect(showText('{SWITCH(Currency.Code, "eur", "euro zone", "other")}')).toBe('euro zone'); // text ignores case
  });
});

describe('checking paths in Configuration', () => {
  const check = (template: string) => analyzeTemplate(template, fieldPathChecker(entity.attributes, lookup.dimension)).errors;

  it('accepts valid paths and explains invalid ones', () => {
    expect(check('{Category.ID} {Rate.Currency.Name} {Children}')).toEqual([]);
    expect(check('{Category.Code}')).toEqual(['{Category.Code}: Category has no attribute Code']);
    expect(check('{Name.Length}')).toEqual(['{Name.Length}: Name is not a Reference, so ".Length" can\'t follow it']);
    expect(check('{Nope.ID}')).toEqual(['{Nope.ID}: unknown field Nope']);
  });
});

describe('renaming or removing an attribute that other templates reach through a path', () => {
  const withTemplate = (t: string): Dimension => ({ ...entity, displayTemplate: t });
  const configured = dataset([category, currency, rate, withTemplate('{Name} {Category.ID} {Rate.Currency.Code}')], data.records);
  const renamed = (dim: Dimension, from: string, to: string): Dimension => ({
    ...dim,
    attributes: dim.attributes.map((a) => (a.key === from ? { ...a, key: to } : a)),
  });

  it("renaming a key rewrites other dimensions' paths, wherever the step is", () => {
    const [cat, ...others] = prepareDimensionSave(renamed(category, 'ID', 'Category_ID'), configured);
    expect(cat.displayTemplate).toBe('{Alias} ({Category_ID})');
    expect(others.map((d) => [d.key, d.displayTemplate])).toEqual([['Entity', '{Name} {Category.Category_ID} {Rate.Currency.Code}']]);
    expect(validateDimension(cat, configured, others).errors).toEqual([]);

    const [, ...viaTwo] = prepareDimensionSave(renamed(currency, 'Code', 'ISO'), configured);
    expect(viaTwo.find((d) => d.key === 'Entity')?.displayTemplate).toBe('{Name} {Category.ID} {Rate.Currency.ISO}');
  });

  it('renaming the reference itself rewrites the first step of its paths', () => {
    const [dim] = prepareDimensionSave(renamed(withTemplate('{Name} {Category.ID}'), 'Category', 'Cat'), configured);
    expect(dim.displayTemplate).toBe('{Name} {Cat.ID}');
  });

  it("removing an attribute another dimension's template uses is blocked", () => {
    const noId: Dimension = { ...category, displayTemplate: '{Alias}', attributes: category.attributes.filter((a) => a.key !== 'ID') };
    expect(validateDimension(noId, configured).errors).toEqual([
      expect.stringContaining('Entity › Display template: {Category.ID}: Category has no attribute ID (this change breaks it'),
    ]);
  });
});

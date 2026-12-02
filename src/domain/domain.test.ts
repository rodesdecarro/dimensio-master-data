import { describe, expect, it } from 'vitest';
import { testData as seedData } from '../data/testFixture';
import { findRecordUsages, prepareDimensionSave, validateDimension } from './integrity';
import { compareRecords, formatValue, renderListItem, renderRecord } from './template';
import { makeLookup } from './dataIndex';
import { EMPTY, matchesFilter } from './filter';
import { ancestorsOf, buildHierarchy, findCycles, flattenTree, hierarchyOptions, type TreeNode } from './hierarchy';
import { inGrid, listFields, normalizeValues, type AppData, type Attribute, type Dimension, type ListItem } from './types';
import { validateRecord } from './validation';
import { describeDimensionChange } from './audit';

const data: AppData = structuredClone(seedData);
const entity = data.dimensions.find((d) => d.id === 'dim_entity')!;
const category = data.dimensions.find((d) => d.id === 'dim_entity_category')!;
const account = data.dimensions.find((d) => d.id === 'dim_account')!;
const children = entity.attributes.find((a) => a.key === 'Children')!;
const valuesOf = (id: string) => data.records.find((r) => r.id === id)!.values;
const withChildren = (id: string, items: ListItem[]) => ({ ...valuesOf(id), att_e_children: items });
const child = (entityId: string | null, order: number | null): ListItem => ({ att_e_ch_entity: entityId, att_e_ch_order: order });

describe('validateRecord', () => {
  it('accepts a valid record', () => {
    expect(validateRecord(entity, { att_e_id: 2000, att_e_alias: 'New Co', att_e_cat: 'rec_ec_1' }, data)).toEqual({});
  });
  it('flags missing required, duplicate key and broken reference', () => {
    const errs = validateRecord(entity, { att_e_id: 1000, att_e_alias: null, att_e_cat: 'nope' }, data);
    expect(errs.att_e_id).toMatch(/unique/);
    expect(errs.att_e_alias).toBe('Required');
    expect(errs.att_e_cat).toMatch(/does not exist/);
  });
  it('ignores itself for uniqueness when editing', () => {
    const own = data.records.find((r) => r.id === 'rec_e_1')!;
    expect(validateRecord(entity, own.values, data, own.id)).toEqual({});
  });
  it('enforces constraints', () => {
    expect(validateRecord(entity, { att_e_id: 0, att_e_alias: 'x', att_e_short: 'x'.repeat(21) }, data)).toMatchObject({
      att_e_id: expect.stringMatching(/≥ 1/),
      att_e_short: expect.stringMatching(/At most 20/),
    });
  });
});

describe('templates (one per dimension, one per list)', () => {
  const lookup = makeLookup(data);
  it('renders a record with its dimension template', () => {
    const rec = data.records.find((r) => r.id === 'rec_ec_2')!;
    expect(renderRecord(category, rec, lookup)).toBe('Operating company (2)');
  });
  it('references use the target dimension template', () => {
    const cat = entity.attributes.find((a) => a.key === 'Category')!;
    expect(formatValue(cat, 'rec_ec_3', lookup)).toBe('Branch (3)');
  });
  it('list items use the list template, whose references use their target template', () => {
    const accChildren = account.attributes.find((a) => a.key === 'Children')!;
    const items = valuesOf('rec_a_3').att_a_children as ListItem[];
    expect(items.map((i) => renderListItem(accChildren, i, lookup))).toEqual([
      '(+) Revenue (4000)',
      '(-) Cost of goods sold (5000)',
      '(x0.7) Income from associates (7100)',
    ]);
    expect(renderListItem(children, child('rec_e_5', 1), lookup)).toBe('Pet Nutrition Italy (1101)');
  });
  it('falls back to a suggested template when none is set', () => {
    const rec = data.records.find((r) => r.id === 'rec_ec_2')!;
    expect(renderRecord({ ...category, displayTemplate: '' }, rec, lookup)).toBe('Operating company (2)');
  });
  it('orders records by the dimension "Order by" attribute', () => {
    const recs = data.records.filter((r) => r.dimensionId === 'dim_entity_category');
    expect(
      [...recs]
        .reverse()
        .sort(compareRecords(category, lookup))
        .map((r) => r.id),
    ).toEqual(['rec_ec_1', 'rec_ec_2', 'rec_ec_3']);
    const byAlias = { ...category, sortBy: 'att_ec_alias' };
    expect([...recs].sort(compareRecords(byAlias, lookup)).map((r) => r.id)).toEqual(['rec_ec_3', 'rec_ec_1', 'rec_ec_2']); // Branch, Holding, Operating
  });
  it('rejects unknown placeholders in dimension and list templates', () => {
    expect(validateDimension({ ...entity, displayTemplate: '{Nope}' }, data).errors.join()).toMatch(/\{Nope\}/);
    const badList: Dimension = {
      ...entity,
      attributes: entity.attributes.map((a) => (a.id === children.id ? { ...a, list: { ...a.list!, displayTemplate: '{Alias}' } } : a)),
    };
    expect(validateDimension(badList, data).errors.join()).toMatch(/Children" display template: \{Alias\}: unknown field Alias/);
  });
});

describe('integrity', () => {
  it('finds records referencing a record', () => {
    expect(findRecordUsages('rec_ec_1', data).map((u) => u.record.id)).toEqual(['rec_e_1']);
  });
  it('blocks making an attribute required when data is missing', () => {
    const draft: Dimension = { ...entity, attributes: entity.attributes.map((a) => (a.key === 'Short_Alias' ? { ...a, required: true } : a)) };
    expect(validateDimension(draft, data).errors.join()).toMatch(/1 existing record/);
  });
  it('blocks removing an attribute used in the display template', () => {
    const draft: Dimension = { ...category, attributes: category.attributes.filter((a) => a.key !== 'Alias') };
    expect(validateDimension(draft, data).errors.join()).toMatch(/Display template: \{Alias\}: unknown field Alias/);
  });
  it('accepts the seed as-is', () => {
    expect(validateDimension(entity, data)).toEqual({ errors: [], warnings: [] });
  });
});

describe('lists (item fields; references inside them form hierarchies)', () => {
  it('accepts the seed (including the Workflow Status loops, which are allowed)', () => {
    for (const r of data.records)
      expect(
        validateRecord(
          data.dimensions.find((d) => d.id === r.dimensionId)!,
          r.values,
          data,
          r.id,
        ),
      ).toEqual({});
    for (const d of data.dimensions) expect(validateDimension(d, data).errors).toEqual([]);
  });
  it('displays items in order, leaving out the sort field', () => {
    const shuffled = [child('rec_e_7', 3), child('rec_e_5', 1), child('rec_e_6', 2)];
    expect(formatValue(children, shuffled, makeLookup(data))).toBe('Pet Nutrition Italy (1101), Snacking Italy (1102), Food Italy (1103)');
    expect((normalizeValues(entity, { att_e_children: shuffled }).att_e_children as ListItem[]).map((i) => i.att_e_ch_entity)).toEqual([
      'rec_e_5',
      'rec_e_6',
      'rec_e_7',
    ]);
    const accChildren = account.attributes.find((a) => a.key === 'Children')!;
    expect(formatValue(accChildren, valuesOf('rec_a_3').att_a_children, makeLookup(data))).toBe(
      '(+) Revenue (4000), (-) Cost of goods sold (5000), (x0.7) Income from associates (7100)',
    );
  });
  it('validates item fields: required, unique in list, broken reference, self-containment', () => {
    expect(validateRecord(entity, withChildren('rec_e_4', [child('rec_e_5', 1), child('rec_e_5', 2)]), data, 'rec_e_4').att_e_children).toMatch(
      /Row 1: Entity: Must be unique in the list \(Pet Nutrition Italy \(1101\) is used twice\)/,
    );
    expect(validateRecord(entity, withChildren('rec_e_4', [child('rec_e_5', 1), child('rec_e_6', 1)]), data, 'rec_e_4').att_e_children).toMatch(
      /Order: Must be unique/,
    );
    expect(validateRecord(entity, withChildren('rec_e_4', [child(null, 1)]), data, 'rec_e_4').att_e_children).toBe('Row 1: Entity: Required');
    expect(validateRecord(entity, withChildren('rec_e_4', [child('nope', 1)]), data, 'rec_e_4').att_e_children).toMatch(/does not exist/);
    expect(validateRecord(entity, withChildren('rec_e_4', [child('rec_e_4', 1)]), data, 'rec_e_4').att_e_children).toMatch(/can't contain itself/);
  });
  it('blocks circular hierarchies', () => {
    // Multisales Italy already contains Pet Nutrition Italy; Pet Nutrition Italy can't contain Multisales Italy.
    const cycle = withChildren('rec_e_5', [child('rec_e_4', 1)]);
    expect(validateRecord(entity, cycle, data, 'rec_e_5').att_e_children).toBe(
      'Circular hierarchy: Pet Nutrition Italy (1101) → Multisales Italy (1100) → Pet Nutrition Italy (1101)',
    );
  });
  it('treats references inside lists as usages (blocks deletion)', () => {
    expect(findRecordUsages('rec_e_6', data).map((u) => u.record.id)).toEqual(['rec_e_4']);
  });
  it('warns when removing an item field that has values, and checks "order by"', () => {
    const accChildren = account.attributes.find((a) => a.key === 'Children')!;
    const withFields = (fields: Attribute[]): Dimension => ({
      ...account,
      attributes: account.attributes.map((a) => (a.id === accChildren.id ? { ...a, list: { ...a.list!, fields } } : a)),
    });
    const noMult = withFields(listFields(accChildren).filter((f) => f.key !== 'Multiplier'));
    expect(validateDimension(noMult, data).warnings.join()).toMatch(/Children › Multiplier" will delete 8 value/);
    const noOrder = withFields(listFields(accChildren).filter((f) => f.key !== 'Order'));
    expect(validateDimension(noOrder, data).errors.join()).toMatch(/Order items by/);
    expect(validateDimension(withFields([]), data).errors.join()).toMatch(/needs at least one item field/);
  });
  it('rejects a list inside a list', () => {
    const nested = { ...listFields(children)[1], id: 'x', key: 'Sub', dataType: 'list' as const, list: { fields: [] } };
    const draft: Dimension = {
      ...entity,
      attributes: entity.attributes.map((a) => (a.id === children.id ? { ...a, list: { ...a.list!, fields: [...a.list!.fields, nested] } } : a)),
    };
    expect(validateDimension(draft, data).errors.join()).toMatch(/can't itself be a list/);
  });
});

describe('lists of plain values (e.g. emails)', () => {
  const emails = entity.attributes.find((a) => a.key === 'Emails')!;
  const withEmails = (...list: (string | null)[]) => ({ ...valuesOf('rec_e_4'), att_e_emails: list.map((e) => ({ att_e_em_email: e })) });

  it('displays the seed emails', () => {
    expect(formatValue(emails, valuesOf('rec_e_4').att_e_emails, makeLookup(data))).toBe('finance@multisales.it, controlling@multisales.it');
  });
  it('validates each value: pattern, required and unique in list', () => {
    expect(validateRecord(entity, withEmails('not-an-email'), data, 'rec_e_4').att_e_emails).toMatch(/Row 1: Email: Must match pattern/);
    expect(validateRecord(entity, withEmails('a@x.com', null), data, 'rec_e_4').att_e_emails).toMatch(/Row 2: Email: Required/);
    expect(validateRecord(entity, withEmails('a@x.com', 'a@x.com'), data, 'rec_e_4').att_e_emails).toMatch(/Row 1: Email: Must be unique in the list/);
  });
});

describe('renaming keys', () => {
  const renameKey = (dim: Dimension, from: string, to: string): Dimension => ({
    ...dim,
    attributes: dim.attributes.map((a) => (a.key === from ? { ...a, key: to } : a)),
  });

  it("rewrites the dimension's own display template", () => {
    const [prepared] = prepareDimensionSave(renameKey(category, 'Alias', 'Name'), data);
    expect(prepared.displayTemplate).toBe('{Name} ({ID})');
    expect(validateDimension(prepared, data).errors).toEqual([]);
    expect(validateDimension(prepared, data).warnings.join()).toMatch(/Key "Alias" is renamed to "Name"/);
  });
  it("rewrites a list's display template when an item field is renamed", () => {
    const draft: Dimension = {
      ...entity,
      attributes: entity.attributes.map((a) =>
        a.id === children.id ? { ...a, list: { ...a.list!, fields: a.list!.fields.map((f) => (f.key === 'Child_Entity' ? { ...f, key: 'Child' } : f)) } } : a,
      ),
    };
    const [prepared] = prepareDimensionSave(draft, data);
    expect(prepared.attributes.find((a) => a.id === children.id)!.list!.displayTemplate).toBe('{Child}');
    expect(validateDimension(prepared, data).errors).toEqual([]);
  });
  it('handles swapped keys in one pass', () => {
    const swapped: Dimension = { ...category, attributes: category.attributes.map((a) => ({ ...a, key: a.key === 'ID' ? 'Alias' : 'ID' })) };
    expect(prepareDimensionSave(swapped, data)[0].displayTemplate).toBe('{ID} ({Alias})');
  });
  it('allows renaming a dimension key, with a warning', () => {
    const res = validateDimension({ ...category, key: 'EntityCat' }, data);
    expect(res.errors).toEqual([]);
    expect(res.warnings.join()).toMatch(/Dimension key changes/);
  });
});

describe('grid filters', () => {
  const attr = (key: string) => entity.attributes.find((a) => a.key === key)!;
  const lookup = makeLookup(data);
  const visible = (key: string, f: Parameters<typeof matchesFilter>[3]) =>
    data.records
      .filter((r) => r.dimensionId === 'dim_entity')
      .filter((r) => matchesFilter(attr(key), r.values[attr(key).id], formatValue(attr(key), r.values[attr(key).id], lookup), f))
      .map((r) => r.values.att_e_alias);

  it('text: contains, case-insensitive, also on lists (by displayed names / emails)', () => {
    expect(visible('Alias', { kind: 'text', q: 'italy' })).toEqual([
      'Multisales Italy',
      'Pet Nutrition Italy',
      'Snacking Italy',
      'Food Italy',
      'Sweet Snacks Italy',
      'Savory Snacks Italy',
      'Snacking Italy Distribution',
    ]);
    expect(visible('Children', { kind: 'text', q: 'chips' })).toEqual(['Savory Snacks Italy']);
    expect(visible('Emails', { kind: 'text', q: 'finance@' })).toEqual(['Multisales Italy']);
  });
  it('range: inclusive bounds, either side optional', () => {
    expect(visible('ID', { kind: 'range', min: '1100', max: '1101' })).toEqual(['Multisales Italy', 'Pet Nutrition Italy']);
    expect(visible('ID', { kind: 'range', max: '1000' })).toEqual(['Group Holding S.A.']);
  });
  it('reference: a specific record or empty', () => {
    expect(visible('Category', { kind: 'ref', value: 'rec_ec_3' })).toEqual(['Lisbon Branch', 'Snacking Italy Distribution']);
    expect(visible('Category', { kind: 'ref', value: EMPTY })).toEqual(['Multisales Italy']);
  });
  it('list: has items / empty, combined with contains', () => {
    expect(visible('Emails', { kind: 'list', q: '', items: 'some' })).toEqual(['Multisales Italy']);
    expect(visible('Emails', { kind: 'list', q: '', items: 'none' })).toHaveLength(12);
    expect(visible('Children', { kind: 'list', q: 'chips', items: 'some' })).toEqual(['Savory Snacks Italy']);
    expect(visible('Children', { kind: 'list', q: 'chips', items: 'none' })).toEqual([]);
  });
  it('inactive filters let everything through', () => {
    expect(visible('Alias', { kind: 'text', q: '  ' })).toHaveLength(13);
    expect(visible('Category', { kind: 'ref', value: '' })).toHaveLength(13);
  });
});

describe('hierarchy view', () => {
  const lookup = makeLookup(data);
  const h = hierarchyOptions(entity)[0];
  const outline = (nodes: TreeNode[], depth = 0): string[] =>
    nodes.flatMap((n) => [
      `${'- '.repeat(depth + 1)}${n.link ? renderListItem(children, n.link, lookup) : renderRecord(entity, n.record, lookup)}`,
      ...outline(n.children, depth + 1),
    ]);

  it('finds Children.Child_Entity as the Entity hierarchy', () => {
    expect(hierarchyOptions(entity).map((o) => `${o.list.key}.${o.field.key}`)).toEqual(['Children.Child_Entity']);
    expect(hierarchyOptions(category)).toEqual([]);
  });
  it('builds the expected tree, children in Order', () => {
    const roots = buildHierarchy(data, entity.id, h, { orderFieldId: children.list!.sortBy, compareRoots: compareRecords(entity, lookup) });
    expect(outline(roots)).toEqual([
      '- Group Holding S.A. (1000)',
      '- Iberia Operations S.L. (1001)',
      '- Lisbon Branch (1002)',
      '- Multisales Italy (1100)',
      '- - Pet Nutrition Italy (1101)',
      '- - Snacking Italy (1102)',
      '- - - Sweet Snacks Italy (1110)',
      '- - - - Biscotti Milano S.r.l. (1111)',
      '- - - - Cioccolato Torino S.r.l. (1112)',
      '- - - Savory Snacks Italy (1120)',
      '- - - - Chips Bologna S.r.l. (1121)',
      '- - - Snacking Italy Distribution (1130)',
      '- - Food Italy (1103)',
    ]);
  });
  it('can start from a chosen top node', () => {
    const roots = buildHierarchy(data, entity.id, h, { orderFieldId: children.list!.sortBy, topId: 'rec_e_6' });
    expect(outline(roots)).toEqual([
      '- Snacking Italy (1102)',
      '- - Sweet Snacks Italy (1110)',
      '- - - Biscotti Milano S.r.l. (1111)',
      '- - - Cioccolato Torino S.r.l. (1112)',
      '- - Savory Snacks Italy (1120)',
      '- - - Chips Bologna S.r.l. (1121)',
      '- - Snacking Italy Distribution (1130)',
    ]);
    expect(buildHierarchy(data, entity.id, h, { topId: 'nope' })).toEqual([]);
  });
  it('gives the path above a node (breadcrumb) and the picker order', () => {
    expect(ancestorsOf(data, entity.id, h, 'rec_e_9').map((r) => r.values.att_e_alias)).toEqual(['Multisales Italy', 'Snacking Italy', 'Sweet Snacks Italy']);
    expect(ancestorsOf(data, entity.id, h, 'rec_e_1')).toEqual([]);
    const full = buildHierarchy(data, entity.id, h, { orderFieldId: children.list!.sortBy, compareRoots: compareRecords(entity, lookup) });
    const picker = flattenTree(full).map(({ record, depth }) => `${depth}:${record.values.att_e_id}`);
    expect(picker.slice(3, 7)).toEqual(['0:1100', '1:1101', '1:1102', '2:1110']);
    expect(picker).toHaveLength(13);
  });
  it('orders children by the chosen field, or as stored', () => {
    const reordered: AppData = structuredClone(data);
    reordered.records.find((r) => r.id === 'rec_e_4')!.values.att_e_children = [child('rec_e_7', 1), child('rec_e_5', 3), child('rec_e_6', 2)];
    const kids = (orderFieldId?: string) =>
      buildHierarchy(reordered, entity.id, h, { orderFieldId })
        .find((n) => n.record.id === 'rec_e_4')!
        .children.map((c) => c.record.id);
    expect(kids('att_e_ch_order')).toEqual(['rec_e_7', 'rec_e_6', 'rec_e_5']);
    expect(kids()).toEqual(['rec_e_7', 'rec_e_5', 'rec_e_6']);
  });
  it('builds the Account tree (no loops)', () => {
    const accH = hierarchyOptions(account)[0];
    const roots = buildHierarchy(data, account.id, accH, { orderFieldId: 'att_a_ch_order', compareRoots: compareRecords(account, lookup) });
    const accChildren = account.attributes.find((a) => a.key === 'Children')!;
    const lines = (nodes: TreeNode[], depth = 0): string[] =>
      nodes.flatMap((n) => [
        `${'- '.repeat(depth + 1)}${n.link ? renderListItem(accChildren, n.link, lookup) : renderRecord(account, n.record, lookup)}`,
        ...lines(n.children, depth + 1),
      ]);
    expect(lines(roots)).toEqual([
      '- Net income (NI)',
      '- - (+) Operating result (EBIT)',
      '- - - (+) Gross profit (GP)',
      '- - - - (+) Revenue (4000)',
      '- - - - (-) Cost of goods sold (5000)',
      '- - - - (x0.7) Income from associates (7100)',
      '- - - (-) Operating expenses (6000)',
      '- - - - (+) Personnel expenses (6100)',
      '- - - - (+) Rent and facilities (6200)',
    ]);
    expect(findCycles(roots)).toEqual([]);
  });
  it('shows shared children under each parent and survives cycles', () => {
    const odd: AppData = structuredClone(data);
    const vals = (id: string) => odd.records.find((r) => r.id === id)!.values;
    vals('rec_e_1').att_e_children = [child('rec_e_5', 1)]; // Pet Nutrition Italy now also under Group Holding
    vals('rec_e_2').att_e_children = [child('rec_e_3', 1)];
    vals('rec_e_3').att_e_children = [child('rec_e_2', 1)]; // cycle Iberia <-> Lisbon (bypassing validation)
    const roots = buildHierarchy(odd, entity.id, h, { orderFieldId: 'att_e_ch_order' });
    const lines = outline(roots);
    expect(lines.filter((l) => l.includes('Pet Nutrition Italy'))).toHaveLength(2);
    expect(lines.some((l) => l.includes('Iberia'))).toBe(true);
    expect(lines.some((l) => l.includes('Lisbon'))).toBe(true);
    expect(findCycles(roots)).toHaveLength(1); // Iberia <-> Lisbon, reported once
  });
});

describe('allowing circular references (Workflow Status: a directed graph)', () => {
  const status = data.dimensions.find((d) => d.id === 'dim_status')!;
  const transitions = status.attributes.find((a) => a.key === 'Transitions')!;
  const withAllow = (allow: boolean): Dimension => ({
    ...status,
    attributes: status.attributes.map((a) =>
      a.id === transitions.id
        ? {
            ...a,
            list: {
              ...a.list!,
              fields: a.list!.fields.map((f) => (f.key === 'To_Status' ? { ...f, reference: { ...f.reference!, allowCycles: allow || undefined } } : f)),
            },
          }
        : a,
    ),
  });
  const lookup = makeLookup(data);

  it('accepts loops and self-references when the reference field allows them', () => {
    expect(validateRecord(status, valuesOf('rec_ws_5'), data, 'rec_ws_5')).toEqual({}); // Rejected -> Rework -> Draft -> ... -> Rejected
    const stay = { ...valuesOf('rec_ws_3'), att_ws_trans: [{ att_ws_tr_order: 1, att_ws_tr_action: 'Keep reviewing', att_ws_tr_to: 'rec_ws_3' }] };
    expect(validateRecord(status, stay, data, 'rec_ws_3')).toEqual({});
  });
  it('the same data is an error when loops are not allowed; switching off is blocked while loops exist', () => {
    expect(validateRecord(withAllow(false), valuesOf('rec_ws_5'), data, 'rec_ws_5').att_ws_trans).toMatch(/^Circular hierarchy: Rejected \(REJECTED\) → Draft/);
    expect(validateDimension(withAllow(false), data).errors.join()).toMatch(/"Transitions": 4 existing record\(s\) would become invalid/); // Draft, Submitted, In review, Rejected
  });
  it('the viewer walks the graph from Draft and stops at repeated statuses', () => {
    const h = hierarchyOptions(status)[0];
    expect(h.field.reference!.allowCycles).toBe(true);
    const roots = buildHierarchy(data, status.id, h, { orderFieldId: transitions.list!.sortBy, compareRoots: compareRecords(status, lookup) });
    const lines = (nodes: TreeNode[], depth = 0): string[] =>
      nodes.flatMap((n) => [
        `${'- '.repeat(depth + 1)}${n.link ? renderListItem(transitions, n.link, lookup) : renderRecord(status, n.record, lookup)}${n.cycle ? ' ↻' : ''}`,
        ...lines(n.children, depth + 1),
      ]);
    expect(lines(roots)).toEqual([
      '- Draft (DRAFT)',
      '- - Submit → Submitted (SUBMITTED)',
      '- - - Start review → In review (IN_REVIEW)',
      '- - - - Approve → Approved (APPROVED)',
      '- - - - - Pay → Paid (PAID)',
      '- - - - Reject → Rejected (REJECTED)',
      '- - - - - Rework → Draft (DRAFT) ↻',
      '- - - - Request changes → Draft (DRAFT) ↻',
      '- - - Withdraw → Draft (DRAFT) ↻',
      '- - Cancel → Cancelled (CANCELLED)',
    ]);
    expect(findCycles(roots)).toHaveLength(3);
  });
});

describe('plain self-references (e.g. a Parent field)', () => {
  const parent = {
    ...entity.attributes[0],
    id: 'att_parent',
    key: 'Parent',
    label: 'Parent',
    dataType: 'reference' as const,
    isKey: false,
    unique: false,
    required: false,
    order: 9,
    constraints: {},
    reference: { targetDimensionId: 'dim_entity' },
  };
  const withParent = (allowCycles?: boolean): Dimension => ({
    ...entity,
    attributes: [...entity.attributes, { ...parent, reference: { ...parent.reference, allowCycles } }],
  });
  const dataWith = (dim: Dimension, parents: Record<string, string>): AppData => ({
    dimensions: data.dimensions.map((d) => (d.id === dim.id ? dim : d)),
    records: data.records.map((r) => (parents[r.id] ? { ...r, values: { ...r.values, att_parent: parents[r.id] } } : r)),
  });

  it('blocks a record pointing to itself, or a loop through other records', () => {
    const dim = withParent();
    expect(validateRecord(dim, { ...valuesOf('rec_e_2'), att_parent: 'rec_e_2' }, data, 'rec_e_2').att_parent).toBe("A record can't refer to itself");
    const d2 = dataWith(dim, { rec_e_3: 'rec_e_2' }); // Lisbon's parent is Iberia
    expect(validateRecord(dim, { ...valuesOf('rec_e_2'), att_parent: 'rec_e_3' }, d2, 'rec_e_2').att_parent).toBe(
      'Circular reference: Iberia Operations S.L. (1001) → Lisbon Branch (1002) → Iberia Operations S.L. (1001)',
    );
    expect(validateRecord(dim, { ...valuesOf('rec_e_2'), att_parent: 'rec_e_1' }, d2, 'rec_e_2')).toEqual({});
  });
  it('accepts them when allowed', () => {
    const dim = withParent(true);
    expect(validateRecord(dim, { ...valuesOf('rec_e_2'), att_parent: 'rec_e_2' }, data, 'rec_e_2')).toEqual({});
  });
});

describe('grid columns ("In grid")', () => {
  const attr = (key: string) => entity.attributes.find((a) => a.key === key)!;
  it('defaults to every attribute except lists', () => {
    expect(entity.attributes.filter(inGrid).map((a) => a.key)).toEqual(['ID', 'Alias', 'Short_Alias', 'Category']);
  });
  it('an explicit setting wins, both ways', () => {
    expect(inGrid({ ...attr('Children'), showInGrid: true })).toBe(true);
    expect(inGrid({ ...attr('Alias'), showInGrid: false })).toBe(false);
  });
  it('the log notes form width changes', () => {
    const half = { ...entity, attributes: entity.attributes.map((a) => (a.key === 'Category' ? { ...a, width: '1/2' as const } : a)) };
    expect(describeDimensionChange(entity, half)).toEqual(['Changed Category: form width']);
  });
  it('the log notes "new line" changes', () => {
    const own = { ...entity, attributes: entity.attributes.map((a) => (a.key === 'Category' ? { ...a, newLine: true } : a)) };
    expect(describeDimensionChange(entity, own)).toEqual(['Changed Category: new line in form']);
  });
  it('the log notes only effective changes', () => {
    const show = { ...entity, attributes: entity.attributes.map((a) => (a.key === 'Emails' ? { ...a, showInGrid: true } : a)) };
    expect(describeDimensionChange(entity, show)).toEqual(['Shown in grid: Emails']);
    const same = { ...entity, attributes: entity.attributes.map((a) => (a.key === 'Alias' ? { ...a, showInGrid: true } : a)) };
    expect(describeDimensionChange(entity, same)).toEqual([]);
  });
});

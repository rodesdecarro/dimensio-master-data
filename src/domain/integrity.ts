import { findHierarchy } from './hierarchy';
import { canInherit } from './inheritance';
import { makeLookup } from './dataIndex';
import { fieldPathChecker } from './template';
import { analyzeTemplate, renameTemplateFields } from './templateLang';
import { deepEqual, isEmpty, KEY_PATTERN, listFields, listItems, type AppData, type Attribute, type DataRecord, type Dimension, type Value } from './types';
import { isValidDate, validateRecords } from './validation';

export interface Issues {
  errors: string[]; // block saving
  warnings: string[]; // ask for confirmation
}

/**
 * Reference attributes in OTHER dimensions that point to this dimension,
 * including reference fields inside lists (their label is then "List › Field").
 */
export function findDimensionUsages(dimId: string, data: AppData): { dimension: Dimension; attribute: Attribute }[] {
  return data.dimensions
    .filter((d) => d.id !== dimId)
    .flatMap((d) =>
      d.attributes
        .flatMap((a) => [a, ...listFields(a).map((f) => ({ ...f, label: `${a.label} › ${f.label}` }))])
        .filter((a) => a.reference?.targetDimensionId === dimId)
        .map((a) => ({ dimension: d, attribute: a })),
    );
}

/** Does this attribute's value point to the record (directly, or via a reference field of a list item)? */
function pointsTo(attr: Attribute, value: Value | undefined, recordId: string): boolean {
  if (attr.dataType === 'reference') return value === recordId;
  if (attr.dataType !== 'list') return false;
  const refs = listFields(attr).filter((f) => f.dataType === 'reference');
  return listItems(value).some((item) => refs.some((f) => item[f.id] === recordId));
}

/** Records that reference the given record. */
export function findRecordUsages(recordId: string, data: AppData): { record: DataRecord; dimension: Dimension; attribute: Attribute }[] {
  const result: { record: DataRecord; dimension: Dimension; attribute: Attribute }[] = [];
  for (const dim of data.dimensions) {
    const refAttrs = dim.attributes.filter((a) => a.dataType === 'reference' || a.dataType === 'list');
    if (!refAttrs.length) continue;
    for (const rec of makeLookup(data).recordsOf(dim.id)) {
      if (rec.id === recordId) continue;
      for (const attr of refAttrs) if (pointsTo(attr, rec.values[attr.id], recordId)) result.push({ record: rec, dimension: dim, attribute: attr });
    }
  }
  return result;
}

/** Configuration errors of a single attribute (also used for the item fields of a list). */
function checkAttribute(a: Attribute, name: string, dimsById: Map<string, Dimension>, errors: string[], nested: boolean) {
  if (!a.label.trim()) errors.push(`Attribute "${name}": label is required.`);

  const c = a.constraints;
  if (c.min != null && c.max != null && c.min > c.max) errors.push(`Attribute "${name}": min is greater than max.`);
  if (c.minLength != null && c.maxLength != null && c.minLength > c.maxLength) errors.push(`Attribute "${name}": min length is greater than max length.`);
  if (c.minDate && !isValidDate(c.minDate)) errors.push(`Attribute "${name}": min date is not a valid date.`);
  if (c.maxDate && !isValidDate(c.maxDate)) errors.push(`Attribute "${name}": max date is not a valid date.`);
  if (c.minDate && c.maxDate && c.minDate > c.maxDate) errors.push(`Attribute "${name}": min date is after max date.`);
  if (c.pattern) {
    try {
      new RegExp(c.pattern);
    } catch {
      errors.push(`Attribute "${name}": pattern is not a valid regular expression.`);
    }
  }

  if (a.dataType === 'reference') {
    const target = a.reference && dimsById.get(a.reference.targetDimensionId);
    if (!target) errors.push(`Attribute "${name}": choose the dimension it points to.`);
  }

  if (a.dataType === 'list') {
    if (nested) {
      errors.push(`Attribute "${name}": an item field can't itself be a list.`);
      return;
    }
    const fields = listFields(a);
    if (fields.length === 0) errors.push(`Attribute "${name}": a list needs at least one item field.`);
    const seen = new Set<string>();
    for (const f of fields) {
      const fname = `${name} › ${f.key || '(no key)'}`;
      if (!KEY_PATTERN.test(f.key)) errors.push(`Attribute "${fname}": key must start with a letter or "_" and contain only letters, digits and "_".`);
      else if (seen.has(f.key.toLowerCase())) errors.push(`Attribute "${name}": item field key "${f.key}" is used more than once.`);
      seen.add(f.key.toLowerCase());
      checkAttribute(f, fname, dimsById, errors, true);
    }
    if (a.list?.sortBy && !fields.some((f) => f.id === a.list!.sortBy))
      errors.push(`Attribute "${name}": "Order items by" refers to an item field that no longer exists.`);
  }
}

/**
 * Problems in a dimension's display template and its lists' item templates. Paths through references
 * ({Child_Entity.Currency.Code}) are checked against `dimension`, the configuration they would run with.
 */
function templateIssues(dim: Dimension, dimension: (id: string) => Dimension | undefined): string[] {
  const own = analyzeTemplate(dim.displayTemplate ?? '', fieldPathChecker(dim.attributes, dimension)).errors.map((e) => `Display template: ${e}`);
  const lists = dim.attributes
    .filter((a) => a.list?.displayTemplate)
    .flatMap((a) =>
      analyzeTemplate(a.list!.displayTemplate!, fieldPathChecker(listFields(a), dimension)).errors.map((e) => `Attribute "${a.key}" display template: ${e}`),
    );
  return [...own, ...lists];
}

export interface KeyRename {
  attributeId: string;
  from: string;
  to: string;
  /** set when the renamed key is an item field of this list */
  listId?: string;
}

/** Attribute and item field keys changed between the saved dimension and the draft (matched by id). */
export function findKeyRenames(original: Dimension | undefined, draft: Dimension): KeyRename[] {
  if (!original) return [];
  return draft.attributes.flatMap((a) => {
    const o = original.attributes.find((x) => x.id === a.id);
    if (!o) return [];
    const own = o.key !== a.key ? [{ attributeId: a.id, from: o.key, to: a.key }] : [];
    const fields = listFields(a).flatMap((f) => {
      const of = listFields(o).find((x) => x.id === f.id);
      return of && of.key !== f.key ? [{ attributeId: f.id, from: of.key, to: f.key, listId: a.id }] : [];
    });
    return [...own, ...fields];
  });
}

/**
 * A path with renamed keys swapped in: each step is resolved against the configuration as saved (old keys) and, if
 * its attribute (by id) was renamed, takes the new key. Steps after an unknown one are left alone.
 */
function renamePath(path: string, attrs: Attribute[], dimension: (id: string) => Dimension | undefined, newKeys: Map<string, string>): string {
  const parts = path.split('.');
  let fields = attrs;
  for (let i = 0; i < parts.length; i++) {
    const attr = fields.find((a) => a.key === parts[i]);
    if (!attr) break;
    parts[i] = newKeys.get(attr.id) ?? parts[i];
    const target = attr.reference && dimension(attr.reference.targetDimensionId);
    if (!target) break;
    fields = target.attributes;
  }
  return parts.join('.');
}

/** `dim` with its display template and list item templates following renamed keys (resolved against `saved`). */
function followRenames(dim: Dimension, saved: Dimension, dimension: (id: string) => Dimension | undefined, newKeys: Map<string, string>): Dimension {
  const rewrite = (template: string, attrs: Attribute[]) => renameTemplateFields(template, (path) => renamePath(path, attrs, dimension, newKeys));
  return {
    ...dim,
    displayTemplate: rewrite(dim.displayTemplate, saved.attributes),
    attributes: dim.attributes.map((a) => {
      if (!a.list?.displayTemplate) return a;
      const savedList = saved.attributes.find((x) => x.id === a.id);
      const template = rewrite(a.list.displayTemplate, listFields(savedList ?? a));
      return template === a.list.displayTemplate ? a : { ...a, list: { ...a.list, displayTemplate: template } };
    }),
  };
}

/**
 * What to save for a dimension draft: the draft, with its templates following renamed keys, then every other
 * dimension whose templates name a renamed key through a path (e.g. Entity's {Entity_Category.ID} when Entity
 * Category's ID is renamed). Save them together (saveDimensions); run validateDimension(first, data, rest) first.
 */
export function prepareDimensionSave(draft: Dimension, data: AppData): Dimension[] {
  const lookup = makeLookup(data);
  const saved = lookup.dimension(draft.id);
  const renames = findKeyRenames(saved, draft);
  if (!saved || !renames.length) return [draft];
  const newKeys = new Map(renames.map((r) => [r.attributeId, r.to]));
  const others = data.dimensions
    .filter((d) => d.id !== draft.id)
    .flatMap((d) => {
      const updated = followRenames(d, d, lookup.dimension, newKeys);
      return deepEqual(updated, d) ? [] : [updated];
    });
  return [followRenames(draft, saved, lookup.dimension, newKeys), ...others];
}

/**
 * Checks a dimension configuration before saving. `updated` are other dimensions saved with it (their templates
 * following renamed keys, see prepareDimensionSave).
 * Rule for existing data: the change is only allowed if every existing record stays valid, and every other
 * dimension's templates keep working (they may use this dimension's attributes through paths).
 */
export function validateDimension(draft: Dimension, data: AppData, updated: Dimension[] = []): Issues {
  const errors: string[] = [];
  const warnings: string[] = [];
  const original = makeLookup(data).dimension(draft.id);
  const savedById = new Map(data.dimensions.map((d) => [d.id, d]));
  const dimsById = new Map([...data.dimensions, ...updated, draft].map((d) => [d.id, d])); // the configuration after saving

  // --- dimension itself
  if (!KEY_PATTERN.test(draft.key)) errors.push('Dimension key must start with a letter or "_" and contain only letters, digits and "_".');
  if (data.dimensions.some((d) => d.id !== draft.id && d.key.toLowerCase() === draft.key.toLowerCase()))
    errors.push(`Another dimension already uses the key "${draft.key}".`);
  if (!draft.label.trim()) errors.push('Dimension label is required.');
  if (draft.attributes.length === 0) warnings.push('The dimension has no attributes.');
  else if (!draft.attributes.some((a) => a.isKey)) warnings.push('No attribute is marked as key.');
  errors.push(...templateIssues(draft, (id) => dimsById.get(id)));
  if (draft.sortBy && !draft.attributes.some((a) => a.id === draft.sortBy)) errors.push('"Order by" refers to an attribute that no longer exists.');

  // --- attributes
  const seenKeys = new Set<string>();
  for (const a of draft.attributes) {
    const name = a.key || '(no key)';
    if (!KEY_PATTERN.test(a.key)) errors.push(`Attribute "${name}": key must start with a letter or "_" and contain only letters, digits and "_".`);
    else if (seenKeys.has(a.key.toLowerCase())) errors.push(`Attribute key "${a.key}" is used more than once.`);
    seenKeys.add(a.key.toLowerCase());
    checkAttribute(a, name, dimsById, errors, false);
    if (a.inherit) {
      if (!findHierarchy(draft, a.inherit)) errors.push(`Attribute "${name}": "Inherit from" refers to a hierarchy that no longer exists.`);
      else if (!canInherit(a)) errors.push(`Attribute "${name}": key, unique, Yes / No and list attributes can't inherit.`);
    }
  }

  // --- other dimensions' templates: only problems this change introduces
  for (const other of dimsById.values()) {
    if (other.id === draft.id) continue;
    const before = new Set(templateIssues(savedById.get(other.id) ?? other, (id) => savedById.get(id)));
    for (const e of templateIssues(other, (id) => dimsById.get(id)))
      if (!before.has(e)) errors.push(`${other.label} › ${e} (this change breaks it: keep the attribute, or change that template first)`);
  }
  if (updated.length) warnings.push(`Display templates of ${updated.map((d) => d.label).join(', ')} use renamed keys and are updated too.`);

  // --- impact on existing configuration and data
  if (original) {
    if (original.key !== draft.key)
      warnings.push(`Dimension key changes from "${original.key}" to "${draft.key}". Exports or integrations that use the old key must be updated.`);
    const renames = findKeyRenames(original, draft);
    if (renames.length) {
      for (const r of renames) {
        const list = r.listId && draft.attributes.find((a) => a.id === r.listId);
        warnings.push(`Key "${list ? `${list.key} › ` : ''}${r.from}" is renamed to "${r.to}"; display templates that use it are updated.`);
      }
      warnings.push('Exports or integrations that use the old key(s) must be updated.');
    }

    const removed = original.attributes.filter((o) => !draft.attributes.some((a) => a.id === o.id));

    const recs = makeLookup(data).recordsOf(draft.id);
    for (const r of removed) {
      const n = recs.filter((x) => !isEmpty(x.values[r.id])).length;
      if (n) warnings.push(`Removing "${r.key}" will delete its values in ${n} record(s).`);
    }

    for (const o of original.attributes) {
      const kept = draft.attributes.find((a) => a.id === o.id);
      if (!kept || o.dataType !== 'list' || kept.dataType !== 'list') continue;
      const keptFields = new Set(listFields(kept).map((f) => f.id));
      for (const f of listFields(o)) {
        if (keptFields.has(f.id)) continue;
        const n = recs.reduce((sum, x) => sum + listItems(x.values[o.id]).filter((item) => !isEmpty(item[f.id])).length, 0);
        if (n) warnings.push(`Removing item field "${o.key} › ${f.key}" will delete ${n} value(s).`);
      }
    }

    if (errors.length === 0 && recs.length) {
      const failures = new Map<string, { count: number; example: string }>();
      // only problems the change introduces: data that was already invalid (e.g. imported) doesn't block unrelated changes
      const was = validateRecords(original, data);
      for (const [recId, now] of validateRecords(draft, data)) {
        const before = was.get(recId) ?? {};
        for (const [attrId, msg] of Object.entries(now)) {
          if (before[attrId] === msg) continue;
          const f = failures.get(attrId) ?? { count: 0, example: msg };
          f.count++;
          failures.set(attrId, f);
        }
      }
      for (const [attrId, f] of failures) {
        const attr = draft.attributes.find((a) => a.id === attrId)!;
        errors.push(`"${attr.key}": ${f.count} existing record(s) would become invalid (e.g. "${f.example}"). Fix the data first or relax the rule.`);
      }
    }
  }

  return { errors, warnings };
}

/**
 * Configuration problems of a whole data set, one line per problem, e.g. for a file about to be imported: what
 * validateDimension would refuse to save (template errors, missing reference targets, …). The data itself may still
 * be imported; these show up in Configuration until fixed.
 */
export function configurationProblems(data: AppData): string[] {
  return data.dimensions.flatMap((d) => validateDimension(d, data).errors.map((e) => `${d.label || d.key}: ${e}`));
}

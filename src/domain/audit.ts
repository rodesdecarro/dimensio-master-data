import { findHierarchy } from './hierarchy';
import { formatValue, renderRecord } from './template';
import { makeLookup } from './dataIndex';
import { deepEqual, inGrid, isEmpty, newId, sortedAttributes, type AppData, type Attribute, type DataRecord, type Dimension, type Value } from './types';
import { describeUserChange, type User } from './users';

export type AuditAction = 'create' | 'update' | 'delete' | 'replace';
export type AuditTarget = 'record' | 'dimension' | 'data' | 'user';

/** One attribute value that changed. Texts are snapshots, so the log stays readable after referenced records change. */
export interface FieldChange {
  attributeId: string;
  key: string;
  label: string;
  before?: Value;
  after?: Value;
  beforeText: string;
  afterText: string;
}

export interface AuditEntry {
  id: string;
  at: string; // ISO timestamp
  userId: string;
  userName: string;
  action: AuditAction;
  target: AuditTarget;
  dimensionId?: string;
  dimensionLabel?: string;
  recordId?: string;
  /** what was changed, as displayed at the time (record title or dimension label) */
  title: string;
  /** record changes, attribute by attribute */
  changes: FieldChange[];
  /** human-readable summary lines (configuration changes, side effects) */
  notes: string[];
}

export interface ChangeContext {
  userId: string;
  userName: string;
  at?: string; // defaults to now
}

const same = (a: Value | undefined, b: Value | undefined) => (isEmpty(a) && isEmpty(b)) || deepEqual(a ?? null, b ?? null);

function entry(
  ctx: ChangeContext,
  fields: Omit<AuditEntry, 'id' | 'at' | 'userId' | 'userName' | 'changes' | 'notes'> & Partial<Pick<AuditEntry, 'changes' | 'notes'>>,
): AuditEntry {
  return { id: newId('log'), at: ctx.at ?? new Date().toISOString(), userId: ctx.userId, userName: ctx.userName, changes: [], notes: [], ...fields };
}

/**
 * Log entry for creating, updating or deleting a record; null when an update changes nothing.
 * `data` is the state used to render references (before the change for deletes, after it otherwise).
 */
export function recordEntry(
  ctx: ChangeContext,
  dim: Dimension,
  before: DataRecord | undefined,
  after: DataRecord | undefined,
  data: AppData,
): AuditEntry | null {
  const lookup = makeLookup(data);
  const action: AuditAction = !before ? 'create' : !after ? 'delete' : 'update';
  const changes: FieldChange[] = sortedAttributes(dim)
    .filter((a) => !same(before?.values[a.id], after?.values[a.id]))
    .map((a: Attribute) => ({
      attributeId: a.id,
      key: a.key,
      label: a.label,
      before: before?.values[a.id],
      after: after?.values[a.id],
      beforeText: formatValue(a, before?.values[a.id], lookup),
      afterText: formatValue(a, after?.values[a.id], lookup),
    }));
  if (action === 'update' && changes.length === 0) return null;
  const rec = (after ?? before)!;
  return entry(ctx, {
    action,
    target: 'record',
    dimensionId: dim.id,
    dimensionLabel: dim.label,
    recordId: rec.id,
    title: renderRecord(dim, rec, lookup),
    changes,
  });
}

const ATTRIBUTE_PROPS: [keyof Attribute, string][] = [
  ['label', 'label'],
  ['dataType', 'type'],
  ['required', 'required'],
  ['unique', 'unique'],
  ['isKey', 'key flag'],
  ['constraints', 'constraints'],
  ['reference', 'reference'],
  ['list', 'item fields / order'],
  ['width', 'form width'],
  ['newLine', 'new line in form'],
];

/** Readable summary of a configuration change, e.g. "Added attribute Email (string)", "Renamed key Alias → Name". */
export function describeDimensionChange(before: Dimension | undefined, after: Dimension): string[] {
  if (!before) return [`Created with ${after.attributes.length} attribute(s)`];
  const notes: string[] = [];
  if (before.key !== after.key) notes.push(`Renamed dimension key ${before.key} → ${after.key}`);
  if (before.label !== after.label) notes.push(`Label: ${before.label} → ${after.label}`);
  if (before.description !== after.description) notes.push('Description changed');
  if (before.displayTemplate !== after.displayTemplate)
    notes.push(`Display template: ${before.displayTemplate || '(suggested)'} → ${after.displayTemplate || '(suggested)'}`);
  if (before.sortBy !== after.sortBy) {
    const name = (d: Dimension) => d.attributes.find((a) => a.id === d.sortBy)?.key ?? 'display text';
    notes.push(`Order by: ${name(before)} → ${name(after)}`);
  }

  for (const a of after.attributes) {
    const o = before.attributes.find((x) => x.id === a.id);
    if (!o) {
      notes.push(`Added attribute ${a.key} (${a.dataType})`);
      continue;
    }
    if (o.key !== a.key) notes.push(`Renamed key ${o.key} → ${a.key}`);
    const props = ATTRIBUTE_PROPS.filter(([p]) => !deepEqual(o[p] ?? null, a[p] ?? null)).map(([, name]) => name);
    if (props.length) notes.push(`Changed ${a.key}: ${props.join(', ')}`);
    if (inGrid(o) !== inGrid(a)) notes.push(`${inGrid(a) ? 'Shown' : 'Hidden'} in grid: ${a.key}`);
    if (!deepEqual(o.inherit ?? null, a.inherit ?? null)) {
      const h = findHierarchy(after, a.inherit);
      notes.push(a.inherit ? `${a.key} inherits from ${h ? `${h.list.key}.${h.field.key}` : '?'}` : `${a.key} no longer inherits`);
    }
  }
  for (const o of before.attributes) if (!after.attributes.some((a) => a.id === o.id)) notes.push(`Removed attribute ${o.key}`);

  const order = (d: Dimension) =>
    sortedAttributes(d)
      .map((a) => a.id)
      .filter((id) => before.attributes.some((x) => x.id === id) && after.attributes.some((x) => x.id === id));
  if (!deepEqual(order(before), order(after))) notes.push('Reordered attributes');
  return notes;
}

/** Log entry for saving a dimension; null when nothing changed. `affectedRecords` = records whose values were cleaned up. */
export function dimensionEntry(ctx: ChangeContext, before: Dimension | undefined, after: Dimension, affectedRecords = 0): AuditEntry | null {
  const notes = describeDimensionChange(before, after);
  if (affectedRecords) notes.push(`Values removed or re-sorted in ${affectedRecords} record(s)`);
  if (notes.length === 0) return null;
  return entry(ctx, {
    action: before ? 'update' : 'create',
    target: 'dimension',
    dimensionId: after.id,
    dimensionLabel: after.label,
    title: after.label,
    notes,
  });
}

export function dimensionDeleteEntry(ctx: ChangeContext, dim: Dimension, deletedRecords: number): AuditEntry {
  return entry(ctx, {
    action: 'delete',
    target: 'dimension',
    dimensionId: dim.id,
    dimensionLabel: dim.label,
    title: dim.label,
    notes: [`Deleted with ${dim.attributes.length} attribute(s) and ${deletedRecords} record(s)`],
  });
}

/** Log entry for creating, changing or deleting a user; null when nothing changed. */
export function userEntry(ctx: ChangeContext, before: User | undefined, after: User | undefined): AuditEntry | null {
  const notes = describeUserChange(before, after);
  if (notes.length === 0) return null;
  const action: AuditAction = !before ? 'create' : !after ? 'delete' : 'update';
  return entry(ctx, { action, target: 'user', title: (after ?? before)!.name, notes });
}

export function replaceEntry(ctx: ChangeContext, reason: string, data: AppData): AuditEntry {
  return entry(ctx, { action: 'replace', target: 'data', title: reason, notes: [`${data.dimensions.length} dimension(s), ${data.records.length} record(s)`] });
}

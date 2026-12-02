import { beforeEach, describe, expect, it } from 'vitest';
import { describeDimensionChange, type ChangeContext } from '../domain/audit';
import { prepareDimensionSave } from '../domain/integrity';
import { MemoryBackend } from './storage/memoryBackend';
import { LocalStorageBackend } from './storage/localStorageBackend';
import { StoredRepository } from './storedRepository';
import { testData as seedData } from './testFixture';

// minimal in-memory localStorage for node
const mem = new Map<string, string>();
/** keys whose next write fails (e.g. the storage quota is reached) */
const failWrites = new Set<string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWrites.delete(k)) throw new Error('QuotaExceededError');
      mem.set(k, v);
    },
    removeItem: (k: string) => void mem.delete(k),
  },
});

const ctx: ChangeContext = { userId: 'default', userName: 'Default user', at: '2026-11-27T10:00:00.000Z' };

describe('audit log (StoredRepository on localStorage)', () => {
  let repo: StoredRepository;
  beforeEach(() => {
    mem.clear();
    mem.set('dimensio.v1', JSON.stringify(seedData)); // start from the test fixture, not the demo data
    repo = new StoredRepository(new LocalStorageBackend());
  });

  it('logs record create, update (with before → after) and delete, with user and time', async () => {
    const created = await repo.saveRecord(
      { id: 'rec_new', dimensionId: 'dim_entity_category', values: { att_ec_id: 9, att_ec_alias: 'Joint venture' }, createdAt: '', updatedAt: '' },
      ctx,
    );
    expect(created).toMatchObject({ createdBy: 'Default user', updatedBy: 'Default user', createdAt: ctx.at });

    await repo.saveRecord({ ...created, values: { ...created.values, att_ec_alias: 'JV' } }, { ...ctx, at: '2026-11-27T11:00:00.000Z' });
    await repo.deleteRecord('rec_new', { ...ctx, at: '2026-11-27T12:00:00.000Z' });

    const log = await repo.loadLog();
    expect(log.map((e) => [e.action, e.title, e.userName, e.at])).toEqual([
      ['delete', 'JV (9)', 'Default user', '2026-11-27T12:00:00.000Z'],
      ['update', 'JV (9)', 'Default user', '2026-11-27T11:00:00.000Z'],
      ['create', 'Joint venture (9)', 'Default user', '2026-11-27T10:00:00.000Z'],
    ]);
    expect(log[1].changes.map((c) => [c.label, c.beforeText, c.afterText])).toEqual([['Alias', 'Joint venture', 'JV']]);
    expect(log[0].changes.map((c) => c.beforeText)).toEqual(['9', 'JV']); // a delete keeps a snapshot of the values
  });

  it('renders references and lists as text in the snapshot', async () => {
    const data = await repo.loadAll();
    const lisbon = data.records.find((r) => r.id === 'rec_e_3')!;
    await repo.saveRecord({ ...lisbon, values: { ...lisbon.values, att_e_cat: 'rec_ec_2' } }, ctx);
    const [e] = await repo.loadLog();
    expect(e.changes.map((c) => [c.beforeText, c.afterText])).toEqual([['Branch (3)', 'Operating company (2)']]);
  });

  it('logs nothing when a save changes nothing', async () => {
    const data = await repo.loadAll();
    const rec = data.records[0];
    const saved = await repo.saveRecord({ ...rec }, ctx);
    expect(saved.updatedAt).toBe(rec.updatedAt);
    expect(await repo.loadLog()).toEqual([]);
  });

  it('logs configuration changes, including the display template following a key rename', async () => {
    const data = await repo.loadAll();
    const category = data.dimensions.find((d) => d.id === 'dim_entity_category')!;
    const renamed = { ...category, attributes: category.attributes.map((a) => (a.key === 'Alias' ? { ...a, key: 'Name' } : a)) };
    await repo.saveDimensions([prepareDimensionSave(renamed, data)], ctx);
    const log = await repo.loadLog();
    expect(log.map((e) => [e.target, e.action, e.title, e.notes])).toEqual([
      ['dimension', 'update', 'Entity Category', ['Display template: {Alias} ({ID}) → {Name} ({ID})', 'Renamed key Alias → Name']],
    ]);
  });

  it('logs dimension deletes and full replaces', async () => {
    await repo.deleteDimension('dim_account', ctx);
    await repo.replaceAll(structuredClone(seedData), ctx, 'Reset to demo data');
    const log = await repo.loadLog();
    expect(log.map((e) => [e.action, e.title])).toEqual([
      ['replace', 'Reset to demo data'],
      ['delete', 'Account'],
    ]);
    expect(log[1].notes[0]).toMatch(/9 record\(s\)/);
  });
});

describe('describeDimensionChange', () => {
  const entity = seedData.dimensions.find((d) => d.id === 'dim_entity')!;
  it('summarises added, removed, changed and reordered attributes', () => {
    const after = {
      ...entity,
      label: 'Legal entity',
      attributes: [
        ...entity.attributes
          .filter((a) => a.key !== 'Short_Alias')
          .map((a) => (a.key === 'Alias' ? { ...a, required: false, order: 1 } : a.key === 'ID' ? { ...a, order: 2 } : a)),
        { ...entity.attributes[0], id: 'att_new', key: 'Country', label: 'Country', dataType: 'string' as const, isKey: false, order: 9 },
      ],
    };
    expect(describeDimensionChange(entity, after)).toEqual([
      'Label: Entity → Legal entity',
      'Changed Alias: required',
      'Added attribute Country (string)',
      'Removed attribute Short_Alias',
      'Reordered attributes',
    ]);
  });
});

describe('users and permissions (StoredRepository on localStorage)', () => {
  let repo: StoredRepository;
  const as = (userId: string): ChangeContext => ({ userId, userName: userId });
  const newRecord = { id: 'rec_x', dimensionId: 'dim_entity_category', values: { att_ec_id: 9, att_ec_alias: 'X' }, createdAt: '', updatedAt: '' };
  beforeEach(() => {
    mem.clear();
    mem.set('dimensio.v1', JSON.stringify(seedData));
    repo = new StoredRepository(new LocalStorageBackend());
  });

  it('starts with an admin (the default user), an editor and a viewer', async () => {
    expect((await repo.loadUsers()).map((u) => [u.id, u.role])).toEqual([
      ['default', 'admin'],
      ['demo_editor', 'editor'],
      ['demo_viewer', 'viewer'],
    ]);
  });

  it('a viewer changes nothing; an editor changes records but not configuration; an admin does everything', async () => {
    await expect(repo.saveRecord(newRecord, as('demo_viewer'))).rejects.toThrow(/Read-only user \(Viewer\) isn't allowed/);
    await expect(repo.deleteRecord('rec_ec_1', as('demo_viewer'))).rejects.toThrow();
    await repo.saveRecord(newRecord, as('demo_editor'));
    await repo.deleteRecord('rec_x', as('demo_editor'));
    const dim = (await repo.loadAll()).dimensions[0];
    await expect(repo.saveDimensions([{ ...dim, label: 'Changed' }], as('demo_editor'))).rejects.toThrow(/Data editor \(Editor\)/);
    await expect(repo.replaceAll(structuredClone(seedData), as('demo_editor'), 'x')).rejects.toThrow();
    await expect(repo.saveUser({ id: 'u1', name: 'Eve', role: 'admin' }, as('demo_editor'))).rejects.toThrow();
    await expect(repo.saveRecord(newRecord, as('nobody'))).rejects.toThrow(/unknown user/);
    await repo.saveDimensions([{ ...dim, label: 'Changed' }], ctx);
  });

  it('admins manage users; changes are logged; at least one admin stays and nobody deletes or demotes themselves', async () => {
    await repo.saveUser({ id: 'u1', name: ' Ana ', role: 'viewer' }, ctx);
    await repo.saveUser({ id: 'u1', name: 'Ana', role: 'editor' }, ctx);
    expect((await repo.loadUsers()).find((u) => u.id === 'u1')).toEqual({ id: 'u1', name: 'Ana', role: 'editor' });
    await expect(repo.saveUser({ id: 'u2', name: 'ana', role: 'viewer' }, ctx)).rejects.toThrow(/already called/);
    await expect(repo.deleteUser('default', ctx)).rejects.toThrow(/yourself/);
    await expect(repo.saveUser({ id: 'default', name: 'Default user', role: 'editor' }, ctx)).rejects.toThrow(/own admin role/);
    await repo.saveUser({ id: 'u1', name: 'Ana', role: 'admin' }, ctx);
    await repo.saveUser({ id: 'default', name: 'Default user', role: 'editor' }, as('u1')); // another admin may demote
    await expect(repo.saveUser({ id: 'u1', name: 'Ana', role: 'viewer' }, as('u1'))).rejects.toThrow(/at least one admin/);
    await repo.deleteUser('demo_viewer', as('u1'));

    const log = (await repo.loadLog()).filter((e) => e.target === 'user');
    expect(log.map((e) => [e.title, e.notes[0]])).toEqual([
      ['Read-only user', 'Deleted (was Viewer)'],
      ['Default user', 'Role: Admin → Editor'],
      ['Ana', 'Role: Editor → Admin'],
      ['Ana', 'Role: Viewer → Editor'], // the name was trimmed on create
      ['Ana', 'Created as Viewer'],
    ]);
  });
});

describe('a change and its log entry are written together', () => {
  beforeEach(() => {
    mem.clear();
    failWrites.clear();
    mem.set('dimensio.v1', JSON.stringify(seedData));
  });

  it('if the log entry cannot be written, the data change is undone', async () => {
    const repo = new StoredRepository(new LocalStorageBackend());
    const before = mem.get('dimensio.v1');
    failWrites.add('dimensio.log.v1');
    const rec = { id: 'rec_x', dimensionId: 'dim_entity_category', values: { att_ec_id: 9, att_ec_alias: 'X' }, createdAt: '', updatedAt: '' };
    await expect(repo.saveRecord(rec, ctx)).rejects.toThrow('QuotaExceededError');
    expect(mem.get('dimensio.v1')).toBe(before);
    expect((await repo.loadAll()).records.some((r) => r.id === 'rec_x')).toBe(false);
  });

  it('the same for users', async () => {
    const repo = new StoredRepository(new LocalStorageBackend());
    failWrites.add('dimensio.log.v1');
    await expect(repo.saveUser({ id: 'u1', name: 'Ana', role: 'viewer' }, ctx)).rejects.toThrow('QuotaExceededError');
    expect((await repo.loadUsers()).some((u) => u.id === 'u1')).toBe(false);
  });
});

describe('StoredRepository on any storage (here: in memory)', () => {
  const rec = (id: string, alias: string, n = 90) => ({
    id,
    dimensionId: 'dim_entity_category',
    values: { att_ec_id: n, att_ec_alias: alias },
    createdAt: '',
    updatedAt: '',
  });

  it('stores the demo on first use when the storage is empty', async () => {
    const storage = new MemoryBackend();
    const repo = new StoredRepository(storage);
    expect((await repo.loadAll()).dimensions.length).toBeGreaterThan(0);
    expect(await storage.readData()).not.toBeNull();
  });

  it('changes started together all land, in order (none overwrites another)', async () => {
    const repo = new StoredRepository(new MemoryBackend({ data: seedData }));
    await Promise.all([repo.saveRecord(rec('rec_a', 'A', 91), ctx), repo.saveRecord(rec('rec_b', 'B', 92), ctx), repo.saveRecord(rec('rec_c', 'C', 93), ctx)]);
    const ids = (await repo.loadAll()).records.map((r) => r.id);
    expect(['rec_a', 'rec_b', 'rec_c'].every((id) => ids.includes(id))).toBe(true);
    expect((await repo.loadLog()).slice(0, 3).map((e) => e.title)).toEqual(['C (93)', 'B (92)', 'A (91)']); // newest first
  });

  it('a refused change leaves the queue working', async () => {
    const repo = new StoredRepository(new MemoryBackend({ data: seedData }));
    await expect(repo.saveRecord(rec('rec_a', 'A'), { userId: 'demo_viewer', userName: 'Viewer' })).rejects.toThrow(/isn't allowed/);
    await repo.saveRecord(rec('rec_b', 'B'), ctx);
    expect((await repo.loadAll()).records.some((r) => r.id === 'rec_b')).toBe(true);
  });
});

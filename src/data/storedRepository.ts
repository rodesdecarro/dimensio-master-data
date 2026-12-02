import { dimensionDeleteEntry, dimensionEntry, recordEntry, replaceEntry, userEntry, type AuditEntry, type ChangeContext } from '../domain/audit';
import { can, DEFAULT_USERS, ROLE_INFO, validateUserChange, type Permission, type User } from '../domain/users';
import { deepEqual, normalizeValues, type AppData, type DataRecord, type Dimension } from '../domain/types';
import type { MasterDataRepository } from './repository';
import { seedData } from './seed';
import type { StorageBackend } from './storage/StorageBackend';

/**
 * The repository of a browser-side storage (localStorage, IndexedDB, …; see backends.ts): the rules a backend would
 * apply, on top of a StorageBackend that only stores. It checks permissions, writes the audit log entry of each
 * change in the same commit, and stores the demo on first use.
 *
 * Changes run one at a time (each reads the stored state, changes it and commits), so two quick saves can't
 * overwrite each other's work now that storage is asynchronous.
 */
export class StoredRepository implements MasterDataRepository {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly storage: StorageBackend) {}

  /** Runs `fn` after every change already started, in order. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<AppData> {
    const data = await this.storage.readData();
    if (data) return data;
    const seed = structuredClone(seedData);
    await this.storage.commit({ data: seed });
    return seed;
  }

  private async readUsers(): Promise<User[]> {
    return (await this.storage.readUsers()) ?? structuredClone(DEFAULT_USERS);
  }

  /** Throws unless the user making the change has the permission (a backend would use its session's user). */
  private async require(ctx: ChangeContext, permission: Permission) {
    const user = (await this.readUsers()).find((u) => u.id === ctx.userId);
    if (!can(user, permission))
      throw new Error(`${user?.name ?? ctx.userName} (${user ? ROLE_INFO[user.role].label : 'unknown user'}) isn't allowed to do this.`);
  }

  /** A change and its log entries, as one unit (see StorageBackend.commit). No-op entries (null) are skipped. */
  private commit(change: { data?: AppData; users?: User[] }, entries: (AuditEntry | null)[]) {
    return this.storage.commit({ ...change, logEntries: entries.filter((e): e is AuditEntry => !!e) });
  }

  loadAll() {
    return this.serial(() => this.read());
  }

  loadLog() {
    return this.storage.readLog();
  }

  replaceAll(data: AppData, ctx: ChangeContext, reason: string) {
    return this.serial(async () => {
      await this.require(ctx, 'configure');
      await this.commit({ data }, [replaceEntry(ctx, reason, data)]);
    });
  }

  saveDimensions(dims: Dimension[], ctx: ChangeContext) {
    return this.serial(async () => {
      await this.require(ctx, 'configure');
      const data = await this.read();
      const entries: (AuditEntry | null)[] = [];
      for (const dim of dims) {
        const i = data.dimensions.findIndex((d) => d.id === dim.id);
        const before = i >= 0 ? data.dimensions[i] : undefined;
        if (i >= 0) data.dimensions[i] = dim;
        else data.dimensions.push(dim);

        // drop values of removed attributes (also list item fields) and re-apply list ordering
        let affected = 0;
        data.records = data.records.map((r) => {
          if (r.dimensionId !== dim.id) return r;
          const values = normalizeValues(dim, r.values);
          if (deepEqual(values, r.values)) return r;
          affected++;
          return { ...r, values };
        });
        entries.push(dimensionEntry(ctx, before, dim, affected));
      }
      await this.commit({ data }, entries); // all dimensions and their log entries, or nothing
    });
  }

  deleteDimension(id: string, ctx: ChangeContext) {
    return this.serial(async () => {
      await this.require(ctx, 'configure');
      const data = await this.read();
      const dim = data.dimensions.find((d) => d.id === id);
      if (!dim) return;
      const deleted = data.records.filter((r) => r.dimensionId === id).length;
      data.dimensions = data.dimensions.filter((d) => d.id !== id);
      data.records = data.records.filter((r) => r.dimensionId !== id);
      await this.commit({ data }, [dimensionDeleteEntry(ctx, dim, deleted)]);
    });
  }

  saveRecord(rec: DataRecord, ctx: ChangeContext) {
    return this.serial(async () => {
      await this.require(ctx, 'editData');
      const data = await this.read();
      const dim = data.dimensions.find((d) => d.id === rec.dimensionId);
      if (!dim) throw new Error(`Unknown dimension ${rec.dimensionId}`);
      const i = data.records.findIndex((r) => r.id === rec.id);
      const before = i >= 0 ? data.records[i] : undefined;
      const now = ctx.at ?? new Date().toISOString();
      const saved: DataRecord = before
        ? { ...before, values: rec.values, updatedAt: now, updatedBy: ctx.userName }
        : { ...rec, createdAt: now, createdBy: ctx.userName, updatedAt: now, updatedBy: ctx.userName };

      if (i >= 0) data.records[i] = saved;
      else data.records.push(saved);
      const log = recordEntry({ ...ctx, at: now }, dim, before, saved, data);
      if (before && !log) return before; // nothing changed: keep the record (and its updatedAt) as it was
      await this.commit({ data }, [log]);
      return saved;
    });
  }

  deleteRecord(id: string, ctx: ChangeContext) {
    return this.serial(async () => {
      await this.require(ctx, 'editData');
      const data = await this.read();
      const rec = data.records.find((r) => r.id === id);
      const dim = rec && data.dimensions.find((d) => d.id === rec.dimensionId);
      if (!rec || !dim) return;
      const log = recordEntry(ctx, dim, rec, undefined, data); // rendered before the delete, so the title still resolves
      data.records = data.records.filter((r) => r.id !== id);
      await this.commit({ data }, [log]);
    });
  }

  loadUsers() {
    return this.readUsers();
  }

  saveUser(user: User, ctx: ChangeContext) {
    return this.serial(async () => {
      await this.require(ctx, 'manageUsers');
      const users = await this.readUsers();
      const errors = validateUserChange(users, user, ctx.userId);
      if (errors.length) throw new Error(errors.join(' '));
      const before = users.find((u) => u.id === user.id);
      const saved = { ...user, name: user.name.trim() };
      await this.commit({ users: before ? users.map((u) => (u.id === user.id ? saved : u)) : [...users, saved] }, [userEntry(ctx, before, saved)]);
    });
  }

  deleteUser(id: string, ctx: ChangeContext) {
    return this.serial(async () => {
      await this.require(ctx, 'manageUsers');
      const users = await this.readUsers();
      const user = users.find((u) => u.id === id);
      if (!user) return;
      const errors = validateUserChange(users, user, ctx.userId, true);
      if (errors.length) throw new Error(errors.join(' '));
      await this.commit({ users: users.filter((u) => u.id !== id) }, [userEntry(ctx, user, undefined)]); // past log entries keep the user's name
    });
  }
}

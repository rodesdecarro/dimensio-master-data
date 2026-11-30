import { dimensionDeleteEntry, dimensionEntry, recordEntry, replaceEntry, userEntry, type AuditEntry, type ChangeContext } from '../domain/audit';
import { can, DEFAULT_USERS, ROLE_INFO, validateUserChange, type Permission, type User } from '../domain/users';
import { deepEqual, normalizeValues, type AppData, type DataRecord, type Dimension } from '../domain/types';
import type { MasterDataRepository } from './repository';
import { seedData } from './seed';

const STORAGE_KEY = 'masterdata.v1';
const LOG_KEY = 'masterdata.log.v1';
const USERS_KEY = 'masterdata.users.v1';
/** localStorage holds ~5 MB; keep the newest entries only. A real backend would keep everything. */
const MAX_LOG_ENTRIES = 5000;

export class LocalStorageRepository implements MasterDataRepository {
  private read(): AppData {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = structuredClone(seedData);
      this.write(seed);
      return seed;
    }
    return JSON.parse(raw) as AppData;
  }

  private write(data: AppData) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  private readUsers(): User[] {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? (JSON.parse(raw) as User[]) : structuredClone(DEFAULT_USERS);
  }

  /** Throws unless the user making the change has the permission (a backend would use its session's user). */
  private require(ctx: ChangeContext, permission: Permission) {
    const user = this.readUsers().find((u) => u.id === ctx.userId);
    if (!can(user, permission))
      throw new Error(`${user?.name ?? ctx.userName} (${user ? ROLE_INFO[user.role].label : 'unknown user'}) isn't allowed to do this.`);
  }

  private readLog(): AuditEntry[] {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as AuditEntry[];
  }

  /**
   * Writes a change and its log entries as one unit: localStorage has no transactions, so if any write fails
   * (e.g. the storage quota is reached) the keys already written are put back and the error is rethrown.
   * The log is newest first; entries of one change keep their given order (e.g. the edited dimension before the
   * dimensions whose templates followed a key rename).
   */
  private commit(changes: { data?: AppData; users?: User[] }, entries: (AuditEntry | null)[]) {
    const fresh = entries.filter((e): e is AuditEntry => !!e);
    // serialize everything first, so a failure there writes nothing
    const writes: [string, string][] = [];
    if (changes.data) writes.push([STORAGE_KEY, JSON.stringify(changes.data)]);
    if (changes.users) writes.push([USERS_KEY, JSON.stringify(changes.users)]);
    if (fresh.length) writes.push([LOG_KEY, JSON.stringify([...fresh, ...this.readLog()].slice(0, MAX_LOG_ENTRIES))]);

    const previous = writes.map(([key]) => [key, localStorage.getItem(key)] as const);
    try {
      for (const [key, value] of writes) localStorage.setItem(key, value);
    } catch (e) {
      for (const [key, value] of previous) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      throw e;
    }
  }

  async loadAll() {
    return this.read();
  }

  async loadLog() {
    return this.readLog();
  }

  async replaceAll(data: AppData, ctx: ChangeContext, reason: string) {
    this.require(ctx, 'configure');
    this.commit({ data }, [replaceEntry(ctx, reason, data)]);
  }

  async saveDimensions(dims: Dimension[], ctx: ChangeContext) {
    this.require(ctx, 'configure');
    const data = this.read();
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
    this.commit({ data }, entries); // all dimensions and their log entries, or nothing
  }

  async deleteDimension(id: string, ctx: ChangeContext) {
    this.require(ctx, 'configure');
    const data = this.read();
    const dim = data.dimensions.find((d) => d.id === id);
    if (!dim) return;
    const deleted = data.records.filter((r) => r.dimensionId === id).length;
    data.dimensions = data.dimensions.filter((d) => d.id !== id);
    data.records = data.records.filter((r) => r.dimensionId !== id);
    this.commit({ data }, [dimensionDeleteEntry(ctx, dim, deleted)]);
  }

  async saveRecord(rec: DataRecord, ctx: ChangeContext) {
    this.require(ctx, 'editData');
    const data = this.read();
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
    this.commit({ data }, [log]);
    return saved;
  }

  async deleteRecord(id: string, ctx: ChangeContext) {
    this.require(ctx, 'editData');
    const data = this.read();
    const rec = data.records.find((r) => r.id === id);
    const dim = rec && data.dimensions.find((d) => d.id === rec.dimensionId);
    if (!rec || !dim) return;
    const log = recordEntry(ctx, dim, rec, undefined, data); // rendered before the delete, so the title still resolves
    data.records = data.records.filter((r) => r.id !== id);
    this.commit({ data }, [log]);
  }

  async loadUsers() {
    return this.readUsers();
  }

  async saveUser(user: User, ctx: ChangeContext) {
    this.require(ctx, 'manageUsers');
    const users = this.readUsers();
    const errors = validateUserChange(users, user, ctx.userId);
    if (errors.length) throw new Error(errors.join(' '));
    const before = users.find((u) => u.id === user.id);
    const saved = { ...user, name: user.name.trim() };
    this.commit({ users: before ? users.map((u) => (u.id === user.id ? saved : u)) : [...users, saved] }, [userEntry(ctx, before, saved)]);
  }

  async deleteUser(id: string, ctx: ChangeContext) {
    this.require(ctx, 'manageUsers');
    const users = this.readUsers();
    const user = users.find((u) => u.id === id);
    if (!user) return;
    const errors = validateUserChange(users, user, ctx.userId, true);
    if (errors.length) throw new Error(errors.join(' '));
    this.commit({ users: users.filter((u) => u.id !== id) }, [userEntry(ctx, user, undefined)]); // past log entries keep the user's name
  }
}

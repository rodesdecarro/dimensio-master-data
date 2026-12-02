import type { AuditEntry, ChangeContext } from '../domain/audit';
import type { AppData, DataRecord, Dimension } from '../domain/types';
import type { User } from '../domain/users';

/**
 * The only contract the UI depends on.
 * Today: StoredRepository on a browser storage (localStorage or IndexedDB, see backends.ts). Later: an HttpRepository
 * calling a backend API (SQLite/Postgres), registered in backends.ts too.
 * Methods are async on purpose so swapping implementations doesn't touch the UI.
 *
 * Every change takes a ChangeContext (who) and writes an audit log entry together with the change.
 * A backend should take the user from its own session instead of trusting the client, and write the
 * log entry in the same transaction as the change.
 *
 * Every change also checks that the user (ctx.userId) has the permission for it (see domain/users.ts) and throws
 * if not. The UI hides what a user can't do, but the check here is the one that counts, as it would on a backend.
 */
export interface MasterDataRepository {
  loadAll(): Promise<AppData>;
  /** newest first */
  loadLog(): Promise<AuditEntry[]>;

  /** Replaces everything (import, reset). `reason` is shown in the log. */
  replaceAll(data: AppData, ctx: ChangeContext, reason: string): Promise<void>;

  /** Upserts several dimensions in one transaction (e.g. a dimension plus templates updated by a key rename).
   *  Drops record values of removed attributes / list item fields (see normalizeValues). */
  saveDimensions(dims: Dimension[], ctx: ChangeContext): Promise<void>;
  deleteDimension(id: string, ctx: ChangeContext): Promise<void>; // also deletes its records

  /** Upsert. Sets createdAt/By and updatedAt/By. Does nothing (and logs nothing) if no value changed. */
  saveRecord(rec: DataRecord, ctx: ChangeContext): Promise<DataRecord>;
  deleteRecord(id: string, ctx: ChangeContext): Promise<void>;

  /** Users (not part of AppData: import and reset leave them alone). */
  loadUsers(): Promise<User[]>;
  /** Upsert; checks validateUserChange. Needs the manageUsers permission. */
  saveUser(user: User, ctx: ChangeContext): Promise<void>;
  deleteUser(id: string, ctx: ChangeContext): Promise<void>;
}

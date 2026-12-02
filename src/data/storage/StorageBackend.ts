import type { AuditEntry } from '../../domain/audit';
import type { AppData } from '../../domain/types';
import type { User } from '../../domain/users';

/**
 * Where a browser-side repository keeps its state: just storage, no rules. StoredRepository (storedRepository.ts)
 * does everything else on top of it (permissions, audit log entries, seeding the demo), so a new place to store data
 * in the browser only needs these four methods. See backends.ts for how one is chosen.
 *
 * Not for a server: a real backend database replaces the whole MasterDataRepository instead (the server applies the
 * rules and takes the user from its session), see backends.ts.
 */
export interface StorageBackend {
  /** The data and configuration, or null when nothing is stored yet (the repository then stores the demo). */
  readData(): Promise<AppData | null>;
  /** The users, or null when none are stored yet (the repository then uses the default users). */
  readUsers(): Promise<User[] | null>;
  /** The audit log, newest first. A backend may keep only the newest entries if its space is limited. */
  readLog(): Promise<AuditEntry[]>;
  /**
   * Writes a change as one unit: everything or, if any part fails (e.g. the storage is full), nothing; then the error
   * is rethrown. `logEntries` are added to the log as the newest, in the given order (the first one is the newest).
   */
  commit(change: { data?: AppData; users?: User[]; logEntries?: AuditEntry[] }): Promise<void>;
}

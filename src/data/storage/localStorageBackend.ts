import type { AuditEntry } from '../../domain/audit';
import type { AppData } from '../../domain/types';
import type { User } from '../../domain/users';
import type { StorageBackend } from './StorageBackend';

const DATA_KEY = 'dimensio.v1';
const LOG_KEY = 'dimensio.log.v1';
const USERS_KEY = 'dimensio.users.v1';
/** localStorage holds ~5 M characters per site, for everything: keep the newest log entries only. */
const MAX_LOG_ENTRIES = 5000;

/**
 * The browser's localStorage: simple and synchronous, but limited to ~5 M characters in all (about the size of two
 * dimensions with 5,000 records each). Values are stored as JSON under the keys above.
 */
export class LocalStorageBackend implements StorageBackend {
  async readData() {
    return parse<AppData>(DATA_KEY);
  }

  async readUsers() {
    return parse<User[]>(USERS_KEY);
  }

  async readLog() {
    return parse<AuditEntry[]>(LOG_KEY) ?? [];
  }

  /** localStorage has no transactions: if a write fails, the keys already written are put back. */
  async commit({ data, users, logEntries = [] }: { data?: AppData; users?: User[]; logEntries?: AuditEntry[] }) {
    // serialize everything first, so a failure there writes nothing
    const writes: [string, string][] = [];
    if (data) writes.push([DATA_KEY, JSON.stringify(data)]);
    if (users) writes.push([USERS_KEY, JSON.stringify(users)]);
    if (logEntries.length) writes.push([LOG_KEY, JSON.stringify([...logEntries, ...(await this.readLog())].slice(0, MAX_LOG_ENTRIES))]);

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
}

function parse<T>(key: string): T | null {
  const raw = localStorage.getItem(key);
  return raw === null ? null : (JSON.parse(raw) as T);
}

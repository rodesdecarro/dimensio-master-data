import type { AuditEntry } from '../../domain/audit';
import type { AppData } from '../../domain/types';
import type { User } from '../../domain/users';
import type { StorageBackend } from './StorageBackend';

const DB_NAME = 'dimensio';
const DB_VERSION = 1;
/** key → value: 'data' (AppData) and 'users' (User[]) */
const STATE = 'state';
/** one row per log entry, keyed by an increasing number (oldest first) */
const LOG = 'log';

/**
 * The browser's IndexedDB: a database in the browser with room for hundreds of MB, so big dimensions fit and the
 * whole log is kept. Objects are stored as they are (no JSON), and each commit is one transaction, so a change and
 * its log entries are written together or not at all.
 */
export class IndexedDbBackend implements StorageBackend {
  private db: Promise<IDBDatabase> | undefined;

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        // version 1: create the stores; later versions add their changes here, after checking req.oldVersion
        req.result.createObjectStore(STATE);
        req.result.createObjectStore(LOG, { autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open the IndexedDB database'));
      req.onblocked = () => reject(new Error('The database is in use by an older version of Dimensio in another tab: close that tab and reload.'));
    });
    return this.db;
  }

  private async get<T>(key: string): Promise<T | null> {
    const db = await this.open();
    const value = await request<T | undefined>(db.transaction(STATE).objectStore(STATE).get(key));
    return value ?? null;
  }

  readData() {
    return this.get<AppData>('data');
  }

  readUsers() {
    return this.get<User[]>('users');
  }

  async readLog() {
    const db = await this.open();
    const oldestFirst = await request<AuditEntry[]>(db.transaction(LOG).objectStore(LOG).getAll());
    return oldestFirst.reverse();
  }

  async commit({ data, users, logEntries = [] }: { data?: AppData; users?: User[]; logEntries?: AuditEntry[] }) {
    const db = await this.open();
    const tx = db.transaction([STATE, LOG], 'readwrite');
    const state = tx.objectStore(STATE);
    if (data) state.put(data, 'data');
    if (users) state.put(users, 'users');
    // the log is read newest first (reversed): add the given entries last to first, so the first one ends up newest
    for (const entry of [...logEntries].reverse()) tx.objectStore(LOG).add(entry);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Could not save to the IndexedDB database'));
      tx.onabort = () => reject(tx.error ?? new Error('Saving to the IndexedDB database was aborted'));
    });
  }
}

function request<T>(req: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

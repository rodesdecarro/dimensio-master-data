import type { AuditEntry } from '../../domain/audit';
import type { AppData } from '../../domain/types';
import type { User } from '../../domain/users';
import type { StorageBackend } from './StorageBackend';

/**
 * Keeps everything in memory, lost on reload: for unit tests, and a reference for what a backend must do.
 * Stored values are copies, like a real storage, so later edits to the caller's objects don't leak in.
 */
export class MemoryBackend implements StorageBackend {
  private data: AppData | null = null;
  private users: User[] | null = null;
  private log: AuditEntry[] = [];

  constructor(initial: { data?: AppData; users?: User[] } = {}) {
    if (initial.data) this.data = structuredClone(initial.data);
    if (initial.users) this.users = structuredClone(initial.users);
  }

  async readData() {
    return structuredClone(this.data);
  }

  async readUsers() {
    return structuredClone(this.users);
  }

  async readLog() {
    return structuredClone(this.log);
  }

  async commit({ data, users, logEntries = [] }: { data?: AppData; users?: User[]; logEntries?: AuditEntry[] }) {
    // nothing here can fail halfway: copy first, then assign
    const next = { data: data && structuredClone(data), users: users && structuredClone(users), log: [...structuredClone(logEntries), ...this.log] };
    if (next.data) this.data = next.data;
    if (next.users) this.users = next.users;
    this.log = next.log;
  }
}

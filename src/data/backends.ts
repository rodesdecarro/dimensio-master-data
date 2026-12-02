import type { MasterDataRepository } from './repository';
import { IndexedDbBackend } from './storage/indexedDbBackend';
import { LocalStorageBackend } from './storage/localStorageBackend';
import { StoredRepository } from './storedRepository';

/**
 * Where the app keeps its data, chosen with VITE_STORAGE in .env (see config.ts). To add an option, add an entry here:
 *
 * - Another place in the browser (e.g. the Origin Private File System): implement StorageBackend (storage/*.ts,
 *   four methods: read data, users and log; commit a change atomically) and wrap it in a StoredRepository, which
 *   applies the rules (permissions, audit log, demo on first use).
 * - A real database behind a server: implement MasterDataRepository as an API client (e.g. `HttpRepository` calling
 *   `fetch`), and register it as `api: () => new HttpRepository(import.meta.env.VITE_API_URL)`. The server then
 *   applies the rules itself, reusing src/domain (validation, audit, permissions), takes the user from its session,
 *   and writes each change and its log entry in one transaction.
 */
export const STORAGE_OPTIONS = {
  /** The browser's localStorage: ~5 M characters in all, keeps the newest 5,000 log entries. Enough for the demo. */
  localStorage: () => new StoredRepository(new LocalStorageBackend()),
  /** The browser's IndexedDB: hundreds of MB, keeps the whole log. For real-sized data. */
  indexedDB: () => new StoredRepository(new IndexedDbBackend()),
} satisfies Record<string, () => MasterDataRepository>;

export type StorageOption = keyof typeof STORAGE_OPTIONS;

export function createRepository(option: string): MasterDataRepository {
  if (!Object.hasOwn(STORAGE_OPTIONS, option))
    throw new Error(`Unknown storage "${option}" (VITE_STORAGE in .env). Use one of: ${Object.keys(STORAGE_OPTIONS).join(', ')}.`);
  return STORAGE_OPTIONS[option as StorageOption]();
}

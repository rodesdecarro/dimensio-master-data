/**
 * Settings read from the .env files when the app is built or the dev server starts (Vite exposes VITE_* variables).
 * Edit .env to change them for everyone, or create .env.local (not committed) to change them on your machine only;
 * an environment variable set when running Vite wins over both. Restart the dev server after a change.
 */

/** Where the data is kept: an option of STORAGE_OPTIONS in data/backends.ts. */
export const STORAGE = import.meta.env.VITE_STORAGE || 'indexedDB';

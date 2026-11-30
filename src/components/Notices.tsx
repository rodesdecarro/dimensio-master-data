import { useSyncExternalStore } from 'react';

/**
 * Error messages shown in the corner of the screen. Anything that fails without its own handling ends up here:
 * the global handlers below catch failed promises (e.g. a save the repository refused) and uncaught errors,
 * so nothing fails silently. Code that shows an error itself (e.g. inline in a form) just catches it.
 */

interface Notice {
  id: number;
  message: string;
}

let notices: Notice[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const AUTO_HIDE_MS = 15000;

export function showError(message: string) {
  // the same message again (e.g. a repeated click) is shown once: it moves to the end and stays another full
  // AUTO_HIDE_MS (the new id makes the old timer's dismiss a no-op)
  const id = nextId++;
  notices = [...notices.filter((n) => n.message !== message), { id, message }];
  emit();
  setTimeout(() => dismiss(id), AUTO_HIDE_MS);
}

/** The notices currently shown (oldest first). */
export function currentNotices(): readonly Notice[] {
  return notices;
}

export function dismiss(id: number) {
  notices = notices.filter((n) => n.id !== id);
  emit();
}

/** Readable text for anything that can be thrown. */
export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message || e.name;
  if (typeof e === 'string') return e;
  return 'Unknown error';
}

/** Routes failed promises and uncaught errors to showError. Call once at startup; returns a function that removes the handlers. */
export function installGlobalErrorHandlers(): () => void {
  const onRejection = (e: PromiseRejectionEvent) => {
    e.preventDefault(); // shown to the user instead of only in the console
    console.error(e.reason);
    showError(errorMessage(e.reason));
  };
  const onError = (e: ErrorEvent) => showError(e.error ? errorMessage(e.error) : e.message);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('error', onError);
  return () => {
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('error', onError);
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function Notices() {
  const list = useSyncExternalStore(subscribe, () => notices);
  if (list.length === 0) return null;
  return (
    <div className="notices" role="alert" aria-live="assertive">
      {list.map((n) => (
        <div key={n.id} className="notice error">
          <span className="notice-text">⚠ {n.message}</span>
          <button type="button" className="icon" title="Dismiss" aria-label="Dismiss" onClick={() => dismiss(n.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

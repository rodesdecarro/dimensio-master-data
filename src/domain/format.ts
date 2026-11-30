/** A stored ISO timestamp as local date and time, e.g. "30 Nov 2026, 14:05:09" (the log, record history, created/updated). */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
}

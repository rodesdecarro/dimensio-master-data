import type { AppData } from '../domain/types';

/** Saves the data as a JSON file named masterdata-YYYY-MM-DD.json (Export JSON). */
export function downloadJson(data: AppData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `masterdata-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Reads an exported file (Import JSON). Throws with a readable message if it isn't one. */
export function parseDataFile(text: string): AppData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const d = parsed as Partial<AppData> | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.dimensions) || !Array.isArray(d.records))
    throw new Error('Expected an export of this app: { dimensions: [], records: [] }.');
  return d as AppData;
}

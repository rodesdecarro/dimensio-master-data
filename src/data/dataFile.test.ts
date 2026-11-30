import { describe, expect, it } from 'vitest';
import { parseDataFile } from './dataFile';

describe('importing a data file', () => {
  it('accepts an export of this app', () => {
    const data = parseDataFile(JSON.stringify({ dimensions: [], records: [] }));
    expect(data).toEqual({ dimensions: [], records: [] });
  });

  it('rejects anything else with a readable message', () => {
    expect(() => parseDataFile('{ not json')).toThrow('not valid JSON');
    expect(() => parseDataFile('null')).toThrow('Expected an export of this app');
    expect(() => parseDataFile('[]')).toThrow('Expected an export of this app');
    expect(() => parseDataFile(JSON.stringify({ dimensions: [] }))).toThrow('Expected an export of this app');
  });
});

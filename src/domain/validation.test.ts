import { describe, expect, it } from 'vitest';
import { dataset, date, dimension, record } from '../test/builders';
import { validateDimension } from './integrity';
import { validateRecord } from './validation';

describe('dates', () => {
  const dim = dimension('Event', [date('When')]);
  const data = dataset([dim], []);
  const check = (When: string) => validateRecord(dim, { When }, data).When;

  it('accepts real dates, including 29 February in a leap year', () => {
    expect(check('2024-02-29')).toBeUndefined();
    expect(check('2026-12-31')).toBeUndefined();
  });

  it("rejects dates that don't exist instead of rolling them into the next month", () => {
    for (const d of ['2024-02-31', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-10']) expect(check(d), d).toBe('Must be a valid date');
  });

  it('rejects impossible min / max dates in the configuration', () => {
    const bad = dimension('Event', [date('When', { constraints: { minDate: '2026-02-30' } })]);
    expect(validateDimension(bad, dataset([bad], [record(bad, 'e1', {})])).errors).toEqual([expect.stringContaining('min date is not a valid date')]);
  });
});

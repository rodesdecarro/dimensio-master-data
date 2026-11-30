import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentNotices, dismiss, showError } from './Notices';

describe('error notices', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    for (const n of currentNotices()) dismiss(n.id);
    vi.useRealTimers();
  });

  it('hide themselves after 15 s', () => {
    showError('Failed');
    vi.advanceTimersByTime(14_000);
    expect(currentNotices().map((n) => n.message)).toEqual(['Failed']);
    vi.advanceTimersByTime(2_000);
    expect(currentNotices()).toEqual([]);
  });

  it('the same error again is shown once, but stays a full 15 s from its last occurrence', () => {
    showError('Not allowed');
    vi.advanceTimersByTime(10_000);
    showError('Not allowed');
    expect(currentNotices().length).toBe(1);
    vi.advanceTimersByTime(10_000); // 20 s after the first, 10 s after the second
    expect(currentNotices().map((n) => n.message)).toEqual(['Not allowed']);
    vi.advanceTimersByTime(6_000);
    expect(currentNotices()).toEqual([]);
  });
});

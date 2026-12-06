import { describe, expect, it } from 'vitest';
import { dayAfter } from './date';

describe('dayAfter', () => {
  it('steps one day', () => {
    expect(dayAfter('2026-12-06')).toBe('2026-12-07');
  });

  it('rolls over a month, a leap day and a year', () => {
    expect(dayAfter('2026-11-30')).toBe('2026-12-01');
    expect(dayAfter('2028-02-28')).toBe('2028-02-29');
    expect(dayAfter('2026-12-31')).toBe('2027-01-01');
  });
});

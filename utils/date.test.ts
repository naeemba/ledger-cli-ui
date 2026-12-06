import { describe, expect, it } from 'vitest';
import { dayAfter, monthsBackStart } from './date';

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

describe('monthsBackStart', () => {
  it('starts count - 1 months back, across a year', () => {
    expect(monthsBackStart(36, new Date(2026, 11, 6))).toEqual(
      new Date(2024, 0, 1)
    );
    expect(monthsBackStart(1, new Date(2026, 11, 6))).toEqual(
      new Date(2026, 11, 1)
    );
  });
});

import { describe, expect, it } from 'vitest';
import { transactionsDateUrlPattern } from './transactionsDateUrlPattern';

describe('transactionsDateUrlPattern', () => {
  it('keeps the placeholders DateFilter replaces', () => {
    expect(
      transactionsDateUrlPattern('')
        .replace('{from}', '2026-11-01')
        .replace('{to}', '2026-11-30')
    ).toBe('/transactions?start=2026-11-01&end=2026-11-30');
  });

  it('keeps the other filters and drops the old range', () => {
    expect(
      transactionsDateUrlPattern('payee=Cafe&start=2026-01-01&end=2026-01-31')
    ).toBe('/transactions?payee=Cafe&start={from}&end={to}');
  });
});

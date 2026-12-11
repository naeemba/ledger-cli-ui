import { describe, it, expect } from 'vitest';
import { isSafeLedgerArg } from './isSafeLedgerArg';

describe('isSafeLedgerArg', () => {
  it('accepts ordinary account paths and currencies', () => {
    expect(isSafeLedgerArg('Assets:Cash')).toBe(true);
    expect(isSafeLedgerArg('Liabilities:Credit Card')).toBe(true);
    expect(isSafeLedgerArg('USD')).toBe(true);
  });

  it('rejects empty / whitespace-only values', () => {
    expect(isSafeLedgerArg('')).toBe(false);
    expect(isSafeLedgerArg('   ')).toBe(false);
  });

  it('rejects values that begin with a dash (argv flag smuggling)', () => {
    expect(isSafeLedgerArg('-X')).toBe(false);
    expect(isSafeLedgerArg('--init-file=/etc/passwd')).toBe(false);
    expect(isSafeLedgerArg('  --collapse')).toBe(false);
  });
});

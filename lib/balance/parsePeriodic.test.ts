import { describe, it, expect } from 'vitest';
import {
  parsePeriodicBalanceRows,
  periodicBalanceArgs,
  extractPeriodicTotal,
} from './parsePeriodic';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('parsePeriodicBalanceRows', () => {
  it('returns an empty array for empty input', () => {
    expect(parsePeriodicBalanceRows('')).toEqual([]);
  });

  it('parses per-account rows and skips the total chunk (line=0)', () => {
    const stdout =
      'NNNExpenses:Food|USD 120.50|USD 120.50\n' +
      'NNNExpenses:Rent|USD 1500.00|USD 1620.50\n' +
      'NNN|0|USD 1620.50\n';
    expect(parsePeriodicBalanceRows(stdout)).toEqual([
      { account: 'Expenses:Food', amount: 'USD 120.50' },
      { account: 'Expenses:Rent', amount: 'USD 1500.00' },
    ]);
  });
});

describe('extractPeriodicTotal', () => {
  it('returns empty for empty input', () => {
    expect(extractPeriodicTotal('')).toBe('');
  });

  it('returns the running-total field of the chunk where line is "0"', () => {
    const stdout =
      'NNNExpenses:Food|USD 120.50|USD 120.50\n' + 'NNN|0|USD 120.50\n';
    expect(extractPeriodicTotal(stdout)).toBe('USD 120.50');
  });
});

describe('periodicBalanceArgs', () => {
  // The range converts at the end of its To day: the rate fetched that
  // evening counts, the 2027/01/01 one, dated where -e points, does not.
  const JOURNAL = `P 2026/01/01 EUR 1.10 USD
P 2026/12/31 18:00:00 EUR 1.20 USD
P 2027/01/01 EUR 2 USD

2026/11/30 before
    Expenses:Food   USD 99
    Assets:Cash

2026/12/01 first day
    Expenses:Food   USD 5
    Assets:Cash

2026/12/31 last day
    Expenses:Rent   EUR 10
    Assets:Cash

2027/01/01 after
    Expenses:Food   USD 99
    Assets:Cash
`;

  it('counts the first and the last day of the range', async () => {
    const stdout = await withLedgerJournal(JOURNAL, (run) =>
      run(periodicBalanceArgs('USD', '2026-12-01', '2026-12-31'))
    );
    expect(parsePeriodicBalanceRows(stdout)).toEqual([
      { account: 'Expenses:Food', amount: 'USD 5' },
      { account: 'Expenses:Rent', amount: 'USD 12' },
    ]);
    expect(extractPeriodicTotal(stdout)).toBe('USD 17');
  });
});

import { describe, it, expect } from 'vitest';
import { cashFlowArgs, parseMonthlyTotals } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('parseMonthlyTotals', () => {
  it('returns an empty map for empty input', () => {
    expect(parseMonthlyTotals('')).toEqual(new Map());
  });

  it('sums amounts across accounts within the same month', () => {
    const stdout =
      'NNN2024-01-31|Expenses:Food|USD 100.00\n' +
      'NNN2024-01-31|Expenses:Rent|USD 900.00\n' +
      'NNN2024-02-29|Expenses:Food|USD 120.00\n';
    expect(parseMonthlyTotals(stdout)).toEqual(
      new Map([
        ['2024-01-31', 1000],
        ['2024-02-29', 120],
      ])
    );
  });

  it('skips synthetic `<Adjustment>` / `<Revalued>` rows injected by -X', () => {
    const stdout =
      'NNN2024-01-31|Expenses:Food|USD 100.00\n' +
      'NNN2024-01-31|<Adjustment>|USD 50.00\n' +
      'NNN2024-01-31|<Revalued>|USD 25.00\n';
    expect(parseMonthlyTotals(stdout)).toEqual(new Map([['2024-01-31', 100]]));
  });

  it('sums suffix-rendered and symbol-prefixed commodity amounts', () => {
    const stdout =
      'NNN2024-01-31|Expenses:Crypto|0.5 BTC\n' +
      'NNN2024-01-31|Expenses:Crypto|1.5 BTC\n' +
      'NNN2024-02-29|Expenses:Cash|$100.00\n';
    expect(parseMonthlyTotals(stdout)).toEqual(
      new Map([
        ['2024-01-31', 2],
        ['2024-02-29', 100],
      ])
    );
  });

  it('skips rows with a missing date or amount', () => {
    const stdout =
      'NNN2024-01-31|Expenses:Food|USD 100.00\n' + 'NNN|Expenses:Food|\n';
    expect(parseMonthlyTotals(stdout)).toEqual(new Map([['2024-01-31', 100]]));
  });
});

// "Today" is 2026/12/06: the 36-month window runs 2024/01 through 2026/12.
const NOW = new Date(2026, 11, 6);

const JOURNAL = `P 2026/01/01 EUR 1.10 USD

2023/12/31 before the window
    Expenses:Food   USD 99
    Assets:Cash

2024/01/01 first day of the window
    Expenses:Food   USD 10
    Assets:Cash

2026/11/30 last month
    Expenses:Food   USD 5
    Assets:Cash

2026/12/06 today
    Expenses:Food   USD 26.98
    Assets:Cash

2026/12/06 today, another currency
    Expenses:Rent   EUR 10
    Assets:Cash

2027/01/15 post-dated, not lived yet
    Expenses:Rent   USD 900
    Assets:Cash

2026/12/01 salary
    Assets:Cash     USD 1000
    Income:Salary
`;

describe('cashFlowArgs', () => {
  it('includes the current month, stops 36 months back, skips post-dated', async () => {
    const months = await withLedgerJournal(JOURNAL, async (run) =>
      parseMonthlyTotals(
        await run(cashFlowArgs('^Expenses', 'USD', false, NOW))
      )
    );
    expect([...months.keys()]).toEqual([
      '2024/01/01',
      '2026/11/01',
      '2026/12/01',
    ]);
    // USD 26.98 + EUR 10 at 1.10, converted by ledger.
    expect(months.get('2026/12/01')).toBeCloseTo(37.98);
  });

  it('shows income of the current month as a positive number', async () => {
    const months = await withLedgerJournal(JOURNAL, async (run) =>
      parseMonthlyTotals(await run(cashFlowArgs('^Income', 'USD', true, NOW)))
    );
    expect(months.get('2026/12/01')).toBe(1000);
  });
});

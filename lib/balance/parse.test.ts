import { describe, it, expect } from 'vitest';
import { balanceArgs, parseBalanceRows } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('parseBalanceRows', () => {
  it('returns an empty array for empty input', () => {
    expect(parseBalanceRows('')).toEqual([]);
  });

  it('parses one row per non-empty line', () => {
    const stdout = `Assets:Checking|1,234.50
Assets:Brokerage|5,000.00
Liabilities:Card|-200.00
`;
    expect(parseBalanceRows(stdout)).toEqual([
      { account: 'Assets:Checking', amount: '1,234.50' },
      { account: 'Assets:Brokerage', amount: '5,000.00' },
      { account: 'Liabilities:Card', amount: '-200.00' },
    ]);
  });

  it('treats a leading blank account as the Total row', () => {
    const stdout = `Assets:Checking|1,234.50
|6,034.50
`;
    expect(parseBalanceRows(stdout)).toEqual([
      { account: 'Assets:Checking', amount: '1,234.50' },
      { account: 'Total', amount: '6,034.50' },
    ]);
  });

  it('ignores lines without a pipe', () => {
    const stdout = `Assets:Checking|1,234.50
junk-no-pipe
Assets:Brokerage|5,000.00
`;
    expect(parseBalanceRows(stdout)).toEqual([
      { account: 'Assets:Checking', amount: '1,234.50' },
      { account: 'Assets:Brokerage', amount: '5,000.00' },
    ]);
  });
});

describe('balanceArgs', () => {
  // The 2027/01/01 price is dated the day after `end`, where -e points: the
  // balance must still be valued at the rate of its last day (USD11, not
  // USD20; ledger prints a commodity it only met in a price with no space).
  const JOURNAL = `P 2026/01/01 EUR USD 1.10
P 2027/01/01 EUR USD 2

2026/12/31 last day
    Assets:Cash   EUR 10
    Equity:Opening

2027/01/01 after
    Assets:Cash   EUR 99
    Equity:Opening
`;

  it('counts the end date and values it on that day', async () => {
    const stdout = await withLedgerJournal(JOURNAL, (run) =>
      run(balanceArgs('USD', undefined, '2026-12-31'))
    );
    expect(parseBalanceRows(stdout)).toEqual([
      { account: 'Assets:Cash', amount: 'USD11' },
    ]);
  });
});

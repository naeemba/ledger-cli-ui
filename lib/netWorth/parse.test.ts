import { describe, it, expect } from 'vitest';
import { netWorthRegisterArguments, parseNetWorthRows } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('parseNetWorthRows', () => {
  it('returns an empty array for empty input', () => {
    expect(parseNetWorthRows('')).toEqual([]);
  });

  it('parses one row per non-empty NNN-split chunk', () => {
    const stdout = 'NNN2024-01-31|USD 12,000.00\nNNN2024-02-29|USD 12,500.00\n';
    expect(parseNetWorthRows(stdout)).toEqual([
      { date: '2024-01-31', value: 12000, amount: 'USD 12,000.00' },
      { date: '2024-02-29', value: 12500, amount: 'USD 12,500.00' },
    ]);
  });

  it('handles bare numeric amounts (no currency prefix)', () => {
    const stdout = 'NNN2024-01-31|12,000.00\n';
    expect(parseNetWorthRows(stdout)).toEqual([
      { date: '2024-01-31', value: 12000, amount: '12,000.00' },
    ]);
  });

  it('gives one closing total per month from a real multi-commodity register', async () => {
    // January closes at 100 KIRT x $2 + 50 DAI = $250. February revalues KIRT
    // to $3 and posts to three accounts, so ledger prints four rows for it:
    // 110 KIRT x $3 + 30 DAI - $30 = $330. May's postings net to zero, and its
    // only change is KIRT at $5: 110 x $5 + 0 DAI - $0 = $550.
    const journal = `P 2024/01/01 KIRT $2
P 2024/01/01 DAI $1
P 2024/02/01 KIRT $3
P 2024/05/02 KIRT $5

2024/01/05 Opening
    Assets:Bank          100 KIRT
    Assets:Wallet        50 DAI
    Equity:Opening

2024/02/03 Swap
    Assets:Bank          10 KIRT
    Assets:Wallet        -20 DAI
    Income:Misc

2024/02/10 Card
    Liabilities:Card     $-30
    Expenses:Food

2024/05/20 Pay card
    Liabilities:Card     $30
    Assets:Wallet        -30 DAI
`;
    const stdout = await withLedgerJournal(journal, (run) =>
      run(netWorthRegisterArguments('$'))
    );
    expect(parseNetWorthRows(stdout)).toEqual([
      { date: '2024/01/01', value: 250, amount: '$250' },
      { date: '2024/02/01', value: 330, amount: '$330' },
      { date: '2024/05/01', value: 550, amount: '$550' },
    ]);
  });

  it('windows the rows without restarting the running total', async () => {
    const journal = `2024/01/05 Opening
    Assets:Bank          $100
    Equity:Opening

2024/02/03 Pay
    Assets:Bank          $20
    Income:Salary
`;
    const stdout = await withLedgerJournal(journal, (run) =>
      run(netWorthRegisterArguments('$', '2024-02-01'))
    );
    expect(parseNetWorthRows(stdout)).toEqual([
      { date: '2024/02/01', value: 120, amount: '$120' },
    ]);
  });
});

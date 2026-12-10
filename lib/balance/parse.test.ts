import { describe, it, expect } from 'vitest';
import { balanceArgs, parseBalanceRows } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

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

  it('keeps the other commodities of a balance on the row they belong to', async () => {
    // No prices: AU$ cannot become USD, so ledger prints it on a line of its
    // own, with no `|`, under the converted part of the total.
    const stdout = await withLedgerJournal(SEVERAL_COMMODITIES_JOURNAL, (run) =>
      run([
        'balance',
        '--no-total',
        '-X',
        'USD',
        '--limit',
        'commodity == "USD" or commodity == "AU$"',
        '--format',
        '%A|%T\n',
      ])
    );
    expect(parseBalanceRows(stdout)).toEqual([
      // ledger orders them by commodity, not base first.
      { account: 'Assets:Bank', amount: '300 AU$', otherAmounts: ['1000 USD'] },
      {
        account: 'Equity:Opening',
        amount: '-300 AU$',
        otherAmounts: ['-1000 USD'],
      },
    ]);
  });

  it('drops a line that continues no row', () => {
    expect(
      parseBalanceRows('junk-no-pipe\nAssets:Checking|1,234.50\n')
    ).toEqual([{ account: 'Assets:Checking', amount: '1,234.50' }]);
  });
});

describe('balanceArgs', () => {
  // Valued at the end of `end`: the rate fetched that evening counts (USD12),
  // the 2027/01/01 one, dated where -e points, does not (USD20). ledger
  // prints a commodity it only met in a price with no space.
  const JOURNAL = `P 2026/01/01 EUR USD 1.10
P 2026/12/31 18:00:00 EUR USD 1.20
P 2027/01/01 EUR USD 2

2026/12/31 last day
    Assets:Cash   EUR 10
    Equity:Opening

2027/01/01 after
    Assets:Cash   EUR 99
    Equity:Opening
`;

  it('counts the end date and values it at the end of that day', async () => {
    const stdout = await withLedgerJournal(JOURNAL, (run) =>
      run(balanceArgs('USD', undefined, '2026-12-31'))
    );
    expect(parseBalanceRows(stdout)).toEqual([
      { account: 'Assets:Cash', amount: 'USD12', inBaseCurrency: true },
    ]);
  });

  it('runs with a base currency that holds a quote', async () => {
    const stdout = await withLedgerJournal(JOURNAL, (run) =>
      run(balanceArgs('U"SD', undefined, '2026-12-31'))
    );
    expect(parseBalanceRows(stdout)).toEqual([
      { account: 'Assets:Cash', amount: 'EUR 10', inBaseCurrency: false },
    ]);
  });
});

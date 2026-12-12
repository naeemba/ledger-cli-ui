import { describe, it, expect } from 'vitest';
import { balanceCsv, balanceExportArgs } from './csv';
import { parseBalanceRows, rowAmounts } from './parse';
import { BALANCE_JOURNAL as JOURNAL } from '@/lib/test-utils/balanceJournal';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { csvAmounts, ledgerTotals } from '@/lib/test-utils/ledgerTotals';

const exportOf = (start?: string, end?: string) =>
  withLedgerJournal(JOURNAL, (run) =>
    run(balanceExportArgs('KIRT', start, end))
  ).then(balanceCsv);

describe('balance CSV export', () => {
  it('writes one row per account and commodity, the amount a plain number', async () => {
    expect(await exportOf(undefined, '2026-01-31')).toBe(
      'account,amount,currency\n' +
        'Assets:Bank,5,1INCH\n' +
        'Assets:Broker,8,AAPL\n' +
        'Assets:Bank,300,AU$\n' +
        'Assets:Broker,5,BTC\n' +
        'Assets:Wallet,2,BTC\n' +
        'Assets:Bank,500,EUR\n' +
        'Assets:Bank,1213118,KIRT\n' +
        'Liabilities:Card,-48125,KIRT\n'
    );
  });

  it('counts the From and the To day only, valued at the end of the To day', async () => {
    expect(await exportOf('2026-01-02', '2026-01-02')).toBe(
      'account,amount,currency\nAssets:Bank,-5,KIRT\n'
    );
    expect(await exportOf('2026-01-03', '2026-02-01')).toBe(
      'account,amount,currency\nAssets:Bank,5,1INCH\nAssets:Broker,8,AAPL\nAssets:Broker,5,BTC\nLiabilities:Card,-52000,KIRT\n'
    );
  });

  // The Balance page's own command; its total is the footer row.
  it('adds up, per commodity, to the total the Balance page shows', async () => {
    const page = await withLedgerJournal(JOURNAL, (run) =>
      run([
        'balance',
        'Assets',
        'Liabilities',
        '-X',
        'KIRT',
        '--format',
        '%A|%T\n',
      ])
    ).then(parseBalanceRows);
    const total = page.find((row) => row.account === 'Total');
    const csvTotals = await ledgerTotals(csvAmounts(await exportOf()));
    expect(csvTotals).toContain('5 1INCH');
    expect(csvTotals).toEqual(rowAmounts(total!));
  });
});

describe('balanceExportArgs', () => {
  // Valued at the end of `end`: the rate fetched that evening counts (USD12),
  // the 2027/01/01 one, dated where -e points, does not (USD20). ledger
  // prints a commodity it only met in a price with no space.
  const PRICED = `P 2026/01/01 EUR USD 1.10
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
    const stdout = await withLedgerJournal(PRICED, (run) =>
      run(balanceExportArgs('USD', undefined, '2026-12-31'))
    );
    expect(balanceCsv(stdout)).toBe(
      'account,amount,currency\nAssets:Cash,12,USD\n'
    );
  });

  it('runs with a base currency that holds a quote', async () => {
    const stdout = await withLedgerJournal(PRICED, (run) =>
      run(balanceExportArgs('U"SD', undefined, '2026-12-31'))
    );
    expect(balanceCsv(stdout)).toBe(
      'account,amount,currency\nAssets:Cash,10,EUR\n'
    );
  });
});

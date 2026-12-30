import { describe, it, expect } from 'vitest';
import { payeesCsv } from './csv';
import { payeeByCommodityArgs, payeePageRows } from './parse';
import { rowAmounts } from '@/lib/balance/parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { csvAmounts, ledgerTotals } from '@/lib/test-utils/ledgerTotals';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

// USD converts to KIRT; EUR and AUD (typed for AU$) have no price.
const JOURNAL = `P 2026/01/01 00:00:00 USD 1203.123 KIRT
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Claude subscription, paid by Bashir
    Expenses:Software      60 USD
    Assets:Bank

2026-01-04 Dinner
    Expenses:Food          10 USD
    Expenses:Food           4 EUR
    Expenses:Fun           30 AUD
    Assets:Bank

2026-01-05 Lunch
    Expenses:Food          -2 EUR
    Assets:Bank

2026-01-06 Exchange
    Expenses:Fees          20 USD
    Expenses:Fees          -3 USDT
    Assets:Bank
`;

const exportOf = (journal: string, start?: string, end?: string) =>
  withLedgerJournal(journal, (run) =>
    run(payeeByCommodityArgs('KIRT', start, end))
  ).then(payeesCsv);

describe('payee CSV export', () => {
  // Dinner's 30 AUD is ledger's AU$, its 4 EUR has no price either, and
  // Lunch's 5 Kirt is KIRT; Lunch's EUR and Exchange's USDT are refunds.
  it('writes one row per payee and commodity, the amount a plain number', async () => {
    expect(await exportOf(JOURNAL, '2026-01-01', '2026-01-31')).toBe(
      'payee,amount,currency\n' +
        'Dinner,30,AU$\n' +
        'Dinner,4,EUR\n' +
        'Lunch,-2,EUR\n' +
        '"Claude subscription, paid by Bashir",72187,KIRT\n' +
        'Exchange,24062,KIRT\n' +
        'Dinner,12031,KIRT\n' +
        'Lunch,5,KIRT\n' +
        'Exchange,-3,USDT\n'
    );
  });

  it('leaves out a payee that only has refunds, as the page does', async () => {
    const refundOnly = `${JOURNAL}
2026-01-07 Return
    Expenses:Fees          -1 USDT
    Assets:Bank

2026-01-07 Coffee
    Expenses:Food           3 EUR
    Assets:Bank
`;
    expect(await exportOf(refundOnly, '2026-01-07', '2026-01-07')).toBe(
      'payee,amount,currency\nCoffee,3,EUR\n'
    );
  });

  // Ledger adds up each side: the page's amounts as it rendered them, and the
  // export's rows as quantity and commodity.
  it('adds up, per commodity, to what the Payees page counts', async () => {
    const page = await withLedgerJournal(JOURNAL, (run) =>
      payeePageRows(run, 'KIRT', '2026-01-01', '2026-01-31')
    );
    const csvRows = csvAmounts(
      await exportOf(JOURNAL, '2026-01-01', '2026-01-31')
    );
    const pageTotals = await ledgerTotals(page.flatMap(rowAmounts));
    expect(pageTotals).toContain('-3 USDT');
    expect(await ledgerTotals(csvRows)).toEqual(pageTotals);
  });

  // Dust's 0.000001 USD shows as nothing in KIRT: both print its digits.
  // Swap only gets back a commodity whose name starts with a digit.
  it('lists the same payees as the export for a remainder too small to show and a "1INCH" refund', async () => {
    const journal = `${JOURNAL}
2026-01-07 Dust
    Expenses:Fees     0.000001 USD
    Expenses:Fees            5 EUR
    Assets:Bank

2026-01-08 Swap
    Expenses:Fees           -5 "1INCH"
    Assets:Bank
`;
    const page = await withLedgerJournal(journal, (run) =>
      payeePageRows(run, 'KIRT', '2026-01-07', '2026-01-08')
    );
    expect(page.map((row) => [row.payee, ...rowAmounts(row)])).toEqual([
      ['Dust', '5 EUR', '0.00120312 KIRT'],
    ]);
    expect(await exportOf(journal, '2026-01-07', '2026-01-08')).toBe(
      'payee,amount,currency\n' + 'Dust,5,EUR\n' + 'Dust,0.00120312,KIRT\n'
    );
  });

  // At a price written this way ledger shows 40 KIRT as nothing at all, and
  // drops the payee without `--empty`.
  it('lists a payee whose whole spend is too small to show, as the page does', async () => {
    const journal = `commodity BTC
    format BTC 1.00
P 2026/07/01 KIRT BTC 0.000000000083333333333

2026/07/02 Tiny
    Expenses:Food       40 KIRT
    Assets:Bank

2026/07/03 Even
    Expenses:Food       40 KIRT
    Expenses:Fun       -40 KIRT
`;
    const [page, csv] = await withLedgerJournal(journal, (run) =>
      Promise.all([
        payeePageRows(run, 'BTC'),
        run(payeeByCommodityArgs('BTC')).then(payeesCsv),
      ])
    );
    expect(page.map((row) => [row.payee, ...rowAmounts(row)])).toEqual([
      ['Tiny', 'BTC 0.0000000033333333'],
    ]);
    expect(csv).toBe(
      'payee,amount,currency\n' + 'Tiny,0.0000000033333333,BTC\n'
    );
  });

  it('counts spending dated on the From and the To date only', async () => {
    expect(await exportOf(JOURNAL, '2026-01-02', '2026-01-03')).toBe(
      'payee,amount,currency\n' +
        '"Claude subscription, paid by Bashir",72187,KIRT\n' +
        'Lunch,5,KIRT\n'
    );
  });

  it('writes only the header for a range with no spending', async () => {
    expect(await exportOf(JOURNAL, '2027-01-01', '2027-01-31')).toBe(
      'payee,amount,currency\n'
    );
  });
});

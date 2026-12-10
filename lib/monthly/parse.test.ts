import { describe, it, expect } from 'vitest';
import { cashFlowRowsToCsv } from './csv';
import { loadCashFlow, type CashFlowRow } from './parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

// "Today" is 2026/12/06: the 36-month window runs 2024/01 through 2026/12.
const NOW = new Date(2026, 11, 6);

// The price-db is included first, as runLedger reads it before the journal:
// an alias must be declared before the journal names it.
const cashFlow = (journal: string, currency: string, priceDb?: string) =>
  withLedgerJournal(
    priceDb ? `include price-db.ledger\n${journal}` : journal,
    (run) => loadCashFlow(run, currency, NOW),
    priceDb ? { 'price-db.ledger': priceDb } : {}
  );

const byMonth = (rows: CashFlowRow[]) =>
  Object.fromEntries(rows.map(({ month, ...figures }) => [month, figures]));

const WINDOW_JOURNAL = `P 2026/01/01 EUR 1.10 USD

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

describe('loadCashFlow window', () => {
  it('includes the current month, stops 36 months back, skips post-dated', async () => {
    const rows = await cashFlow(WINDOW_JOURNAL, 'USD');
    expect(rows.map((row) => row.month)).toEqual([
      '2024-01-01',
      '2026-11-01',
      '2026-12-01',
    ]);
    // Income shown positive; EUR 10 at 1.10 converted and summed by ledger.
    expect(rows[2]).toEqual({
      month: '2026-12-01',
      income: { lines: ['USD 1000.00'], inBaseCurrency: true },
      expenses: { lines: ['USD 37.98'], inBaseCurrency: true },
      net: { lines: ['USD 962.02'], inBaseCurrency: true },
    });
  });
});

// The owner's layout: commodities and prices in price-db.ledger, KIRT the
// default with the alias Kirt, AU$ typed as AUD. AAA has no price and sorts
// before KIRT, so a reader that takes the first line takes AAA's.
const PRICE_DB = `commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD
commodity USD
commodity AAA

P 2026-01-01 USD 100 KIRT
P 2026-01-01 AU$ 60 KIRT
P 2026-02-15 USD 120 KIRT
P 2026-03-10 USD 150 KIRT
`;

const JOURNAL = `2026-01-05 Salary
    Assets:Bank      5000 Kirt
    Income:Salary

2026-01-10 Toys and food
    Expenses:Toys       3 AAA
    Expenses:Food    1200 KIRT
    Assets:Box         -3 AAA
    Assets:Bank

2026-02-03 Trip
    Expenses:Travel     10 AUD
    Expenses:Food        2 USD
    Assets:Bank

2026-02-20 Side gig
    Assets:Bank       100 USD
    Income:Gig

2026-03-05 Coffee
    Expenses:Food        1 USD
    Assets:Bank

2026-03-06 Odd job
    Assets:Bank       150 KIRT
    Income:Misc

2026-05-05 Lunch
    Expenses:Food       50 KIRT
    Assets:Bank
`;

describe('loadCashFlow with an unpriced commodity', () => {
  it('keeps every commodity, and lets ledger total each figure and the net', async () => {
    expect(byMonth(await cashFlow(JOURNAL, 'KIRT', PRICE_DB))).toEqual({
      // AAA has no price: each figure that holds it keeps it on its own line,
      // and the converted KIRT beside it is not read as the whole figure.
      '2026-01-01': {
        income: { lines: ['5000 KIRT'], inBaseCurrency: true },
        expenses: { lines: ['3 AAA', '1200 KIRT'], inBaseCurrency: false },
        net: { lines: ['-3 AAA', '3800 KIRT'], inBaseCurrency: false },
      },
      // AUD priced through its alias AU$, USD at the month's last rate, and
      // no price move on earlier months' amounts added in.
      '2026-02-01': {
        income: { lines: ['12000 KIRT'], inBaseCurrency: true },
        expenses: { lines: ['840 KIRT'], inBaseCurrency: true },
        net: { lines: ['11160 KIRT'], inBaseCurrency: true },
      },
      // Income equals expenses: the month stays, its net 0.
      '2026-03-01': {
        income: { lines: ['150 KIRT'], inBaseCurrency: true },
        expenses: { lines: ['150 KIRT'], inBaseCurrency: true },
        net: { lines: ['0'], inBaseCurrency: true },
      },
      // No income that month, and April, with no posting, is no row.
      '2026-05-01': {
        income: { lines: [], inBaseCurrency: true },
        expenses: { lines: ['50 KIRT'], inBaseCurrency: true },
        net: { lines: ['-50 KIRT'], inBaseCurrency: true },
      },
    });
  });

  it('exports every amount, the currency only where all of a month converted', async () => {
    const rows = await cashFlow(JOURNAL, 'KIRT', PRICE_DB);
    expect(cashFlowRowsToCsv(rows.slice(0, 2), 'KIRT')).toBe(
      'month,income,expenses,net,currency\n' +
        '2026-01,5000 KIRT,3 AAA,-3 AAA,\n' +
        '2026-01,,1200 KIRT,3800 KIRT,\n' +
        '2026-02,12000 KIRT,840 KIRT,11160 KIRT,KIRT\n'
    );
  });
});

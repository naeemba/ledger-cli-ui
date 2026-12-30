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
      income: { lines: ['USD 1000.00'], value: 1000, inBaseCurrency: true },
      expenses: { lines: ['USD 37.98'], value: 37.98, inBaseCurrency: true },
      net: { lines: ['USD 962.02'], value: 962.02, inBaseCurrency: true },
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
        income: { lines: ['5000 KIRT'], value: 5000, inBaseCurrency: true },
        expenses: {
          lines: ['3 AAA', '1200 KIRT'],
          value: null,
          inBaseCurrency: false,
        },
        net: {
          lines: ['-3 AAA', '3800 KIRT'],
          value: null,
          inBaseCurrency: false,
        },
      },
      // AUD priced through its alias AU$, USD at the month's last rate, and
      // no price move on earlier months' amounts added in.
      '2026-02-01': {
        income: { lines: ['12000 KIRT'], value: 12000, inBaseCurrency: true },
        expenses: { lines: ['840 KIRT'], value: 840, inBaseCurrency: true },
        net: { lines: ['11160 KIRT'], value: 11160, inBaseCurrency: true },
      },
      // Income equals expenses: the month stays, its net 0.
      '2026-03-01': {
        income: { lines: ['150 KIRT'], value: 150, inBaseCurrency: true },
        expenses: { lines: ['150 KIRT'], value: 150, inBaseCurrency: true },
        net: { lines: ['0'], value: 0, inBaseCurrency: true },
      },
      // No income that month, and April, with no posting, is no row.
      '2026-05-01': {
        income: { lines: [], value: 0, inBaseCurrency: true },
        expenses: { lines: ['50 KIRT'], value: 50, inBaseCurrency: true },
        net: { lines: ['-50 KIRT'], value: -50, inBaseCurrency: true },
      },
    });
  });

  // `-3 AAA` is text, not a number, so a spreadsheet would run it as a
  // formula: it gets the leading `'` every such cell does.
  it('exports every amount, the currency only where all of a month converted', async () => {
    const rows = await cashFlow(JOURNAL, 'KIRT', PRICE_DB);
    expect(cashFlowRowsToCsv(rows.slice(0, 2), 'KIRT')).toBe(
      'month,income,expenses,net,currency\n' +
        "2026-01,5000 KIRT,3 AAA,'-3 AAA,\n" +
        '2026-01,,1200 KIRT,3800 KIRT,\n' +
        '2026-02,12000,840,11160,KIRT\n'
    );
  });
});

// A base written `1.000,00 EUR`, and a lot price on a commodity with no
// market price: ACME has only its `{50,00 EUR}` annotation.
const COMMA_JOURNAL = `commodity EUR
    format 1.000,00 EUR
commodity ACME

2026/01/05 Salary
    Assets:Bank      1.234,56 EUR
    Income:Salary

2026/01/10 Lunch
    Expenses:Food    10,00 EUR
    Assets:Bank

2026/02/10 Gift
    Expenses:Gifts   3 ACME {50,00 EUR}
    Assets:Bank
`;

describe('loadCashFlow with a comma-decimal base and a lot price', () => {
  it('takes each number from ledger, and no figure shows the lot price', async () => {
    expect(byMonth(await cashFlow(COMMA_JOURNAL, 'EUR'))).toEqual({
      '2026-01-01': {
        income: {
          lines: ['1.234,56 EUR'],
          value: 1234.56,
          inBaseCurrency: true,
        },
        expenses: { lines: ['10,00 EUR'], value: 10, inBaseCurrency: true },
        net: { lines: ['1.224,56 EUR'], value: 1224.56, inBaseCurrency: true },
      },
      '2026-02-01': {
        income: { lines: [], value: 0, inBaseCurrency: true },
        expenses: { lines: ['3 ACME'], value: null, inBaseCurrency: false },
        net: { lines: ['-3 ACME'], value: null, inBaseCurrency: false },
      },
    });
  });
});

describe('loadCashFlow at the base currency display precision', () => {
  it('gives each figure as the page shows it, never a conversion’s every digit', async () => {
    // KIRT shows 4 decimals (the Kirt posting), and USD converts at a rate
    // that leaves more: 1.33 USD is 158,327.06897 KIRT.
    const priceDb = `commodity KIRT
    alias Kirt
    default
commodity USD

P 2026/10/01 USD 119042.9090 Kirt
`;
    const journal = `2026/10/02 Opening
    Assets:Cash      10.0000 Kirt
    Equity:Opening

2026/10/05 Salary
    Assets:Bank         1.33 USD
    Income:Salary

2026/10/06 Groceries
    Expenses:Food       0.33 USD
    Assets:Bank
`;
    const rows = await cashFlow(journal, 'KIRT', priceDb);
    expect(byMonth(rows)['2026-10-01']).toEqual({
      income: {
        lines: ['158327.0690 KIRT'],
        value: 158327.069,
        inBaseCurrency: true,
      },
      expenses: {
        lines: ['39284.1600 KIRT'],
        value: 39284.16,
        inBaseCurrency: true,
      },
      net: {
        lines: ['119042.9090 KIRT'],
        value: 119042.909,
        inBaseCurrency: true,
      },
    });
    expect(cashFlowRowsToCsv(rows, 'KIRT')).toContain(
      '2026-10,158327.069,39284.16,119042.909,KIRT\n'
    );
  });
});

// BTC shows two decimals, so 40 KIRT renders as BTC 0.00. ZZZ is a leftover too
// small for its own format, so February is wholly in BTC.
const TINY_JOURNAL = `commodity BTC
    format BTC 1.00
commodity ZZZ
    format 1.00 ZZZ
P 2026/01/01 BTC 12000000000 KIRT

2026/01/05 Snack
    Expenses:Food    40 KIRT
    Expenses:Food     5 EUR
    Assets:Bank

2026/02/05 Gum
    Expenses:Food    40 KIRT
    Expenses:Food     0.001 ZZZ
    Assets:Bank
`;

describe('loadCashFlow with a converted amount too small to show', () => {
  it('prints its digits beside another currency, and as the number of a month in base', async () => {
    const months = byMonth(await cashFlow(TINY_JOURNAL, 'BTC'));
    expect(months['2026-01-01'].expenses).toEqual({
      lines: ['BTC 0.0000000033333333', '5 EUR'],
      value: null,
      inBaseCurrency: false,
    });
    expect(months['2026-02-01'].expenses).toEqual({
      lines: ['BTC 0.0000000033333333'],
      value: 0.0000000033333333,
      inBaseCurrency: true,
    });
  });
});

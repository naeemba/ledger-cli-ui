import { describe, it, expect } from 'vitest';
import {
  parsePayeeRows,
  payeePageRows,
  payeesWithSpend,
  rankPayees,
  type PayeeRow,
} from './parse';
import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
} from '@/features/transactions/row/registerRows';
import { rowAmounts } from '@/lib/balance/parse';
import {
  parsePeriodicBalance,
  periodicBalanceArgs,
} from '@/lib/balance/parsePeriodic';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const row = (
  payee: string,
  inBase: boolean,
  amount: string,
  running = amount,
  quantity = 0
) =>
  `${RECORD_SEPARATOR}${[payee, inBase, quantity, amount, running].join(FIELD_SEPARATOR)}\n`;

/** Each payee with every amount ledger printed for it. */
const amountsOf = (rows: PayeeRow[]) =>
  rows.map((r) => [r.payee, ...rowAmounts(r)]);

describe('parsePayeeRows', () => {
  it('returns an empty array for empty input', () => {
    expect(parsePayeeRows('', new Set())).toEqual([]);
  });

  it('maps one row per payee, preserving ledger order', () => {
    const stdout =
      row('Whole Foods', true, '$ 100.00', '$ 100.00', 100) +
      row('Amazon', true, '$ 20.00', '$ 120.00', 20) +
      row('Cafe', true, '$ 12.50', '$ 132.50', 12.5);
    expect(
      parsePayeeRows(stdout, new Set(['Whole Foods', 'Amazon', 'Cafe']))
    ).toEqual([
      {
        payee: 'Whole Foods',
        amount: '$ 100.00',
        inBaseCurrency: true,
        quantity: 100,
        runningTotal: ['$ 100.00'],
      },
      {
        payee: 'Amazon',
        amount: '$ 20.00',
        inBaseCurrency: true,
        quantity: 20,
        runningTotal: ['$ 120.00'],
      },
      {
        payee: 'Cafe',
        amount: '$ 12.50',
        inBaseCurrency: true,
        quantity: 12.5,
        runningTotal: ['$ 132.50'],
      },
    ]);
  });

  it('keeps only the payees given as spenders', () => {
    const stdout =
      row('Whole Foods', true, '$ 100.00') + row('Refund', true, '$ -5.00');
    expect(amountsOf(parsePayeeRows(stdout, new Set(['Whole Foods'])))).toEqual(
      [['Whole Foods', '$ 100.00']]
    );
  });

  it('keeps every commodity of an amount ledger could not convert', () => {
    const stdout = row('Shop', false, '3 AAA\n1000 KIRT', '3 AAA\n1000 KIRT');
    expect(parsePayeeRows(stdout, new Set(['Shop']))).toEqual([
      {
        payee: 'Shop',
        amount: '3 AAA',
        otherAmounts: ['1000 KIRT'],
        inBaseCurrency: false,
        quantity: 0,
        runningTotal: ['3 AAA', '1000 KIRT'],
      },
    ]);
  });
});

describe('payeesWithSpend', () => {
  it('names each payee with a positive quantity, but not the revaluation one', () => {
    expect(
      payeesWithSpend([
        { name: 'Shop', quantity: '-5', commodity: '1INCH' },
        { name: 'Shop', quantity: '2', commodity: 'USD' },
        { name: 'Refund', quantity: '-3', commodity: 'USD' },
        { name: 'Nothing', quantity: '0', commodity: 'USD' },
        { name: 'Commodities revalued', quantity: '12', commodity: 'USD' },
      ])
    ).toEqual(new Set(['Shop']));
  });
});

describe('payeePageRows', () => {
  const JOURNAL = `P 2026/01/01 EUR 1.10 USD

2025/12/31 Before
    Expenses:Food   USD 99
    Assets:Cash

2026/01/01 Baker
    Expenses:Food   USD 5
    Assets:Cash

2026/12/06 Grocer
    Expenses:Food   EUR 10
    Assets:Cash

2026/12/07 After
    Expenses:Food   USD 99
    Assets:Cash
`;

  it('counts spending dated on the From and the To date', async () => {
    const rows = await withLedgerJournal(JOURNAL, async (run) =>
      payeePageRows(run, 'USD', '2026-01-01', '2026-12-06')
    );
    expect(amountsOf(rows)).toEqual([
      ['Grocer', 'USD 11.00'],
      ['Baker', 'USD 5.00'],
    ]);
  });

  it('leaves the range open without dates', async () => {
    const rows = await withLedgerJournal(JOURNAL, async (run) =>
      payeePageRows(run, 'USD')
    );
    expect(rows.map((row) => row.payee).sort()).toEqual([
      'After',
      'Baker',
      'Before',
      'Grocer',
    ]);
  });
});

describe('payeePageRows valuation', () => {
  // Baker spent at the start of the range, Grocer on the To day; a rate was
  // fetched that afternoon and another is dated the day after.
  const JOURNAL = `P 2026/01/01 EUR 1.10 USD
P 2026/12/06 17:10:00 EUR 1.20 USD
P 2026/12/07 EUR 2 USD

2026/01/05 Baker
    Expenses:Food   EUR 20
    Assets:Cash

2026/12/06 Grocer
    Expenses:Home   EUR 10
    Assets:Cash
`;

  it('values every entry at the end of the To day, as Periodic Balance does', async () => {
    const [rows, periodic] = await withLedgerJournal(JOURNAL, (run) =>
      Promise.all([
        payeePageRows(run, 'USD', '2026-01-01', '2026-12-06'),
        run(periodicBalanceArgs('USD', '2026-01-01', '2026-12-06')),
      ])
    );
    expect(amountsOf(rows)).toEqual([
      ['Baker', 'USD 24.00'],
      ['Grocer', 'USD 12.00'],
    ]);
    expect(parsePeriodicBalance(periodic).total?.amount).toBe('USD 36.00');
  });

  it('counts a rate fetched later today when To is today', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const ledgerDay = today.replaceAll('-', '/');
    const journal = `P 2026/01/01 EUR 1.10 USD
P ${ledgerDay} 00:00:01 EUR 1.20 USD

${ledgerDay} Grocer
    Expenses:Food   EUR 10
    Assets:Cash
`;
    const [ranged, open] = await withLedgerJournal(journal, (run) =>
      Promise.all([
        payeePageRows(run, 'USD', '2026-01-01', today),
        payeePageRows(run, 'USD'),
      ])
    );
    expect(amountsOf(ranged)).toEqual([['Grocer', 'USD 12.00']]);
    expect(amountsOf(open)).toEqual([['Grocer', 'USD 12.00']]);
  });
});

describe('payeePageRows with a commodity ledger has no price for', () => {
  // Shaped like the owner's: price-db.ledger declares the commodities, their
  // aliases and the default, and holds the prices; the journal posts in the
  // aliases. AAA and ZZZ have no price; AAA sorts before KIRT, ZZZ after.
  const PRICE_DB = `commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD

P 2026/01/01 AU$ 1000 KIRT
`;
  const JOURNAL = `include price-db.ledger

2026/02/01 Shop
    Expenses:Food   3 AAA
    Expenses:Food   1000 Kirt
    Assets:Cash

2026/02/02 Grocer
    Expenses:Food   200 Kirt
    Assets:Cash

2026/02/03 Aussie
    Expenses:Food   2 AUD
    Assets:Cash

2026/02/04 Collector
    Expenses:Food   5 ZZZ
    Assets:Cash
`;

  it('ranks the converted payees first and keeps each unconverted amount with its unit', async () => {
    const rows = await withLedgerJournal(
      JOURNAL,
      async (run) => payeePageRows(run, 'KIRT', '2026-02-01', '2026-02-28'),
      { 'price-db.ledger': PRICE_DB }
    );
    expect(
      rows.map((r) => [r.payee, r.inBaseCurrency, r.quantity, ...rowAmounts(r)])
    ).toEqual([
      // The quantity is the converted one: Aussie's 2 AUD charts as 2000.
      ['Aussie', true, 2000, '2000 KIRT'],
      ['Grocer', true, 200, '200 KIRT'],
      // Not ranked: ledger orders these by commodity name.
      ['Collector', false, 0, '5 ZZZ'],
      ['Shop', false, 0, '3 AAA', '1000 KIRT'],
    ]);
    // Ledger's total of the ranked payees, read where the last one ends.
    expect(rows[1].runningTotal).toEqual(['2200 KIRT']);
  });

  it('ranks only the converted payees, up to the cap, and totals just those', async () => {
    const rows = await withLedgerJournal(
      JOURNAL,
      async (run) => payeePageRows(run, 'KIRT', '2026-02-01', '2026-02-28'),
      { 'price-db.ledger': PRICE_DB }
    );
    const { ranked, unconverted, total } = rankPayees(rows, 1);
    expect(ranked.map((r) => r.payee)).toEqual(['Aussie']);
    expect(unconverted.map((r) => r.payee)).toEqual(['Collector', 'Shop']);
    // Stops at the cap: Grocer's 200 and the unconverted AAA/ZZZ stay out.
    expect(total).toEqual(['2000 KIRT']);
  });
});

describe('payeePageRows quantity', () => {
  it('reads the number from ledger, not the decimal-comma rendering', async () => {
    const journal = `commodity EUR
    format 1.000,00 EUR

2026/02/01 Big
    Expenses:Food   1234,50 EUR
    Assets:Cash

2026/02/02 Grocer
    Expenses:Food   2,50 EUR
    Assets:Cash
`;
    const rows = await withLedgerJournal(journal, async (run) =>
      payeePageRows(run, 'EUR')
    );
    expect(rows.map((r) => [r.payee, r.amount, r.quantity])).toEqual([
      ['Big', '1.234,50 EUR', 1234.5],
      ['Grocer', '2,50 EUR', 2.5],
    ]);
  });
});

describe('payeePageRows with a converted amount too small to show', () => {
  // BTC shows two decimals, so 40 KIRT renders as BTC 0.00. ZZZ is a leftover
  // too small for its own format, so Kiosk is wholly in BTC.
  const JOURNAL = `commodity BTC
    format BTC 1.00
commodity ZZZ
    format 1.00 ZZZ
P 2026/01/01 BTC 12000000000 KIRT

2026/02/01 Kiosk
    Expenses:Food   40 KIRT
    Expenses:Food   0.001 ZZZ
    Assets:Cash

2026/02/02 Market
    Expenses:Food   40 KIRT
    Expenses:Food   5 EUR
    Assets:Cash
`;

  it('prints its digits in the amount, the quantity and the running total', async () => {
    const rows = await withLedgerJournal(JOURNAL, async (run) =>
      payeePageRows(run, 'BTC')
    );
    expect(rows).toEqual([
      {
        payee: 'Kiosk',
        amount: 'BTC 0.0000000033333333',
        inBaseCurrency: true,
        quantity: 0.0000000033333333,
        runningTotal: ['BTC 0.0000000033333333'],
      },
      {
        payee: 'Market',
        amount: 'BTC 0.0000000033333333',
        otherAmounts: ['5 EUR'],
        inBaseCurrency: false,
        quantity: 0,
        runningTotal: ['BTC 0.0000000066666667', '5 EUR'],
      },
    ]);
  });
});

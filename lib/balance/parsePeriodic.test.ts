import { describe, it, expect } from 'vitest';
import { parsePeriodicBalance, periodicBalanceArgs } from './parsePeriodic';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

describe('parsePeriodicBalance', () => {
  it('has no rows and no total for empty input', () => {
    expect(parsePeriodicBalance('')).toEqual({ rows: [], total: null });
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

  it('keeps a spend that displays as zero once converted', async () => {
    const stdout = await withLedgerJournal(TINY_HOLDING_JOURNAL, (run) =>
      run(periodicBalanceArgs('BTC', '2026-07-01', '2026-07-31'))
    );
    expect(parsePeriodicBalance(stdout)).toEqual({
      rows: [
        {
          account: 'Expenses:Coffee',
          amount: 'BTC 0.00005',
          inBaseCurrency: true,
          quantity: 0.00005,
        },
      ],
      total: { account: 'Total', amount: 'BTC 0.00005', inBaseCurrency: true },
    });
  });

  it('counts the first and the last day of the range', async () => {
    const stdout = await withLedgerJournal(JOURNAL, (run) =>
      run(periodicBalanceArgs('USD', '2026-12-01', '2026-12-31'))
    );
    expect(parsePeriodicBalance(stdout)).toEqual({
      rows: [
        {
          account: 'Expenses:Food',
          amount: 'USD 5.00',
          inBaseCurrency: true,
          quantity: 5,
        },
        {
          account: 'Expenses:Rent',
          amount: 'USD 12.00',
          inBaseCurrency: true,
          quantity: 12,
        },
      ],
      total: { account: 'Total', amount: 'USD 17.00', inBaseCurrency: true },
    });
  });

  it('totals a period with one account, where ledger prints no footer', async () => {
    const stdout = await withLedgerJournal(JOURNAL, (run) =>
      run(periodicBalanceArgs('USD', '2026-12-31', '2026-12-31'))
    );
    expect(parsePeriodicBalance(stdout).total).toEqual({
      account: 'Total',
      amount: 'USD 12.00',
      inBaseCurrency: true,
    });
  });

  // 5 Kirt has no price; 20 AUD is 20 AU$ and converts through the USDT pivot.
  const SEVERAL = `P 2026/01/01 00:00:00 USDT 1.0000 USD
P 2026/01/01 00:00:00 USDT 1.5000 AU$
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Dinner
    Expenses:Food          10 USD
    Expenses:Fun           30 AUD
    Assets:Bank
`;

  it('keeps a commodity ledger cannot convert on its row and the total', async () => {
    const stdout = await withLedgerJournal(SEVERAL, (run) =>
      run(periodicBalanceArgs('USD', '2026-01-01', '2026-01-31'))
    );
    expect(parsePeriodicBalance(stdout)).toEqual({
      rows: [
        {
          account: 'Expenses:Food',
          amount: '5 KIRT',
          otherAmounts: ['10.00 USD'],
          inBaseCurrency: false,
          quantity: 0,
        },
        {
          account: 'Expenses:Fun',
          amount: '20.00 USD',
          inBaseCurrency: true,
          quantity: 20,
        },
      ],
      total: {
        account: 'Total',
        amount: '5 KIRT',
        otherAmounts: ['30.00 USD'],
        inBaseCurrency: false,
      },
    });
  });

  it('converts into AU$ named by its alias AUD', async () => {
    const stdout = await withLedgerJournal(SEVERAL, (run) =>
      run(periodicBalanceArgs('AUD', '2026-01-03', '2026-01-03'))
    );
    expect(parsePeriodicBalance(stdout)).toEqual({
      rows: [
        {
          account: 'Expenses:Food',
          amount: '15.00 AU$',
          inBaseCurrency: true,
          quantity: 15,
        },
        {
          account: 'Expenses:Fun',
          amount: '30.00 AU$',
          inBaseCurrency: true,
          quantity: 30,
        },
      ],
      total: { account: 'Total', amount: '45.00 AU$', inBaseCurrency: true },
    });
  });

  // 0.000001 USD is 0.0000015 AU$, nothing at AU$'s precision, so ledger's own
  // rendering is `5 EUR` alone, though the row still holds both commodities.
  it('keeps a base remainder too small to show beside an unpriced commodity', async () => {
    const journal = `${SEVERAL}
2026-01-04 Dust
    Expenses:Fees     0.000001 USD
    Expenses:Fees            5 EUR
    Assets:Bank
`;
    const stdout = await withLedgerJournal(journal, (run) =>
      run(periodicBalanceArgs('AUD', '2026-01-04', '2026-01-04'))
    );
    const spend = {
      amount: '0.0000015 AU$',
      otherAmounts: ['5 EUR'],
      inBaseCurrency: false,
    };
    expect(parsePeriodicBalance(stdout)).toEqual({
      rows: [{ account: 'Expenses:Fees', ...spend, quantity: 0 }],
      total: { account: 'Total', ...spend },
    });
  });

  // ZZZ shows no decimals and has no price, so ledger prints 45 AU$ beside
  // 0.001 ZZZ as `45 AU$` alone: nothing on the row is left unconverted.
  it('counts a row as in base when its unpriced remainder is too small to show', async () => {
    const journal = `commodity ZZZ
    format 1,000 ZZZ
${SEVERAL}
2026-01-04 Dust
    Expenses:Fees           45 AUD
    Expenses:Fees        0.001 ZZZ
    Assets:Bank
`;
    const stdout = await withLedgerJournal(journal, (run) =>
      run(periodicBalanceArgs('AUD', '2026-01-04', '2026-01-04'))
    );
    expect(parsePeriodicBalance(stdout).rows).toEqual([
      {
        account: 'Expenses:Fees',
        amount: '45.00 AU$',
        inBaseCurrency: true,
        quantity: 45,
      },
    ]);
  });
});

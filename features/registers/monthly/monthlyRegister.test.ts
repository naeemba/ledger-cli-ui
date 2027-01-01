import { describe, expect, it } from 'vitest';
import { monthlyRegisterArgs, parseMonthlyRegister } from './monthlyRegister';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

// EUR, BTC and KIRT are priced in USD; AU$ (typed as AUD) is not.
const JOURNAL = `P 2026/01/01 EUR 2 USD
P 2026/01/01 BTC 30000 USD
P 2026/01/01 KIRT 1 USD
${SEVERAL_COMMODITIES_JOURNAL}
2026-02-03 Lunch
    Expenses:Food          10 USD
    Assets:Bank
`;

const monthsOf = (account: string) =>
  withLedgerJournal(JOURNAL, async (run) =>
    parseMonthlyRegister(
      // runLedger adds `--sort -date` by default.
      await run([...monthlyRegisterArgs(account, 'USD'), '--sort', '-date'])
    )
  );

describe('monthly register', () => {
  it('keeps a currency ledger has no price for, on a month not in base', async () => {
    // January: 1000 USD + 500 EUR + 9995 KIRT = 11995 USD, and 300 AU$.
    expect(await monthsOf('Assets:Bank')).toEqual([
      {
        month: '2026/01/01',
        lines: ['300 AU$', '11995.00 USD'],
        inBaseCurrency: false,
        quantity: 0,
      },
      {
        month: '2026/02/01',
        lines: ['-10.00 USD'],
        inBaseCurrency: true,
        quantity: -10,
      },
    ]);
  });

  it('converts a month held only in priced commodities', async () => {
    expect(await monthsOf('Assets:Wallet')).toEqual([
      {
        month: '2026/01/01',
        lines: ['60000.00 USD'],
        inBaseCurrency: true,
        quantity: 60000,
      },
    ]);
  });

  it('lists each month once, through a price move and on a parent account', async () => {
    const journal = `P 2026/01/01 EUR 2 USD
P 2026/02/15 EUR 3 USD
P 2026/03/15 EUR 1.5 USD
commodity AU$
    alias AUD

2026-01-01 Opening balances
    Assets:Bank:Checking   1000 USD
    Assets:Bank:Savings     500 EUR
    Assets:Bank:Savings     300 AUD
    Equity:Opening

2026-02-03 Lunch
    Expenses:Food            10 USD
    Assets:Bank:Checking

2026-03-20 Dinner
    Expenses:Food            10 EUR
    Assets:Bank:Savings
`;
    const months = await withLedgerJournal(journal, async (run) =>
      parseMonthlyRegister(
        await run([
          ...monthlyRegisterArgs('Assets:Bank', 'USD'),
          '--sort',
          '-date',
        ])
      )
    );
    // Valued at today's rate: 500 EUR at 1.5 is 750 USD.
    expect(months).toEqual([
      {
        month: '2026/01/01',
        lines: ['300 AU$', '1750.00 USD'],
        inBaseCurrency: false,
        quantity: 0,
      },
      {
        month: '2026/02/01',
        lines: ['-10.00 USD'],
        inBaseCurrency: true,
        quantity: -10,
      },
      {
        month: '2026/03/01',
        lines: ['-15.00 USD'],
        inBaseCurrency: true,
        quantity: -15,
      },
    ]);
  });

  it('prints the digits of a tiny converted amount beside another currency', async () => {
    const journal = `commodity BTC
    format BTC 1.00
P 2026/01/01 BTC 12000000000 KIRT

2026-01-05 Opening balances
    Assets:Bank    40 KIRT
    Assets:Bank     5 EUR
    Equity:Opening
`;
    const months = await withLedgerJournal(journal, async (run) =>
      parseMonthlyRegister(await run(monthlyRegisterArgs('Assets:Bank', 'BTC')))
    );
    expect(months).toEqual([
      {
        month: '2026/01/01',
        lines: ['BTC 0.0000000033333333', '5 EUR'],
        inBaseCurrency: false,
        quantity: 0,
      },
    ]);
  });

  it('lists the months whose converted amount rounds to zero, and no idle or cancelled one', async () => {
    // June has no entry, and August's two cancel out.
    const journal = `${TINY_HOLDING_JOURNAL}
2026/05/02 Dust
    Assets:Phone    USDT 0.00315853
    Equity:Opening

2026/07/04 More dust
    Assets:Phone    USDT 0.02
    Equity:Opening

2026/08/01 In
    Assets:Phone    USDT 5
    Equity:Opening

2026/08/02 Out again
    Assets:Phone    USDT -5
    Equity:Opening
`;
    const months = await withLedgerJournal(journal, async (run) =>
      parseMonthlyRegister(
        await run(monthlyRegisterArgs('Assets:Phone', 'BTC'))
      )
    );
    expect(months).toEqual([
      {
        month: '2026/05/01',
        lines: ['BTC 0.00000003'],
        inBaseCurrency: true,
        quantity: 0.00000003,
      },
      {
        month: '2026/07/01',
        lines: ['BTC 0.0000002'],
        inBaseCurrency: true,
        quantity: 0.0000002,
      },
    ]);
  });
});

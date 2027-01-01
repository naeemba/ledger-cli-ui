import { describe, it, expect, vi } from 'vitest';
import {
  getHighestExpense,
  getNetWorthChange,
  getSafeToSpend,
  highestExpenseArgs,
} from './Dashboard.utils';
import { rowAmounts } from '@/lib/balance/parse';
import { cashArgs } from '@/lib/commodities/cash';
import {
  netWorthRegisterArguments,
  parseNetWorthRows,
} from '@/lib/netWorth/parse';
import { parseAliasMap } from '@/lib/prices/definitions';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

// Routes `runLedger` to the real binary on the test's journal.
const ledger = vi.hoisted(() => ({
  run: async (_args: string[]): Promise<string> => '',
}));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) => ledger.run(args),
}));

describe('getHighestExpense', () => {
  it('ranks only the accounts ledger converted whole', () => {
    const stdout = [
      'NNNExpenses:Food|true|42|USD 42.00',
      'NNNExpenses:Rent|true|1500|USD 1,500',
      'NNNExpenses:Travel|false|9000|9,000 AU$',
      '',
    ].join('\n');
    const { top, unconverted } = getHighestExpense(stdout);
    expect(top).toMatchObject({
      account: 'Expenses:Rent',
      amount: 'USD 1,500',
    });
    expect(unconverted.map((row) => row.account)).toEqual(['Expenses:Travel']);
  });

  it('is empty when there are no rows', () => {
    expect(getHighestExpense('')).toEqual({ top: null, unconverted: [] });
    expect(getHighestExpense('\n\n')).toEqual({
      top: null,
      unconverted: [],
    });
  });

  it('skips synthetic <Adjustment>/<Revalued> rows even when they are largest', () => {
    const stdout = [
      'NNN<Adjustment>|true|9999|USD 9,999',
      'NNN<Revalued>|false|8888|8,888 AU$',
      'NNNExpenses:Rent|true|1500|USD 1500',
      '',
    ].join('\n');
    expect(getHighestExpense(stdout)).toEqual({
      top: {
        account: 'Expenses:Rent',
        amount: 'USD 1500',
        inBaseCurrency: true,
      },
      unconverted: [],
    });
  });

  it('keeps every currency ledger could not convert, on real ledger', async () => {
    // EUR is priced in USD; AU$ (typed as AUD) and KIRT (typed as Kirt) are
    // not. Rent's 40 EUR is 80 USD and beats Food's 50 USD; Travel and Snacks
    // cannot be compared with USD, so they are listed with every amount.
    const month = new Date().toISOString().slice(0, 7);
    const journal = `P 2026/01/01 EUR 2 USD
${SEVERAL_COMMODITIES_JOURNAL}
${month}-01 Month
    Expenses:Rent          40 EUR
    Expenses:Food          50 USD
    Expenses:Travel       900 AUD
    Expenses:Snacks         5 Kirt
    Expenses:Snacks         3 USD
    Assets:Bank
`;
    const { top, unconverted } = await withLedgerJournal(journal, async (run) =>
      getHighestExpense(
        await run([...highestExpenseArgs('USD'), '--sort', '-date'])
      )
    );
    expect(top).toMatchObject({
      account: 'Expenses:Rent',
      amount: '80.00 USD',
    });
    expect(unconverted.map((row) => [row.account, ...rowAmounts(row)])).toEqual(
      [
        ['Expenses:Snacks', '5 KIRT', '3.00 USD'],
        ['Expenses:Travel', '900 AU$'],
      ]
    );
  });

  it('ranks accounts whose converted amounts round to zero, on real ledger', async () => {
    const journal = `${TINY_HOLDING_JOURNAL}
2026/12/01 Snacks
    Expenses:Sweets    USDT 0.00315853
    Expenses:Tea       USDT 0.02
    Assets:Cash
`;
    const { top } = await withLedgerJournal(journal, async (run) =>
      getHighestExpense(
        await run([
          '--now',
          '2026/12/15',
          ...highestExpenseArgs('BTC'),
          '--sort',
          '-date',
        ])
      )
    );
    expect(top).toMatchObject({
      account: 'Expenses:Tea',
      amount: 'BTC 0.0000002',
    });
  });
});

describe('getNetWorthChange', () => {
  const today = new Date(2026, 11, 6);
  const changeFor = (journal: string) =>
    withLedgerJournal(journal, async (run) => {
      ledger.run = run;
      const register = await run(netWorthRegisterArguments('$', today));
      return getNetWorthChange(parseNetWorthRows(register, today));
    });

  it("counts liabilities and price moves in last month's change", async () => {
    // October closes at $100 + 10 KIRT x $2 = $120. In November $40 comes in,
    // $30 goes on the card and KIRT moves to $3: $140 - $30 + $30 = $140.
    const journal = `P 2026/10/01 KIRT $2
P 2026/11/15 KIRT $3

2026/10/05 Opening
    Assets:Bank          $100
    Assets:Broker        10 KIRT
    Equity:Opening

2026/11/03 Pay
    Assets:Bank          $40
    Income:Salary

2026/11/10 Dinner
    Liabilities:Card     $-30
    Expenses:Food
`;
    expect(await changeFor(journal)).toEqual(['$20.00']);
  });

  it('subtracts closes that hold a commodity with no price', async () => {
    // XYZ has no price, so each close renders on two lines. October closes at
    // $100 + 10 KIRT x $2 = $120 and 5 XYZ; November adds $40, 2 XYZ and moves
    // KIRT to $3: $170 and 7 XYZ. The change is $50 and 2 XYZ.
    const journal = `P 2026/10/01 KIRT $2
P 2026/11/15 KIRT $3

2026/10/05 Opening
    Assets:Bank          $100
    Assets:Broker        10 KIRT
    Assets:Vault         5 XYZ
    Equity:Opening

2026/11/03 Pay
    Assets:Bank          $40
    Assets:Vault         2 XYZ
    Income:Salary
`;
    expect(await changeFor(journal)).toEqual(['$50.00', '2 XYZ']);
  });

  it("is last month's close when the journal starts last month", async () => {
    const journal = `2026/11/05 Opening
    Assets:Bank          $100
    Equity:Opening
`;
    expect(await changeFor(journal)).toEqual(['$100.00']);
  });

  it('is empty when the journal starts this month', async () => {
    const journal = `2026/12/02 Opening
    Assets:Bank          $100
    Equity:Opening
`;
    expect(await changeFor(journal)).toEqual([]);
  });
});

describe('getSafeToSpend', () => {
  it('counts only spendable cash, less the bills it pays', async () => {
    // EUR, BTC and KIRT are priced in USD; AU$ (typed as AUD) is not. Cash is
    // Bank's 1000 USD + 500 EUR + 9995 KIRT and Blubank's 2000 KIRT (typed
    // Kirt): 1000 + 1000 + 9995 + 2000 = 13995 USD, with the 300 AU$ left as
    // they are. The March rent of 200 Kirt leaves 13795 USD. The 3 BTC in
    // Assets:Wallet and Assets:Crypto are holdings, so the BTC bill paid from
    // Crypto changes nothing, and the broker's 5000 USD is not liquid.
    const journal = `P 2026/01/01 EUR 2 USD
P 2026/01/01 BTC 30000 USD
P 2026/01/01 KIRT 1 USD
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Opening balances
    Assets:Crypto:Binance       1 BTC
    Assets:Blubank           2000 Kirt
    Assets:Investments:Broker  5000 USD
    Equity:Opening

~ Monthly
    Expenses:Rent             200 Kirt
    Assets:Blubank

~ Monthly
    Expenses:Hosting        0.001 BTC
    Assets:Crypto:Binance
`;
    const safeToSpend = await withLedgerJournal(journal, async (run) => {
      // ledger forecasts only from today, so pin today before the March bills.
      ledger.run = (args) => run(['--now', '2026-02-10', ...args]);
      const commodities = (await run(['commodities']))
        .split('\n')
        .filter(Boolean);
      const cash = cashArgs(
        commodities,
        {
          journalDefault: 'KIRT',
          aliasMap: parseAliasMap(journal),
          kinds: new Map(),
        },
        'Assets:Investments'
      );
      return getSafeToSpend(
        'USD',
        '2026-02-11',
        '2026-03-15',
        Promise.resolve(cash)
      );
    });
    expect(safeToSpend.amounts).toEqual(['300 AU$', '13795.00 USD']);
  });

  it('shows cash whose converted total rounds to zero', async () => {
    const safeToSpend = await withLedgerJournal(TINY_HOLDING_JOURNAL, (run) => {
      ledger.run = (args) => run(['--now', '2026-07-15', ...args]);
      return getSafeToSpend(
        'BTC',
        '2026-07-16',
        '2026-08-15',
        Promise.resolve(['^Assets:Tangem Second'])
      );
    });
    expect(safeToSpend.amounts).toEqual(['BTC 0.00000003']);
  });
});

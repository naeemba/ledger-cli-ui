import { describe, it, expect, vi } from 'vitest';
import {
  getHighestExpense,
  getNetWorthChange,
  getSafeToSpend,
} from './Dashboard.utils';
import {
  netWorthRegisterArguments,
  parseNetWorthRows,
} from '@/lib/netWorth/parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

// Routes `runLedger` to the real binary on the test's journal.
const ledger = vi.hoisted(() => ({
  run: async (_args: string[]): Promise<string> => '',
}));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) => ledger.run(args),
}));

describe('getHighestExpense', () => {
  it('picks the largest row by amount', () => {
    const stdout = [
      'Expenses:Food|USD 42.00',
      'Expenses:Rent|USD 1500',
      'Expenses:Coffee|USD 7.50',
      '',
    ].join('\n');
    expect(getHighestExpense(stdout)).toBe('Expenses:Rent|USD 1500');
  });

  it('handles comma thousands separators', () => {
    const stdout = [
      'Expenses:Food|USD 1,500',
      'Expenses:Rent|USD 999',
      '',
    ].join('\n');
    expect(getHighestExpense(stdout)).toBe('Expenses:Food|USD 1,500');
  });

  it('returns empty string when no rows have an amount', () => {
    expect(getHighestExpense('')).toBe('');
    expect(getHighestExpense('\n\n')).toBe('');
  });

  it('skips synthetic <Adjustment>/<Revalued> rows even when they are largest', () => {
    const stdout = [
      '<Adjustment>|USD 9,999',
      '<Revalued>|USD 8,888',
      'Expenses:Rent|USD 1500',
      '',
    ].join('\n');
    expect(getHighestExpense(stdout)).toBe('Expenses:Rent|USD 1500');
  });

  it('skips rows whose amount field is malformed', () => {
    const stdout = ['Expenses:Food|garbage', 'Expenses:Rent|USD 100', ''].join(
      '\n'
    );
    expect(getHighestExpense(stdout)).toBe('Expenses:Rent|USD 100');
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
    expect(await changeFor(journal)).toEqual(['$20']);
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
    expect(await changeFor(journal)).toEqual(['$50', '2 XYZ']);
  });

  it("is last month's close when the journal starts last month", async () => {
    const journal = `2026/11/05 Opening
    Assets:Bank          $100
    Equity:Opening
`;
    expect(await changeFor(journal)).toEqual(['$100']);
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
  it('keeps a currency ledger has no price for on its own line', async () => {
    // EUR, BTC and KIRT are priced in USD; AU$ (typed as AUD) is not. Bank
    // holds 1000 USD + 500 EUR + 9995 KIRT, Wallet 2 BTC: 1000 + 1000 + 9995
    // + 60000 = 71995 USD, and the 300 AU$ left as they are.
    const journal = `P 2026/01/01 EUR 2 USD
P 2026/01/01 BTC 30000 USD
P 2026/01/01 KIRT 1 USD
${SEVERAL_COMMODITIES_JOURNAL}`;
    const safeToSpend = await withLedgerJournal(journal, async (run) => {
      ledger.run = run;
      return getSafeToSpend('USD', '2026-02-01', '2026-03-01', 'Assets:Invest');
    });
    expect(safeToSpend.amounts).toEqual(['300 AU$', '71995 USD']);
  });
});

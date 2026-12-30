import { describe, expect, it, vi } from 'vitest';
import { DECIMAL_MARK_ARGS, parseDecimalMark } from './decimalMark';
import {
  getHighestExpense,
  highestExpenseArgs,
} from '@/features/dashboard/Dashboard.utils';
import {
  netByCommodityArgs,
  parseNetByCommodity,
} from '@/features/debts/parse';
import {
  monthlyRegisterArgs,
  parseMonthlyRegister,
} from '@/features/registers/monthly/monthlyRegister';
import {
  parsePeriodicBalance,
  periodicBalanceArgs,
} from '@/lib/balance/parsePeriodic';
import {
  USED_DECIMALS_ARGS,
  parseUsedDecimals,
} from '@/lib/commodities/usedDecimals';
import { loadCashFlow } from '@/lib/monthly/parse';
import {
  netWorthRegisterArguments,
  parseNetWorthRows,
} from '@/lib/netWorth/parse';
import { payeePageRows } from '@/lib/payees/parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

vi.mock('@/utils/runLedger', () => ({ default: vi.fn() }));

const TODAY = new Date();
const MONTH = `${TODAY.getFullYear()}/${String(TODAY.getMonth() + 1).padStart(2, '0')}`;

// Read with a point for the decimals, Taxi (975) would outrank Food (1.234).
const JOURNAL = `--decimal-comma

${MONTH}/01 Cafe
    Expenses:Food    1.234,50 USD
    Assets:Bank

${MONTH}/01 Cab
    Expenses:Taxi    9,75 USD
    Assets:Bank

${MONTH}/01 Job
    Assets:Bank    1.100,25 USD
    Income:Salary

${MONTH}/01 Lent
    Assets:Receivable:Anna    1,49 USD
    Assets:Bank
`;

type Run = (args: string[]) => Promise<string>;
const onJournal = <T>(body: (run: Run) => Promise<T>): Promise<T> =>
  withLedgerJournal(JOURNAL, body);

describe('a journal that writes 1.234,56', () => {
  it('has ledger name its decimal mark, through an include too', async () => {
    const mark = async (run: Run) =>
      parseDecimalMark(await run(DECIMAL_MARK_ARGS));
    expect(await onJournal(mark)).toBe(',');
    expect(
      await withLedgerJournal('include year.ledger\n', mark, {
        'year.ledger': JOURNAL,
      })
    ).toBe(',');
    expect(
      await withLedgerJournal(
        '2026/01/01 a\n    Expenses:Food    1.50 USD\n    Assets:Bank\n',
        mark
      )
    ).toBe('.');
    expect(await withLedgerJournal('', mark)).toBe('.');
  });

  it('lists every payee with its quantity', async () => {
    const rows = await onJournal((run) => payeePageRows(run, 'USD'));
    expect(rows.map((row) => [row.payee, row.amount, row.quantity])).toEqual([
      ['Cafe', '1.234,50 USD', 1234.5],
      ['Cab', '9,75 USD', 9.75],
    ]);
  });

  it('charts net worth and cash flow', async () => {
    const netWorth = await onJournal(async (run) =>
      parseNetWorthRows(
        await run(netWorthRegisterArguments('USD', TODAY)),
        TODAY
      )
    );
    expect(netWorth.at(-1)?.value).toBe(-144);

    const [month] = await onJournal((run) => loadCashFlow(run, 'USD', TODAY));
    expect([month.income.value, month.expenses.value, month.net.value]).toEqual(
      [1100.25, 1244.25, -144]
    );
  });

  it('charts the periodic balance and an account by month', async () => {
    const day = `${MONTH.replace('/', '-')}-01`;
    const { rows } = await onJournal(async (run) =>
      parsePeriodicBalance(await run(periodicBalanceArgs('USD', day, day)))
    );
    expect(rows.map((row) => [row.account, row.quantity])).toEqual([
      ['Expenses:Food', 1234.5],
      ['Expenses:Taxi', 9.75],
    ]);

    const months = await onJournal(async (run) =>
      parseMonthlyRegister(
        await run(monthlyRegisterArgs('Expenses:Taxi', 'USD'))
      )
    );
    expect(months.map((month) => month.quantity)).toEqual([9.75]);
  });

  it('counts the decimals postings use', async () => {
    const used = await onJournal(async (run) =>
      parseUsedDecimals(await run(USED_DECIMALS_ARGS))
    );
    expect(used).toEqual({ USD: 2 });
  });

  it('keeps a debt with decimals open', async () => {
    const balances = await onJournal(async (run) =>
      parseNetByCommodity(await run(netByCommodityArgs('Anna')))
    );
    expect(balances).toMatchObject([
      { quantity: 1.49, amount: '1,49 USD', direction: 'owes-you' },
    ]);
  });

  it('ranks the highest expense', async () => {
    const { top } = await onJournal(async (run) =>
      getHighestExpense(await run(highestExpenseArgs('USD')))
    );
    expect(top?.account).toBe('Expenses:Food');
  });
});

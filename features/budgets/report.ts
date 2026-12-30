import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
  splitRegisterRows,
} from '@/features/transactions/row/registerRows';
import {
  ACCOUNT_TOTAL_FORMAT,
  convertedQuantity,
  parseBalanceRows,
  parseQuantity,
  rowAmounts,
  shownAmount,
} from '@/lib/balance/parse';
import { marketValue, quotedLedgerString } from '@/lib/ledger/valuation';
import runLedger from '@/utils/runLedger';
import { totalLines } from '@/utils/totalLines';

/**
 * One side of a `budget` total. A side with no posting is empty, not zero, and
 * ledger stops on arithmetic with it.
 */
const budgetSide = (index: 0 | 1): string => {
  const side = `get_at(display_total, ${index})`;
  return `(to_string(${side}) =~ /./ ? ${side} : 0)`;
};
const ACTUAL = budgetSide(0);
const NEGATED_ALLOWANCE = budgetSide(1);
const BUDGETED = `(0 - ${NEGATED_ALLOWANCE})`;

const rowFormat = (quantities: string[]): string =>
  `${RECORD_SEPARATOR}${[
    '%A',
    `%${shownAmount(ACTUAL)}`,
    `%${shownAmount(BUDGETED)}`,
    `%${shownAmount(`${ACTUAL} + ${NEGATED_ALLOWANCE}`)}`,
    ...quantities,
  ].join(FIELD_SEPARATOR)}\n`;

/** For amounts all in one commodity: `quantity()` stops ledger on several. */
const BUDGET_ROW_FORMAT = rowFormat([
  `%${convertedQuantity(ACTUAL)}`,
  `%${convertedQuantity(BUDGETED)}`,
]);

const NO_PRICE_ROW_FORMAT = rowFormat([]);

/**
 * The part of a budget row ledger has no price for, each amount in its own
 * commodity and none of it in the row's converted amounts.
 */
type NoPriceBudget = {
  actual: string[];
  budgeted: string[];
  difference: string[];
};

export type BudgetRow = {
  account: string;
  // Ledger-rendered, e.g. "$ 1,850.00"; empty when no part of the row has a price.
  actual: string;
  budgeted: string;
  difference: string; // negative = under budget
  usedRatio: number | null; // actualQuantity / budgetedQuantity, ONLY for bar width; null when budgeted quantity is 0
  noPrice?: NoPriceBudget;
};

export type UnbudgetedRow = {
  account: string;
  amount: string; // empty when no part of the spending has a price
  noPrice?: string[];
};

export type BudgetReport = {
  month: BudgetRow[]; // current month
  yearToDate: BudgetRow[]; // Jan 1 through end of current month (cumulative)
  unbudgeted: UnbudgetedRow[];
};

const parseBudgetRows = (stdout: string): BudgetRow[] =>
  splitRegisterRows(stdout).map(
    ({
      cols: [
        account,
        actual,
        budgeted,
        difference,
        actualQuantity,
        budgetedQuantity,
      ],
    }) => {
      const budgetedNumber = parseQuantity(budgetedQuantity);
      return {
        account,
        actual,
        budgeted,
        difference,
        usedRatio:
          budgetedNumber === 0
            ? null
            : parseQuantity(actualQuantity) / budgetedNumber,
      };
    }
  );

const parseNoPriceRows = (stdout: string): Map<string, NoPriceBudget> => {
  const amounts = (field: string) =>
    totalLines(field).filter((line) => line !== '0');
  return new Map(
    splitRegisterRows(stdout).map(
      ({ cols: [account, actual, budgeted, difference] }) => [
        account,
        {
          actual: amounts(actual),
          budgeted: amounts(budgeted),
          difference: amounts(difference),
        },
      ]
    )
  );
};

/**
 * Ledger's account order: a parent, its children, then the next account. A
 * plain comparison puts `Food-X` between `Food` and `Food:Bar`.
 */
const accountOrder = ({ account }: { account: string }): string =>
  account.replaceAll(':', '\0');

/** The priced rows and a row for each account where nothing has a price. */
const withNoPrice = <Row extends { account: string }, NoPrice>(
  rows: Row[],
  noPriceByAccount: Map<string, NoPrice>,
  emptyRow: Omit<Row, 'account' | 'noPrice'>
) => {
  const priced = new Set(rows.map((row) => row.account));
  return [
    ...rows.map((row) => ({
      ...row,
      noPrice: noPriceByAccount.get(row.account),
    })),
    ...[...noPriceByAccount]
      .filter(([account]) => !priced.has(account))
      .map(([account, noPrice]) => ({ ...emptyRow, account, noPrice })),
  ].sort((a, b) => (accountOrder(a) < accountOrder(b) ? -1 : 1));
};

/**
 * A ledger expression, true for a posting ledger can convert to `currency`.
 * `now` is when `budget -X` values. A budget's allowance comes as the pair
 * `(0, amount)`, which `market()` cannot take.
 */
const hasPrice = (currency: string): string => {
  const converted = marketValue(
    '(is_seq(amount) ? get_at(amount, 1) : amount)',
    'now',
    currency
  );
  return `commodity(${converted}) == commodity({1 ${quotedLedgerString(currency)}})`;
};

/**
 * One report as two runs: the postings `currency` has a price for, converted,
 * and the rest as booked. Two, because ledger cannot take one commodity out of a
 * mixed total: one run gives no converted total and used ratio without the part
 * that has no price, nor says which part that is. `budget -X` alone also loses
 * such amounts (LEDGER-AUDIT.md, "Budget report"). `--only`, never `--limit`:
 * allowances count from the first posting `--limit` lets through.
 */
const runByPrice = (
  args: string[],
  currency: string,
  format: string,
  noPriceFormat: string
): Promise<[string, string]> => {
  const priced = hasPrice(currency);
  const run = (rest: string[]) =>
    runLedger([...args, '--flat', '--no-total', ...rest], {
      sortByDate: false,
    });
  return Promise.all([
    run(['--only', priced, '-X', currency, '--format', format]),
    run(['--only', `!(${priced})`, '--format', noPriceFormat]),
  ]);
};

const loadBudgetRows = async (
  range: string[],
  currency: string
): Promise<BudgetRow[]> => {
  const [priced, noPrice] = await runByPrice(
    ['budget', '^Expenses', ...range],
    currency,
    BUDGET_ROW_FORMAT,
    NO_PRICE_ROW_FORMAT
  );
  return withNoPrice(parseBudgetRows(priced), parseNoPriceRows(noPrice), {
    actual: '',
    budgeted: '',
    difference: '',
    usedRatio: null,
  });
};

const loadUnbudgetedRows = async (
  currency: string
): Promise<UnbudgetedRow[]> => {
  const [priced, noPrice] = await runByPrice(
    ['bal', '^Expenses', '--unbudgeted', '-p', 'this month'],
    currency,
    ACCOUNT_TOTAL_FORMAT,
    ACCOUNT_TOTAL_FORMAT
  );
  return withNoPrice(
    parseBalanceRows(priced).map(({ account, amount }) => ({
      account,
      amount,
    })),
    new Map(
      parseBalanceRows(noPrice).map((row) => [row.account, rowAmounts(row)])
    ),
    { amount: '' }
  );
};

// UTC string arithmetic (same style as lib/journal/schedule.ts) — no local
// timezone Date parsing.
const startOfYear = (today: string): string => `${today.slice(0, 4)}/01/01`;

const startOfNextMonth = (today: string): string => {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${nextYear}/${String(nextMonth).padStart(2, '0')}/01`;
};

/** This month's budget rows alone, without the runs the full report adds. */
export const getMonthBudgets = (currency: string): Promise<BudgetRow[]> =>
  loadBudgetRows(['-p', 'this month'], currency);

export const getBudgetReport = async (
  currency: string,
  today: string
): Promise<BudgetReport> => {
  const [month, yearToDate, unbudgeted] = await Promise.all([
    getMonthBudgets(currency),
    loadBudgetRows(
      ['-b', startOfYear(today), '-e', startOfNextMonth(today)],
      currency
    ),
    loadUnbudgetedRows(currency),
  ]);
  return { month, yearToDate, unbudgeted };
};

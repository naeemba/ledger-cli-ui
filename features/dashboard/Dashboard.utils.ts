import {
  HELD_ACCOUNTS,
  HELD_AMOUNTS,
  inBaseField,
  parseQuantity,
  shownAmount,
  shownQuantity,
  TOTAL_FORMAT,
  type BalanceRow,
} from '@/lib/balance/parse';
import type { NetWorthRow } from '@/lib/netWorth/parse';
import runLedger from '@/utils/runLedger';
import { totalLines } from '@/utils/totalLines';

/**
 * This month's spending per expense account (its own postings, not its
 * children's), converted to `currency`, each row flagged by ledger as wholly
 * in `currency` or not. Each chunk is
 * `<account>|<in base>|<quantity>|<amount>`; the amount goes last because one
 * in several commodities spans several lines.
 */
export const highestExpenseArgs = (currency: string): string[] => [
  'reg',
  '^Expenses',
  '--period',
  'this month',
  '--monthly',
  '-X',
  currency,
  ...HELD_AMOUNTS,
  '--format',
  `NNN%A|${inBaseField(currency, 'display_amount')}|%${shownQuantity('display_amount')}|%${shownAmount('display_amount')}\n`,
];

export type HighestExpenseData = {
  /** The largest account ledger converted whole, or null when none did. */
  top: BalanceRow | null;
  /**
   * Accounts holding a commodity ledger had no price for. Their amounts
   * cannot be compared with the base currency, so they are listed, not ranked.
   */
  unconverted: BalanceRow[];
};

export const getHighestExpense = (stdout: string): HighestExpenseData => {
  let top: BalanceRow | null = null;
  let topAmount = 0;
  const unconverted: BalanceRow[] = [];
  for (const chunk of stdout.split('NNN')) {
    const [account, inBase, quantity, printed] = chunk.split('|');
    if (printed === undefined) continue;
    // `-X` conversion injects synthetic `<Adjustment>` / `<Revalued>` rows into
    // the register; they are mark-to-market noise, not a spending category, and
    // must never win "Highest Expense" (JOURNAL-AUDIT A5).
    if (account.startsWith('<')) continue;
    const [amount = '', ...otherAmounts] = totalLines(printed);
    const row: BalanceRow = {
      account,
      amount,
      ...(otherAmounts.length > 0 && { otherAmounts }),
      inBaseCurrency: inBase === 'true',
    };
    if (!row.inBaseCurrency) {
      unconverted.push(row);
      continue;
    }
    const spent = parseQuantity(quantity);
    if (spent > topAmount) {
      top = row;
      topAmount = spent;
    }
  }
  return { top, unconverted };
};

export type SafeToSpend = {
  /**
   * Rendered by ledger in the base currency, e.g. ["$ 1,500.00"], plus one
   * line per commodity it had no price for. Empty when there are no assets.
   */
  amounts: string[];
  /** ISO date the figure covers up to (exclusive). */
  until: string;
  /** True when `until` is the next forecast income, false when it's the fallback horizon. */
  basedOnIncome: boolean;
};

/**
 * Safe to Spend = liquid assets after every bill due before the next income,
 * computed entirely by ledger: with `--forecast -e <cutoff>` the forecast
 * bill postings debit the asset accounts, so `bal ^Assets` at the cutoff IS
 * the projected spendable balance — no JS subtraction. `cashQuery` (from
 * getCashArgs) keeps only cash postings outside the illiquid account root, so
 * holdings Portfolio lists, such as crypto, and brokerage cash are not counted
 * as spendable. Forecast gotcha:
 * "Monthly from <date>" directives fire on the 1st under --forecast (the
 * day-of-month anchor is not honored), so the income cutoff is approximate.
 */
export const getSafeToSpend = async (
  currency: string,
  start: string,
  horizonEnd: string,
  // A promise, so the income forecast runs while the cash rule loads.
  cashQuery: Promise<string[]>
): Promise<SafeToSpend> => {
  // Awaited together, so a rejected cashQuery always has a handler.
  const [incomeStdout, cashQueryArgs] = await Promise.all([
    runLedger(
      [
        'reg',
        '^Income',
        '--forecast',
        `d<[${horizonEnd}]`,
        '-b',
        start,
        '-e',
        horizonEnd,
        '--sort',
        'date',
        '--date-format',
        '%Y-%m-%d',
        '--format',
        '%D\n',
      ],
      { sortByDate: false }
    ),
    cashQuery,
  ]);
  const nextIncome =
    incomeStdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)[0] ?? null;
  const until = nextIncome ?? horizonEnd;
  const stdout = await runLedger([
    'bal',
    ...cashQueryArgs,
    '--forecast',
    `d<[${until}]`,
    '-e',
    until,
    '-X',
    currency,
    '--collapse',
    ...HELD_ACCOUNTS,
    '--format',
    TOTAL_FORMAT,
  ]);
  return {
    amounts: totalLines(stdout),
    until,
    basedOnIncome: nextIncome !== null,
  };
};

/**
 * Last month's net-worth change: its close minus the month before's, both as
 * ledger rendered them in `rows` (one per month, the last being this month),
 * subtracted by `ledger eval`, never in JS. A period-limited `bal` can't
 * stand in: it leaves out price moves on what was already held. A close on
 * several lines (a commodity ledger could not convert) is joined with `+`, so
 * eval builds a balance from it; the comma form would be a sequence and
 * evaluate to its left side. One line per commodity, none when there is no
 * last month.
 */
export const getNetWorthChange = async (
  rows: NetWorthRow[]
): Promise<string[]> => {
  const close = rows.at(-2)?.amount;
  const previousClose = rows.at(-3)?.amount;
  if (!close) return [];
  if (!previousClose) return totalLines(close);
  const operand = (amount: string) => `((${totalLines(amount).join(') + (')}))`;
  const stdout = await runLedger(
    ['eval', shownAmount(`${operand(close)} - ${operand(previousClose)}`)],
    { sortByDate: false }
  );
  return totalLines(stdout);
};

export type JournalStats = {
  timePeriod: string;
  uniquePayees: string;
  uniqueAccounts: string;
  postings: string;
  uncleared: string;
  daysSinceLast: string;
  last7: string;
  last30: string;
  thisMonth: string;
};

const pick = (out: string, re: RegExp): string =>
  out.match(re)?.[1]?.trim() ?? '';

export const getJournalStats = async (): Promise<JournalStats> => {
  const stdout = await runLedger(['stats']);
  return {
    timePeriod: pick(stdout, /Time period:\s*(.+?)(?:\n|$)/),
    uniquePayees: pick(stdout, /Unique payees:\s*(\d+)/),
    uniqueAccounts: pick(stdout, /Unique accounts:\s*(\d+)/),
    postings: pick(stdout, /Number of postings:\s*(\d+)/),
    uncleared: pick(stdout, /Uncleared postings:\s*(\d+)/),
    daysSinceLast: pick(stdout, /Days since last post:\s*(\d+)/),
    last7: pick(stdout, /Posts in last 7 days:\s*(\d+)/),
    last30: pick(stdout, /Posts in last 30 days:\s*(\d+)/),
    thisMonth: pick(stdout, /Posts seen this month:\s*(\d+)/),
  };
};

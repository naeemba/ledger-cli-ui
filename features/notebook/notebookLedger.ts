import { NET_FORMAT } from '@/features/debts/getPersonDebts';
import { PAYABLE_ROOT, RECEIVABLE_ROOT } from '@/features/debts/parse';
import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import { registerFormat } from '@/features/transactions/row/registerRows';

// The ledger side of the Notebook page: every argument list it hands to ledger,
// and the parsing of what comes back. Ledger does every sum and conversion
// (CLAUDE.md); this file only builds queries and splits output.

const THIS_MONTH = ['--period', 'this month'];

// Spending is every expense except the cost of moving money, which gets its
// own number.
export const SPENT_QUERY = ['^Expenses', 'and', 'not', '^Expenses:Fees'];
export const FEES_QUERY = ['^Expenses:Fees'];

/** This month's total for `query`, converted to `base`, as `%T` lines. */
export const monthTotalArgs = (query: string[], base: string): string[] => [
  'balance',
  ...THIS_MONTH,
  '-X',
  base,
  '--collapse',
  '--format',
  '%T\n',
  ...query,
];

/**
 * This month's spending per category, `%A|%t` per line: `%t` is the
 * category's own amount, so a parent and its child are not counted twice.
 */
export const spentByCategoryArgs = (base: string): string[] => [
  'balance',
  ...THIS_MONTH,
  '-X',
  base,
  '--flat',
  '--no-total',
  '--format',
  '%A|%t\n',
  ...SPENT_QUERY,
];

/**
 * Everyone's debts netted into one figure in `base`: a collapsed register over
 * both debt roots whose last running total is the net (same shape the Debts
 * page uses per person, so the two agree).
 */
export const peopleNetArgs = (base: string): string[] => [
  'register',
  '-X',
  base,
  '--collapse',
  '--format',
  NET_FORMAT,
  `^${RECEIVABLE_ROOT}:`,
  `^${PAYABLE_ROOT}:`,
];

// Ascending, so within one day the entry written last stays last; callers
// read it backwards for newest first.
const MONTH_FORMAT = registerFormat(['%D', '%P', '%A', '%t']);
export const monthEntriesArgs = (): string[] => [
  'register',
  '--format',
  MONTH_FORMAT,
  '--sort',
  'date',
  ...THIS_MONTH,
  '^Expenses',
];

// Enough recent postings to find 8 distinct categories and the last account
// paid from, without reading the whole journal's history on every load.
const HISTORY_POSTINGS = '200';

/**
 * The newest expense postings oldest first, or with `related` the postings
 * beside them (the accounts they were paid from): the recent categories and
 * the last account paid from both come from reading it backwards.
 */
export const expenseHistoryArgs = (related = false): string[] => [
  'register',
  ...(related ? ['--related'] : []),
  '--format',
  '%A\n',
  '--sort',
  'date',
  '--tail',
  HISTORY_POSTINGS,
  '^Expenses',
];

/** A `%T` total as its non-empty lines (one per commodity ledger could not convert). */
export const totalLines = (stdout: string): string[] =>
  stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const newestFirst = (stdout: string): string[] => totalLines(stdout).reverse();

/** The newest `limit` distinct categories, newest first. */
export const recentCategories = (stdout: string, limit: number): string[] =>
  [...new Set(newestFirst(stdout))].slice(0, limit);

// A person's debt account sits beside an expense someone else paid for you;
// it is not an account you pay from, so it never becomes the default.
const isDebtAccount = (account: string) =>
  account.startsWith(`${RECEIVABLE_ROOT}:`) ||
  account.startsWith(`${PAYABLE_ROOT}:`);

/** The money account the newest expense was paid from, or '' if none. */
export const lastPaidFrom = (stdout: string): string =>
  newestFirst(stdout).find((account) => {
    const role = classifyAccount(account);
    return (
      (role === 'asset' || role === 'liability') && !isDebtAccount(account)
    );
  }) ?? '';

import { getPersonDebts, netArgs } from '@/features/debts/getPersonDebts';
import {
  PAYABLE_ROOT,
  RECEIVABLE_ROOT,
  isPersonAccount,
  parseNet,
} from '@/features/debts/parse';
import {
  classifyAccount,
  isFundingRole,
} from '@/features/transactions/entry/types/accountRole';
import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
  registerFormat,
  splitRegisterRows,
} from '@/features/transactions/row/registerRows';
import type { TransactionRowView } from '@/features/transactions/row/rowView';
import {
  HELD_ACCOUNTS,
  HELD_AMOUNTS,
  TOTAL_FORMAT,
  shownAmount,
} from '@/lib/balance/parse';
import { unquote } from '@/lib/commodities/blocks';
import { totalLines } from '@/utils/totalLines';
import { unstable_rethrow } from 'next/navigation';

// The ledger side of the Notebook page: every argument list it hands to ledger,
// and the parsing of what comes back. The Dashboard's "Spent This Month" card
// reuses its spent and fees queries and `monthTotalArgs`, so a
// change to those changes both pages. Ledger does every sum and conversion
// (CLAUDE.md); this file builds queries, splits output, and picks the people
// fallback when ledger cannot net in `base`.

const THIS_MONTH = ['--period', 'this month'];

// Spending is every expense except the cost of moving money, which gets its
// own number. The Dashboard's "Spent This Month" runs these same queries, so
// a change here changes both pages.
export const SPENT_QUERY = ['^Expenses', 'and', 'not', '^Expenses:Fees'];
export const FEES_QUERY = ['^Expenses:Fees'];

/** This month's total for `query`, converted to `base`, as total lines. */
export const monthTotalArgs = (query: string[], base: string): string[] => [
  'balance',
  ...THIS_MONTH,
  '-X',
  base,
  '--collapse',
  ...HELD_ACCOUNTS,
  '--format',
  TOTAL_FORMAT,
  ...query,
];

/**
 * This month's spending per category, one record each: the amount is the category's
 * own amount, so a parent and its child are not counted twice. An amount ledger
 * cannot convert spans one line per commodity, hence the record separator.
 */
export const spentByCategoryArgs = (base: string): string[] => [
  'balance',
  ...THIS_MONTH,
  '-X',
  base,
  '--flat',
  '--no-total',
  ...HELD_AMOUNTS,
  '--format',
  `${RECORD_SEPARATOR}%A${FIELD_SEPARATOR}%${shownAmount('display_amount')}\n`,
  ...SPENT_QUERY,
];

/** A category and its amount's lines, one per commodity ledger could not convert. */
export type CategoryRow = { account: string; lines: string[] };

export const parseCategoryRows = (stdout: string): CategoryRow[] =>
  stdout.split(RECORD_SEPARATOR).flatMap((record) => {
    const [account, amount = ''] = record.split(FIELD_SEPARATOR);
    const lines = totalLines(amount);
    return account.trim() && lines.length > 0
      ? [{ account: account.trim(), lines }]
      : [];
  });

/**
 * Everyone's debts netted into one figure in `base`: a collapsed register over
 * both debt roots whose last running total is the net (same shape the Debts
 * page uses per person, so the two agree).
 */
export const peopleNetArgs = (base: string): string[] =>
  netArgs(base, [`^${RECEIVABLE_ROOT}:`, `^${PAYABLE_ROOT}:`]);

/**
 * The same net as `peopleNetArgs` as total lines, for when ledger cannot read
 * it as one amount (debts in a commodity with no price to `base`). `--tail 1`
 * leaves only the final total.
 */
export const peopleTotalArgs = (base: string): string[] =>
  netArgs(base, [`^${RECEIVABLE_ROOT}:`, `^${PAYABLE_ROOT}:`], TOTAL_FORMAT);

/**
 * Everyone's debts netted in `base`: one amount with its direction, or, when
 * ledger cannot read the net as one amount (a debt commodity with no price to
 * `base`), its total lines with no direction. No net is not the same as settled:
 * one person's debt can cancel out another's, so the Debts page's own list
 * decides whether anyone is still open (`cancelsOut`).
 */
export const loadPeople = async (
  base: string,
  run: (args: string[]) => Promise<string>
) => {
  let net;
  try {
    net = parseNet(await run(peopleNetArgs(base)));
  } catch (error) {
    unstable_rethrow(error);
    return {
      net: null,
      lines: totalLines(await run(peopleTotalArgs(base))),
      cancelsOut: false,
    };
  }
  // Outside the try: a failure here must fail the tile, not read as a net
  // ledger could not convert.
  const cancelsOut = net === null && (await getPersonDebts(base)).length > 0;
  return { net, lines: [], cancelsOut };
};

// Ascending, so within one day the entry written last stays last; callers
// read it backwards for newest first.
const MONTH_FORMAT = registerFormat([
  '%D',
  '%P',
  '%A',
  `%${shownAmount('display_amount')}`,
]);
export const monthEntriesArgs = (): string[] => [
  'register',
  ...HELD_AMOUNTS,
  '--format',
  MONTH_FORMAT,
  '--sort',
  'date',
  ...THIS_MONTH,
  '^Expenses',
];

// Enough recent transactions to find 8 distinct categories and the last
// account paid from, without reading the whole journal's history on every
// load. `--tail` counts transactions, not postings, so this reads every
// expense posting of the last 200 transactions.
const HISTORY_TRANSACTIONS = '200';

/**
 * The newest expense transactions' postings oldest first, or with `related` the postings
 * beside them (the accounts they were paid from): the recent categories and
 * the last account paid from both come from reading it backwards.
 */
export const expenseHistoryArgs = (related = false): string[] => [
  'register',
  ...(related ? ['--related'] : []),
  '--format',
  // Beside a paid-from account, the commodity it was paid in.
  related ? `%A${FIELD_SEPARATOR}%(commodity(scrub(amount)))\n` : '%A\n',
  '--sort',
  'date',
  '--tail',
  HISTORY_TRANSACTIONS,
  '^Expenses',
];

const newestFirst = (stdout: string): string[] => totalLines(stdout).reverse();

/** The newest `limit` distinct categories, newest first. */
export const recentCategories = (stdout: string, limit: number): string[] =>
  [...new Set(newestFirst(stdout))].slice(0, limit);

const CHIP_COUNT = 8;
export const HOUSEHOLD = 'Expenses:Household';

/**
 * The chips: the newest categories used, with Expenses:Household offered among
 * them whenever the journal has it, so "spent on us" is always one tap.
 */
export const chipsFrom = (history: string, accounts: string[]): string[] => {
  const recent = recentCategories(history, CHIP_COUNT);
  if (!accounts.includes(HOUSEHOLD) || recent.includes(HOUSEHOLD))
    return recent;
  return [...recent.slice(0, CHIP_COUNT - 1), HOUSEHOLD];
};

/** This month's entries (`monthEntriesArgs` output) newest first. */
export const monthViews = (stdout: string): TransactionRowView[] =>
  splitRegisterRows(stdout)
    .map(({ cols, uid }) => ({
      date: cols[0],
      payee: cols[1],
      account: cols[2],
      amount: cols[3],
      uid,
    }))
    .reverse();

export type PaidFrom = { account: string; commodity: string };

/**
 * The account (money or equity) the newest expense was paid from and the
 * commodity it was paid in, or blanks if none: the entry line opens on both.
 */
export const lastPaidFrom = (stdout: string): PaidFrom => {
  for (const line of newestFirst(stdout)) {
    const [account, commodity = ''] = line.split(FIELD_SEPARATOR);
    const role = classifyAccount(account);
    // A person's debt account sits beside an expense someone else paid for
    // you; it is not an account you pay from, so it never becomes the default.
    if (isFundingRole(role) && !isPersonAccount(account))
      // Ledger quotes a commodity with a digit in it; the form holds it bare.
      return { account, commodity: unquote(commodity) };
  }
  return { account: '', commodity: '' };
};

import { toISODate } from '@/utils/date';
import parseAmountColumn from '@/utils/parseAmountColumn';

export type CashFlowRow = {
  date: Date;
  income: number;
  expenses: number;
  /** income − expenses, computed once in getCashFlow so every consumer agrees. */
  net: number;
};

/**
 * Parse `ledger reg <query> --monthly -X <ccy> --format 'NNN%D|%A|%t\n'` output
 * into per-month totals. Each `NNN`-separated chunk is
 * `<YYYY-MM-DD>|<account>|<amount>`.
 *
 * Two subtleties this handles:
 *  - `-X` conversion injects synthetic `<Adjustment>` / `<Revalued>` postings
 *    that inherit a real payee; rows whose account begins with `<` are skipped
 *    so they are never summed into a month's total.
 *  - A single month can match postings across several accounts, so amounts for
 *    the same date are accumulated rather than overwritten (the bug this fixes).
 */
export const parseMonthlyTotals = (stdout: string): Map<string, number> => {
  const map = new Map<string, number>();
  for (const line of stdout.split('NNN')) {
    const [date, account, amount] = line.split('|').map((s) => s?.trim() ?? '');
    if (!date || !amount) continue;
    if (account.startsWith('<')) continue;
    map.set(date, (map.get(date) ?? 0) + parseAmountColumn(amount));
  }
  return map;
};

const MONTHS_BACK = 36;

/**
 * One side of Cash Flow: a monthly register of `query` over the last
 * MONTHS_BACK calendar months, the current one included.
 *
 * The window is `-b <first day of the month MONTHS_BACK - 1 back>`, the same
 * cutoff Net Worth uses. NOT `-p 'last N months'`: ledger ends that period
 * before the current month, so the month being lived in never showed and a
 * new journal rendered "No data". `--invert` (income only) flips ledger's
 * credit sign so income arrives positive, no JS negation. The `%A` account
 * column lets parseMonthlyTotals drop `-X` revaluation pseudo-postings and
 * accumulate months that span several accounts.
 */
export const cashFlowArgs = (
  query: string,
  currency: string,
  invert: boolean,
  now: Date = new Date()
): string[] => {
  const cutoff = toISODate(
    new Date(now.getFullYear(), now.getMonth() - (MONTHS_BACK - 1), 1)
  );
  // `-e` is exclusive: the first of next month keeps this month whole and
  // drops post-dated entries, which would read as a month already lived.
  const nextMonth = toISODate(
    new Date(now.getFullYear(), now.getMonth() + 1, 1)
  );
  const args = ['reg', query, '--monthly', '-X', currency];
  if (invert) args.push('--invert');
  args.push('-b', cutoff, '-e', nextMonth, '--format', 'NNN%D|%A|%t\n');
  return args;
};

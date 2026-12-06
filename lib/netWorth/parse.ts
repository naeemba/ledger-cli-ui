import { toISODate } from '@/utils/date';
import parseAmountColumn from '@/utils/parseAmountColumn';

/**
 * `date` is the month as `YYYY/MM/01` (parsed as local time by `new Date`);
 * `amount` is ledger's rendered closing total, for display via `formatAmount`.
 */
export type NetWorthRow = { date: string; value: number; amount: string };

const monthOf = (day: Date): string =>
  `${day.getFullYear()}/${String(day.getMonth() + 1).padStart(2, '0')}/01`;

/**
 * The register every net-worth view runs. Not `--monthly`: it stops at the
 * last month with a posting, so a later price move never shows. The plain
 * register prints a `<Revalued>` row on the date of every price move, and
 * `%T` is the running total valued at that row's date, so the last row of a
 * month is its closing net worth and the last row of all is today's.
 * `-e tomorrow` leaves out future-dated entries and prices; `--sort date`
 * keeps the running total in date order whatever order the journal is in.
 * No `-b`: `%T` must accumulate from journal start (LEDGER-AUDIT #13).
 */
export const netWorthRegisterArguments = (
  currency: string,
  today: Date = new Date()
): string[] => [
  'reg',
  '^Assets',
  '^Liabilities',
  '-X',
  currency,
  '-e',
  toISODate(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  ),
  '--sort',
  'date',
  '--format',
  'NNN%(format_date(date, "%Y/%m/01"))|%T\n',
];

/**
 * One row per month from the first entry to `today`'s month. Each month's
 * closing total is the last running total ledger printed in it, picked,
 * never summed; a month with no row (no posting and no price move) keeps the
 * previous close, since nothing changed it.
 */
export const parseNetWorthRows = (
  stdout: string,
  today: Date = new Date()
): NetWorthRow[] => {
  const closingByMonth = new Map<string, string>();
  for (const chunk of stdout.split('NNN')) {
    const [date, amount] = chunk.split('|').map((s) => s?.trim() ?? '');
    if (date && amount) closingByMonth.set(date, amount);
  }
  const first = closingByMonth.keys().next().value;
  if (!first) return [];

  const rows: NetWorthRow[] = [];
  const [year, month] = first.split('/').map(Number);
  const last = monthOf(today);
  let amount = '';
  for (let monthIndex = month - 1; ; monthIndex++) {
    const date = monthOf(new Date(year, monthIndex, 1));
    if (date > last) break;
    amount = closingByMonth.get(date) ?? amount;
    rows.push({ date, value: parseAmountColumn(amount), amount });
  }
  return rows;
};

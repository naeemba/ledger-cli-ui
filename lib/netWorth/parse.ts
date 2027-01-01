import {
  HELD_AMOUNTS,
  inBaseField,
  parseQuantity,
  shownAmount,
  shownQuantity,
} from '@/lib/balance/parse';
import { toISODate } from '@/utils/date';

/**
 * `date` is the month as `YYYY/MM/01` (parsed as local time by `new Date`);
 * `amount` is ledger's rendered closing total, one line per commodity it
 * could not convert. `value` is its quantity, as ledger gives it, when the
 * close is wholly in the base currency, and null otherwise, since a close
 * holding a commodity with no price is no one number.
 */
export type NetWorthRow = {
  date: string;
  value: number | null;
  amount: string;
};

const monthOf = (day: Date): string =>
  `${day.getFullYear()}/${String(day.getMonth() + 1).padStart(2, '0')}/01`;

/**
 * The register every net-worth view runs. Not `--monthly`: it stops at the
 * last month with a posting, so a later price move never shows. The plain
 * register prints a `<Revalued>` row on the date of every price move, and
 * the total is the running one valued at that row's date, so the last row of a
 * month is its closing net worth and the last row of all is today's.
 * `-e tomorrow` leaves out future-dated entries and prices; `--sort date`
 * keeps the running total in date order whatever order the journal is in.
 * No `-b`: the total must accumulate from journal start (LEDGER-AUDIT #13).
 * Each chunk is `<month>|<in base>|<quantity>|<total>`. The quantity comes from
 * ledger, not a regex over the rendered total, so a base written `1.234,56`
 * reads right, and is rounded as the total is shown; it is empty for a
 * multi-line close, where `quantity()` has no single answer. The total goes
 * last because one holding a commodity ledger had no price for spans several
 * lines.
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
  ...HELD_AMOUNTS,
  '-e',
  toISODate(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  ),
  '--sort',
  'date',
  '--format',
  `NNN%(format_date(date, "%Y/%m/01"))|${inBaseField(currency, 'display_total')}|%${shownQuantity('display_total')}|%${shownAmount('display_total')}\n`,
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
  const closingByMonth = new Map<string, Omit<NetWorthRow, 'date'>>();
  for (const chunk of stdout.split('NNN')) {
    const [date, inBase, quantity, amount] = chunk
      .split('|')
      .map((s) => s?.trim() ?? '');
    if (date && amount) {
      closingByMonth.set(date, {
        amount,
        value: inBase === 'true' ? parseQuantity(quantity) : null,
      });
    }
  }
  const first = closingByMonth.keys().next().value;
  if (!first) return [];

  const rows: NetWorthRow[] = [];
  const [year, month] = first.split('/').map(Number);
  const last = monthOf(today);
  let close: Omit<NetWorthRow, 'date'> = { amount: '', value: 0 };
  for (let monthIndex = month - 1; ; monthIndex++) {
    const date = monthOf(new Date(year, monthIndex, 1));
    if (date > last) break;
    close = closingByMonth.get(date) ?? close;
    rows.push({ date, ...close });
  }
  return rows;
};

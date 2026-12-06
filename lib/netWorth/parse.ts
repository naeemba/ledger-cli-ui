import parseAmountColumn from '@/utils/parseAmountColumn';

/** `amount` is ledger's rendered closing total, for display via `formatAmount`. */
export type NetWorthRow = { date: string; value: number; amount: string };

/**
 * The register every net-worth view runs: `%T` is the running total, so the
 * window is `--display`, never `-b`, which would restart the accumulation and
 * understate every point (LEDGER-AUDIT #13). No `--collapse`: it drops a month
 * whose postings net to zero, and with it that month's price moves.
 */
export const netWorthRegisterArguments = (
  currency: string,
  cutoff?: string
): string[] => [
  'reg',
  '^Assets',
  '^Liabilities',
  '--monthly',
  '-X',
  currency,
  ...(cutoff ? ['--display', `date>=[${cutoff}]`] : []),
  '--format',
  'NNN%D|%T\n',
];

/**
 * Parse `netWorthRegisterArguments` output into one row per month ledger
 * printed. Each `NNN`-separated chunk is `<date>|<running total>`; the date is
 * ledger's start-of-month stamp, kept verbatim for the export.
 *
 * `--monthly` prints several rows per month (one per account, plus an
 * `<Adjustment>` row under `-X`), each with the running total so far, so the
 * last row per date is the month's closing net worth. Picked, never summed.
 * See the `reg --monthly` gotcha in LEDGER-AUDIT.md.
 */
export const parseNetWorthRows = (stdout: string): NetWorthRow[] => {
  const closingByDate = new Map<string, NetWorthRow>();
  for (const line of stdout.split('NNN')) {
    const [date, amount] = line.split('|').map((s) => s?.trim() ?? '');
    if (!date || !amount) continue;
    closingByDate.set(date, { date, value: parseAmountColumn(amount), amount });
  }
  return [...closingByDate.values()];
};

import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';

export type BalanceRow = {
  account: string;
  /** Numeric amount as ledger emitted it (e.g. "1,234.50", "-200.00"). */
  amount: string;
  /**
   * The rest of a balance in more than one commodity, one per line as ledger
   * printed them. Ledger orders them by commodity name, so under `-X` the
   * converted part can be `amount` or any of these.
   */
  otherAmounts?: string[];
};

/**
 * Parse `ledger balance --format '%A|%T\n'` output. Each row is
 * `<account>|<amount>`. Ledger's footer total comes through as an empty
 * account; we re-label it "Total" so the CSV export carries it explicitly.
 *
 * A balance in several commodities prints the first beside the account and
 * each other one on a line of its own, with no `|`: `Expenses|29.28 $` then
 * `367.82 AU$`. Those lines stay with the row above, so a total never loses
 * a commodity ledger could not convert.
 */
export const parseBalanceRows = (stdout: string): BalanceRow[] => {
  const rows: BalanceRow[] = [];
  // The row a line with no `|` continues; none after a row that was skipped.
  let current: BalanceRow | null = null;
  for (const line of stdout.split('\n')) {
    if (!line.includes('|')) {
      const more = line.trim();
      if (more && current) {
        (current.otherAmounts ??= []).push(more);
      }
      continue;
    }
    const [accountRaw, amountRaw] = line.split('|');
    const account = accountRaw.trim();
    const amount = (amountRaw ?? '').trim();
    current = amount ? { account: account || 'Total', amount } : null;
    if (current) rows.push(current);
  }
  return rows;
};

/** Every amount of a row, the first one first. */
export const rowAmounts = (
  row: Pick<BalanceRow, 'amount' | 'otherAmounts'>
): string[] => [row.amount, ...(row.otherAmounts ?? [])];

/**
 * The balance CSV export's command. `end` is the last day counted, and the
 * balance is valued at the end of it.
 */
export const balanceArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => {
  const args = [
    'balance',
    'Assets',
    'Liabilities',
    ...valuedAtEndOf(currency, end),
    '--format',
    '%A|%T\n',
  ];
  if (start) args.push('-b', start);
  if (end) args.push('-e', dayAfter(end));
  return args;
};

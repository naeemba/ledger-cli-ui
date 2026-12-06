import { dayAfter } from '@/utils/date';

export type BalanceRow = {
  account: string;
  /** Numeric amount as ledger emitted it (e.g. "1,234.50", "-200.00"). */
  amount: string;
};

/**
 * Parse `ledger balance --format '%A|%T\n'` output. Each non-empty line is
 * `<account>|<amount>`. Ledger's footer total comes through as an empty
 * account; we re-label it "Total" so the CSV export carries it explicitly.
 */
export const parseBalanceRows = (stdout: string): BalanceRow[] => {
  const rows: BalanceRow[] = [];
  for (const line of stdout.split('\n')) {
    if (!line.includes('|')) continue;
    const [accountRaw, amountRaw] = line.split('|');
    const account = accountRaw.trim();
    const amount = (amountRaw ?? '').trim();
    if (!amount) continue;
    rows.push({ account: account || 'Total', amount });
  }
  return rows;
};

/**
 * The balance CSV export's command. `end` is the last day counted, and the
 * day the balance is valued on: `--now end` keeps a price dated the day
 * after (where the exclusive `-e` points) from converting it.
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
    '-X',
    currency,
    '--format',
    '%A|%T\n',
  ];
  if (start) args.push('-b', start);
  if (end) args.push('-e', dayAfter(end), '--now', end);
  return args;
};

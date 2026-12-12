import {
  accountBalancesByCommodity,
  accountBalancesCsv,
} from '@/lib/balance/csv';

/** The Accounts CSV export's command: every account, valued now. */
export const accountsExportArgs = (currency: string): string[] => [
  'reg',
  ...accountBalancesByCommodity(currency),
];

export const accountsCsv = (stdout: string): string =>
  accountBalancesCsv(['account', 'balance', 'currency'], stdout);

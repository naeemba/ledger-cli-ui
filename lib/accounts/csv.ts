import {
  byAccountAndCommodity,
  commodityAmountsCsv,
  parseByCommodity,
} from '@/lib/balance/byCommodity';
import { valuedAtEndOf } from '@/lib/ledger/valuation';

/** The Accounts CSV export's command: every account, valued now. */
export const accountsExportArgs = (currency: string): string[] => [
  'reg',
  ...valuedAtEndOf(currency),
  ...byAccountAndCommodity(),
];

export const accountsCsv = (stdout: string): string =>
  commodityAmountsCsv(
    ['account', 'balance', 'currency'],
    parseByCommodity(stdout)
  );

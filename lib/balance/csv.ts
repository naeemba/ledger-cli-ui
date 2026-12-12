import {
  byAccountAndCommodity,
  commodityAmountsCsv,
  parseByCommodity,
} from './byCommodity';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';

/**
 * The Balance CSV export's command: Assets and Liabilities, `start` and `end`
 * both inclusive, valued at the end of the `end` day (or now).
 */
export const balanceExportArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => [
  'reg',
  'Assets',
  'Liabilities',
  ...(start ? ['-b', start] : []),
  ...(end ? ['-e', dayAfter(end)] : []),
  ...valuedAtEndOf(currency, end),
  ...byAccountAndCommodity(),
];

/**
 * The {@link balanceExportArgs} output as CSV, one line per account and
 * commodity. No parent or total lines: the rows of each commodity add up to
 * the page's total in it.
 */
export const balanceCsv = (stdout: string): string =>
  commodityAmountsCsv(
    ['account', 'amount', 'currency'],
    parseByCommodity(stdout)
  );

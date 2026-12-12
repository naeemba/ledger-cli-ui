import {
  byCommodityOptions,
  commodityAmountsCsv,
  parseByCommodity,
} from './byCommodity';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';

/**
 * Register options for one record per account and commodity: `--subtotal`
 * collapses each account to one posting per commodity group, so the plain
 * number and the commodity both come from ledger, and the records of a
 * commodity add up to the balance report's total in it. Run it with
 * `sortByDate: false`.
 */
export const byAccountAndCommodity = (): string[] => [
  '--subtotal',
  ...byCommodityOptions('%A'),
];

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

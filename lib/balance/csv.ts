import {
  byCommodityOptions,
  commodityAmountsCsv,
  parseByCommodity,
} from './byCommodity';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';

/**
 * Register options for every account's balance as one record per account and
 * commodity, valued in `currency` at the end of `end` (or now): the plain
 * number and the commodity both come from ledger. A register with
 * `--subtotal` collapses each account to one posting per commodity group, so
 * the records of a commodity add up to the balance report's total in it.
 * Run it with `sortByDate: false`.
 */
export const accountBalancesByCommodity = (
  currency: string,
  end?: string
): string[] => [
  ...valuedAtEndOf(currency, end),
  '--subtotal',
  ...byCommodityOptions('%A'),
];

/**
 * The Balance CSV export's command: Assets and Liabilities, `start` and `end`
 * both inclusive, valued at the end of the `end` day.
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
  ...accountBalancesByCommodity(currency, end),
];

/**
 * A run of {@link accountBalancesByCommodity} as CSV under `columns`, one
 * `<account>,<quantity>,<commodity>` line per account and commodity, a
 * balance that nets to nothing left out. No parent or total lines: the rows
 * of each commodity add up to the report's total in it.
 */
export const accountBalancesCsv = (
  columns: readonly [string, string, string],
  stdout: string
): string =>
  commodityAmountsCsv(
    columns,
    parseByCommodity(stdout).filter((row) => Number(row.quantity) !== 0)
  );

export const balanceCsv = (stdout: string): string =>
  accountBalancesCsv(['account', 'amount', 'currency'], stdout);

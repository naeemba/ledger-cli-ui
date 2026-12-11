import {
  byCommodityOptions,
  commodityAmountsCsv,
  parseByCommodity,
} from './byCommodity';
import { periodicBalanceScope } from './parsePeriodic';

/**
 * The Periodic Balance CSV export's command: the page's period and valuation,
 * with one row per account and commodity so every spend is a plain number
 * beside its commodity. `start` and `end` are both inclusive.
 */
export const periodicBalanceExportArgs = (
  currency: string,
  start: string,
  end: string
): string[] => [
  'reg',
  'Expenses',
  ...periodicBalanceScope(currency, start, end),
  '--subtotal',
  ...byCommodityOptions('%A'),
];

/** The {@link periodicBalanceExportArgs} output as CSV, net-zero spends left out. */
export const periodicBalanceCsv = (stdout: string): string =>
  commodityAmountsCsv(
    ['account', 'spend', 'currency'],
    parseByCommodity(stdout).filter((row) => Number(row.quantity) !== 0)
  );

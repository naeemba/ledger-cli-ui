import { isPseudoPayee } from '@/features/transactions/row/registerRows';
import {
  byCommodityOptions,
  commodityAmountsCsv,
  parseByCommodity,
} from '@/lib/balance/byCommodity';
import { payeeRegisterScope } from '@/lib/payees/parse';

/**
 * The Payees CSV export's command: the page's by-payee register, with one row
 * per payee and commodity so every amount is a plain number beside its
 * commodity. Each commodity's payees come ranked by spend.
 */
export const payeeExportArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => [
  ...payeeRegisterScope(currency, start, end),
  '--sort',
  '-display_amount',
  ...byCommodityOptions('%P'),
];

/**
 * The {@link payeeExportArgs} output as CSV: the payees the Payees page lists,
 * those with a spend in some commodity, with every commodity they have,
 * refunds included, so each commodity's rows add up to what the page counts.
 * Leaves out the revaluation pseudo-payee and a payee that only has refunds,
 * as the page does.
 */
export const payeesCsv = (stdout: string): string => {
  const rows = parseByCommodity(stdout).filter(
    (row) => !isPseudoPayee(row.name) && Number(row.quantity) !== 0
  );
  const spenders = new Set(
    rows.filter((row) => Number(row.quantity) > 0).map((row) => row.name)
  );
  return commodityAmountsCsv(
    ['payee', 'amount', 'currency'],
    rows.filter((row) => spenders.has(row.name))
  );
};

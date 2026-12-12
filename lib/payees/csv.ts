import {
  commodityAmountsCsv,
  parseByCommodity,
} from '@/lib/balance/byCommodity';
import { payeesWithSpend } from '@/lib/payees/parse';

/**
 * The `payeeByCommodityArgs` output as CSV: the payees the Payees page lists,
 * those with a spend in some commodity, with every commodity they have,
 * refunds included, so each commodity's rows add up to what the page counts.
 * Leaves out the revaluation pseudo-payee and a payee that only has refunds,
 * as the page does.
 */
export const payeesCsv = (stdout: string): string => {
  const rows = parseByCommodity(stdout);
  const spenders = payeesWithSpend(rows);
  return commodityAmountsCsv(
    ['payee', 'amount', 'currency'],
    rows.filter((row) => spenders.has(row.name) && Number(row.quantity) !== 0)
  );
};

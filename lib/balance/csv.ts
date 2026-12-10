import { rowAmounts, type BalanceRow } from './parse';
import { formatRow } from '@/lib/csv';

/**
 * One CSV line per amount of each row. Only a single-amount row gets the
 * `currency` column: ledger orders a mixed balance's commodities by name, so
 * the converted part can come first or last, and each of those amounts names
 * its own commodity anyway.
 */
export const balanceRowsCsv = (
  columns: readonly [string, string, string],
  rows: BalanceRow[],
  currency: string
): string => {
  const lines = [columns.join(',')];
  for (const r of rows) {
    const amounts = rowAmounts(r);
    const rowCurrency = amounts.length === 1 ? currency : '';
    for (const amount of amounts) {
      lines.push(formatRow([r.account, amount, rowCurrency]));
    }
  }
  return lines.join('\n') + '\n';
};

export const balanceRowsToCsv = (rows: BalanceRow[], currency: string) =>
  balanceRowsCsv(['account', 'amount', 'currency'], rows, currency);

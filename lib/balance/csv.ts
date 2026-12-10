import { rowAmounts, type BalanceRow } from './parse';
import { formatRow } from '@/lib/csv';

/**
 * One CSV line per amount of each row. Only a row ledger found wholly in
 * `currency` gets the `currency` column; any other amount names its own
 * commodity, and one amount is no sign it was converted: a lone commodity
 * with no price prints as one amount too.
 */
export const balanceRowsCsv = (
  columns: readonly [string, string, string],
  rows: BalanceRow[],
  currency: string
): string => {
  const lines = [columns.join(',')];
  for (const r of rows) {
    const amounts = rowAmounts(r);
    const rowCurrency = r.inBaseCurrency ? currency : '';
    for (const amount of amounts) {
      lines.push(formatRow([r.account, amount, rowCurrency]));
    }
  }
  return lines.join('\n') + '\n';
};

export const balanceRowsToCsv = (rows: BalanceRow[], currency: string) =>
  balanceRowsCsv(['account', 'amount', 'currency'], rows, currency);

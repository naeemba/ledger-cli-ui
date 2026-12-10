import { formatRow } from '@/lib/csv';
import type { CashFlowRow } from '@/lib/monthly/parse';

const COLUMNS = ['month', 'income', 'expenses', 'net', 'currency'] as const;

/**
 * One CSV line per month, plus one more for each further commodity a figure
 * holds, the month repeated, so no amount is dropped. Amounts are as ledger
 * rendered them, each with its unit. The `currency` column is filled only
 * when ledger converted all three figures of the month wholly into it.
 */
export const cashFlowRowsToCsv = (
  rows: CashFlowRow[],
  currency: string
): string => {
  const lines = [COLUMNS.join(',')];
  for (const { month, income, expenses, net } of rows) {
    const figures = [income, expenses, net];
    const rowCurrency = figures.every((figure) => figure.inBaseCurrency)
      ? currency
      : '';
    const count = Math.max(1, ...figures.map((figure) => figure.lines.length));
    for (let i = 0; i < count; i++) {
      lines.push(
        formatRow([
          month.slice(0, 7).replace('/', '-'),
          ...figures.map((figure) => figure.lines[i]),
          rowCurrency,
        ])
      );
    }
  }
  return lines.join('\n') + '\n';
};

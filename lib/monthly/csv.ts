import { formatRow } from '@/lib/csv';
import type { CashFlowRow } from '@/lib/monthly/parse';
import { plainQuantity } from '@/utils/quantityFormatter';

const COLUMNS = ['month', 'income', 'expenses', 'net', 'currency'] as const;

/**
 * One CSV line per month, plus one more for each further commodity a figure
 * holds, the month repeated, so no amount is dropped. A month ledger
 * converted wholly into `currency` gets each figure's quantity as ledger gave
 * it, and `currency` in its own column; any other month gets every amount as
 * ledger rendered it, each with its unit, and no `currency`.
 */
export const cashFlowRowsToCsv = (
  rows: CashFlowRow[],
  currency: string
): string => {
  const lines = [COLUMNS.join(',')];
  for (const { month, income, expenses, net } of rows) {
    const figures = [income, expenses, net];
    if (figures.every((figure) => figure.inBaseCurrency)) {
      lines.push(
        formatRow([
          month.slice(0, 7),
          ...figures.map((figure) =>
            figure.lines.length ? plainQuantity(figure.value ?? 0) : ''
          ),
          currency,
        ])
      );
      continue;
    }
    const count = Math.max(1, ...figures.map((figure) => figure.lines.length));
    for (let i = 0; i < count; i++) {
      lines.push(
        formatRow([
          month.slice(0, 7),
          ...figures.map((figure) => figure.lines[i]),
          '',
        ])
      );
    }
  }
  return lines.join('\n') + '\n';
};

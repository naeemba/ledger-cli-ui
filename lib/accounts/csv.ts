import { rowAmounts, type BalanceRow } from '@/lib/balance/parse';
import { formatRow } from '@/lib/csv';

const COLUMNS = ['account', 'balance', 'currency'] as const;

export const accountsRowsToCsv = (
  rows: BalanceRow[],
  currency: string
): string => {
  const lines = [COLUMNS.join(',')];
  for (const r of rows) {
    // A commodity ledger found no price for gets a row of its own, with no
    // currency beside it: the amount names its commodity.
    rowAmounts(r).forEach((amount, index) =>
      lines.push(formatRow([r.account, amount, index ? '' : currency]))
    );
  }
  return lines.join('\n') + '\n';
};

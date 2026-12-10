import type { BalanceRow } from './parse';
import { formatRow } from '@/lib/csv';

const COLUMNS = ['account', 'amount', 'currency'] as const;

export const balanceRowsToCsv = (
  rows: BalanceRow[],
  currency: string
): string => {
  const lines = [COLUMNS.join(',')];
  for (const r of rows) {
    lines.push(formatRow([r.account, r.amount, currency]));
    // A commodity ledger found no price for gets a row of its own; the
    // amount names its commodity.
    for (const other of r.otherAmounts ?? []) {
      lines.push(formatRow([r.account, other, '']));
    }
  }
  return lines.join('\n') + '\n';
};

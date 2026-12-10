import type { NetWorthRow } from './parse';
import { formatRow } from '@/lib/csv';
import { totalLines } from '@/utils/totalLines';

const COLUMNS = ['month', 'net_worth', 'currency'] as const;

const fmt = (n: number) => n.toFixed(2);
/** `2024/01/01` → `2024-01`. */
const monthKey = (date: string) => date.slice(0, 7).replace('/', '-');

/**
 * One line per month in `currency`. A month ledger could not convert whole
 * gets one line per amount as ledger printed it, each naming its own
 * commodity, and no `currency`.
 */
export const netWorthRowsToCsv = (
  rows: NetWorthRow[],
  currency: string
): string => {
  const lines = [COLUMNS.join(',')];
  for (const r of rows) {
    if (r.value !== null) {
      lines.push(formatRow([monthKey(r.date), fmt(r.value), currency]));
      continue;
    }
    for (const amount of totalLines(r.amount)) {
      lines.push(formatRow([monthKey(r.date), amount, '']));
    }
  }
  return lines.join('\n') + '\n';
};

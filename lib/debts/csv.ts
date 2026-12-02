import type { PersonDebt } from '@/features/debts';
import { directionLabel } from '@/features/debts/parse';
import { formatRow } from '@/lib/csv';

const COLUMNS = ['person', 'direction', 'net', 'currency'] as const;

export const debtsRowsToCsv = (
  debts: PersonDebt[],
  currency: string
): string => {
  const lines = [COLUMNS.join(',')];
  for (const debt of debts) {
    // No net in `currency`: one row per commodity as booked, in its own.
    const rows =
      'unconverted' in debt
        ? debt.balances
        : [{ ...debt, commodity: currency }];
    for (const row of rows) {
      lines.push(
        formatRow([
          debt.person,
          directionLabel(row.direction),
          row.amount,
          row.commodity,
        ])
      );
    }
  }
  return lines.join('\n') + '\n';
};

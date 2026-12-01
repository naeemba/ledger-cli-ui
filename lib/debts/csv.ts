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
    lines.push(
      formatRow([
        debt.person,
        directionLabel(debt.direction),
        debt.amount,
        currency,
      ])
    );
  }
  return lines.join('\n') + '\n';
};

import type { ReconcileRow } from '@/features/reconcile/Reconcile.utils';
import { formatRow } from '@/lib/csv';

// Note: the underlying parser doesn't expose status today; the reconcile
// page shows only uncleared rows so status is implicitly "pending" or
// "none". The export omits the column for v1 — see plan deviation note.
const COLUMNS = ['date', 'payee', 'account', 'amount', 'currency'] as const;

export const reconcileRowsToCsv = (rows: ReconcileRow[]): string => {
  const lines = [COLUMNS.join(',')];
  for (const reconcileRow of rows) {
    lines.push(
      formatRow([
        reconcileRow.date,
        reconcileRow.payee,
        reconcileRow.account,
        reconcileRow.amount,
        reconcileRow.commodity,
      ])
    );
  }
  return lines.join('\n') + '\n';
};

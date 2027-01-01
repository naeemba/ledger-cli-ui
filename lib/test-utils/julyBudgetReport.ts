import type { Mock } from 'vitest';
import { getBudgetReport } from '@/features/budgets/report';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

/**
 * The July 2026 budget report in `base`, from the real ledger. `runLedger` is the
 * test file's own mock of `@/utils/runLedger`.
 */
export const loadJulyBudgetReport = (
  runLedger: Mock,
  journal: string,
  base = 'USD'
) =>
  withLedgerJournal(journal, (run) => {
    runLedger.mockImplementation((args: string[]) =>
      run([...args, '--now', '2026/07/15'])
    );
    return getBudgetReport(base, '2026-07-15');
  });
